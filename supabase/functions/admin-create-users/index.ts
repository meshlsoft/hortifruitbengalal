import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sessão não informada.' }, 401);

  const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: { user }, error: authError } = await callerClient.auth.getUser(token);
  if (authError || !user) return json({ error: 'Sessão inválida. Entre novamente.' }, 401);

  const adminClient = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: callerProfile, error: profileError } = await adminClient
    .from('profiles').select('role').eq('id', user.id).single();
  if (profileError || callerProfile?.role !== 'admin') return json({ error: 'Apenas administradores podem cadastrar usuários.' }, 403);

  let body: { users?: Array<{ full_name?: string; email?: string; role?: string }> };
  try { body = await req.json(); } catch { return json({ error: 'Corpo da requisição inválido.' }, 400); }
  if (!Array.isArray(body.users) || body.users.length < 1 || body.users.length > 50) {
    return json({ error: 'Informe entre 1 e 50 usuários por operação.' }, 400);
  }

  const allowedRoles = new Set(['seller', 'director', 'admin']);
  const seen = new Set<string>();
  for (const [i, item] of body.users.entries()) {
    const email = String(item.email || '').trim().toLowerCase();
    const name = String(item.full_name || '').trim();
    const role = String(item.role || 'seller').trim().toLowerCase();
    if (!name || name.length > 120 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !allowedRoles.has(role)) {
      return json({ error: `Dados inválidos na linha ${i + 1}. Confira nome, e-mail e perfil.` }, 400);
    }
    if (seen.has(email)) return json({ error: `E-mail repetido na lista: ${email}` }, 400);
    seen.add(email);
  }

  const created: Array<{ full_name: string; email: string; role: string; temporary_password: string }> = [];
  const errors: string[] = [];
  for (const item of body.users) {
    const full_name = String(item.full_name).trim();
    const email = String(item.email).trim().toLowerCase();
    const role = String(item.role || 'seller').trim().toLowerCase();
    const temporary_password = `${crypto.randomUUID().replaceAll('-', '')}aA!9`;
    const { data, error } = await adminClient.auth.admin.createUser({
      email, password: temporary_password, email_confirm: true,
      user_metadata: { full_name },
    });
    if (error || !data.user) { errors.push(`${email}: ${error?.message || 'não foi possível criar'}`); continue; }

    // The auth trigger creates a seller profile. The trusted function assigns the requested role.
    const { error: updateError } = await adminClient.from('profiles')
      .update({ full_name, email, role }).eq('id', data.user.id);
    if (updateError) {
      await adminClient.auth.admin.deleteUser(data.user.id);
      errors.push(`${email}: perfil não foi criado (${updateError.message})`);
      continue;
    }
    created.push({ full_name, email, role, temporary_password });
  }
  return json({ created, errors });
});

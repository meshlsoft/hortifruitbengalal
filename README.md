# Venda Fácil — PWA PT-BR

Aplicativo web instalável para registro de vendas, relatórios e administração de usuários. Frontend estático (GitHub Pages) + Supabase Auth/Postgres/RLS + uma Supabase Edge Function para criação segura de usuários em lote.

## Funcionalidades desta versão

- Cadastro público e login por e-mail/senha. O cadastro público sempre cria perfil `seller`.
- Vendedor registra valor, cliente opcional, produto/serviço opcional, pago (marcado por padrão) e forma de pagamento opcional (dinheiro, Pix ou cartão).
- Vendedor consulta seu próprio histórico.
- Diretor vê totais do período e vendas individuais de toda a equipe; filtros dia, semana, mês e ano.
- Administrador tem as telas anteriores e cadastro de até 50 usuários por operação, com perfil `seller`, `director` ou `admin`.
- PWA instalável; o shell da interface fica em cache. O registro de vendas exige conexão ativa nesta versão.
- RLS no banco impede que vendedores consultem vendas de outras pessoas ou alterem seu próprio perfil/permissão.

## 1. Criar o projeto Supabase gratuito

1. Crie um projeto em https://supabase.com/ (o plano Free é suficiente para começar).
2. Em **Project Settings → API**, copie a **Project URL** e a chave **anon/public**.
3. Edite `app.js` e substitua:
   - `COLE_AQUI_A_URL_DO_PROJETO`
   - `COLE_AQUI_A_CHAVE_ANON_PUBLICA`
4. No **SQL Editor**, execute todo o conteúdo de `supabase/schema.sql`.
5. Em **Authentication → URL Configuration**, configure a Site URL e Redirect URLs para o endereço público do app. Exemplo: `https://SEU_USUARIO.github.io/vendafacil-pwa/`.
6. Em **Authentication → Providers → Email**, habilite Email. Para testes, pode desabilitar confirmação de e-mail; em produção, configure SMTP próprio e mantenha confirmação habilitada.

## 2. Criar o primeiro administrador

1. Abra o app depois de publicar e faça o cadastro público com seu próprio e-mail. Ele será criado como `seller`.
2. No Supabase SQL Editor, execute (trocando pelo e-mail usado):

```sql
update public.profiles
set role = 'admin'
where lower(email) = lower('seu-email@exemplo.com');
```

3. Saia e entre novamente no app. Sua conta agora terá o perfil Administrador.

**Não existe seleção de perfil na inscrição pública.** Nunca conceda a chave `service_role` ao navegador. A única forma de criar perfis de diretor/administrador pela aplicação é a Edge Function, que valida a sessão e o perfil admin no servidor.

## 3. Publicar a Edge Function de cadastro em lote

Instale/abra o Supabase CLI e, dentro desta pasta do projeto:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy admin-create-users
```

A função usa automaticamente os secrets padrão do projeto Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Não copie nem configure a chave `service_role` no `app.js`.

No painel Supabase, confirme que a função está publicada. Ela aceita até 50 cadastros por chamada e retorna senhas temporárias uma única vez para o administrador copiar e entregar aos usuários por canal seguro.

## 4. Publicar no GitHub Pages

1. Crie um repositório público chamado `vendafacil-pwa` (ou outro nome).
2. Envie o conteúdo desta pasta para a raiz do repositório.
3. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
4. Aguarde a publicação e abra `https://SEU_USUARIO.github.io/vendafacil-pwa/`.
5. Cadastre o endereço final também nas Redirect URLs do Supabase.

O app é estático: não há build ou servidor Node necessário. Para atualizar o PWA após mudanças, altere a versão `vendafacil-shell-v1` em `sw.js`.

## 5. Formato de cadastro em lote

Na aba **Usuários**, o administrador pode colar uma pessoa por linha:

```text
Ana Silva; ana@empresa.com; seller
Bruno Souza; bruno@empresa.com; director
Carla Lima; carla@empresa.com; admin
```

O perfil omitido assume `seller`. Perfis válidos: `seller`, `director`, `admin`.

## Segurança e limites

- O banco aplica RLS; esconder botões na interface não é considerado segurança.
- A função de cadastro exige JWT válido de um usuário cujo perfil no banco seja `admin`.
- O perfil do usuário não pode ser alterado pelo cliente autenticado.
- Somente a Edge Function usa a chave de serviço, no ambiente seguro do Supabase.
- Senhas temporárias são exibidas apenas na resposta de criação; guarde-as antes de fechar a tela.
- O app não registra vendas offline nesta primeira versão. O cache PWA permite abrir a estrutura da interface, mas autenticação, relatórios e gravações precisam de internet.
- O total vendido é a soma do valor das vendas, independentemente de estarem pagas; “Total recebido” soma apenas vendas pagas.

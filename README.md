# Controle de Pedidos e Estoque

Sistema web de controle de pedidos por setor e estoque de produtos de marcenaria. Roda direto no GitHub Pages, sem servidor.

- **Painel:** pedidos em aberto, urgentes, atrasados, pedidos por setor e itens com estoque baixo.
- **Pedidos:** criados por setor, com itens do catálogo ou **sob medida** (medidas e acabamento). O andamento é Novo → Aprovado → Em Produção → Pronto → Entregue (ou Cancelado), com histórico de quem fez cada etapa. Os pedidos podem ser impressos.
- **Estoque:** cadastro de produtos com saldo, estoque mínimo, entradas, saídas e ajuste de inventário. Quando um pedido é marcado como **Entregue**, os itens do catálogo saem do estoque automaticamente.
- **Setores:** cadastro editável.
- **Backup:** exportação dos dados em JSON.

## Modos de uso

| Modo | Quando | Como |
| --- | --- | --- |
| **Local** | Testar ou uso em um computador só | Já funciona. Os dados ficam no navegador. |
| **Nuvem** | Várias pessoas e computadores | Supabase (gratuito) + login por e-mail e senha |

## Ligar o banco na nuvem (Supabase), uns 10 minutos

1. Crie uma conta gratuita em https://supabase.com e clique em **New project**. Anote a senha do banco.
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo do arquivo `supabase.sql` e clique em **Run**.
3. Em **Authentication → Sign In / Providers**, **desligue** "Allow new users to sign up". Assim só quem você cadastrar consegue entrar.
4. Em **Authentication → Users → Add user → Create new user**, crie um usuário (e-mail e senha) para cada pessoa. Marque "Auto Confirm User".
5. Em **Project Settings → API** (ou **Data API**), copie a **Project URL** e a chave **anon public**.
6. Cole os dois valores no arquivo `config.js`:

   ```js
   window.APP_CONFIG = {
     empresa: "Nome da Sua Marcenaria",
     supabaseUrl: "https://xxxx.supabase.co",
     supabaseAnonKey: "eyJ..."
   };
   ```

A chave *anon* pode ficar no site: ela é pública por natureza, e o acesso aos dados é bloqueado para quem não fez login (regras de segurança no `supabase.sql`).

## Arquivos

- `index.html`: estrutura da página
- `style.css`: visual
- `app.js`: telas e regras do sistema
- `db.js`: gravação dos dados (local ou Supabase)
- `config.js`: configuração (nome da empresa e Supabase)
- `supabase.sql`: criação do banco

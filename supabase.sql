-- Banco do Controle de Pedidos (Supabase / PostgreSQL)
-- Cole tudo no Supabase em: SQL Editor > New query > Run.

create table if not exists setores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists produtos (
  id uuid primary key default gen_random_uuid(),
  codigo text,
  nome text not null,
  categoria text,
  unidade text not null default 'un',
  estoque_minimo numeric not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists pedidos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  setor_id uuid references setores(id),
  solicitante text,
  prioridade text not null default 'Normal',
  data_necessidade date,
  observacao text,
  status text not null default 'Novo',
  itens jsonb not null default '[]'::jsonb,
  historico jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists movimentacoes (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'saida')),
  quantidade numeric not null check (quantidade > 0),
  motivo text,
  pedido_id uuid references pedidos(id) on delete set null,
  usuario text,
  created_at timestamptz not null default now()
);

create index if not exists movimentacoes_produto_idx on movimentacoes (produto_id);
create index if not exists pedidos_setor_idx on pedidos (setor_id);

-- Segurança: só usuários logados leem e gravam.
alter table setores enable row level security;
alter table produtos enable row level security;
alter table pedidos enable row level security;
alter table movimentacoes enable row level security;

drop policy if exists "logados" on setores;
drop policy if exists "logados" on produtos;
drop policy if exists "logados" on pedidos;
drop policy if exists "logados" on movimentacoes;
create policy "logados" on setores for all to authenticated using (true) with check (true);
create policy "logados" on produtos for all to authenticated using (true) with check (true);
create policy "logados" on pedidos for all to authenticated using (true) with check (true);
create policy "logados" on movimentacoes for all to authenticated using (true) with check (true);

-- Setores iniciais (renomeie ou exclua depois pelo próprio sistema).
insert into setores (nome) values
  ('Administrativo'), ('Comercial'), ('Produção'), ('Montagem'), ('Expedição')
on conflict (nome) do nothing;

create table public.solicitacoesretrabalho (
  id uuid not null default gen_random_uuid (),
  created_at timestamp with time zone not null default now(),
  unidade text not null,
  sapcode text not null,
  responsavel text not null,
  responsavelemail text not null,
  solicitante text not null,
  data date not null,
  setorexecutante text not null,
  timestamp text null,
  ordensproducao text not null,
  quantidaderetrabalho numeric not null,
  descricaoretrabalho text not null,
  motivo text not null,
  operacoes jsonb null default '[]'::jsonb,
  materiais jsonb null default '[]'::jsonb,
  numero_retrabalho bigint generated always as identity not null,
  ordemretrabalho text null,
  implantado_em timestamp with time zone null,
  implantado_por text null,
  constraint solicitacoesretrabalho_pkey primary key (id)
) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_created_at on public.solicitacoesretrabalho using btree (created_at desc) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_solicitante on public.solicitacoesretrabalho using btree (solicitante) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_data on public.solicitacoesretrabalho using btree (data) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_setorexecutante on public.solicitacoesretrabalho using btree (setorexecutante) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_unidade on public.solicitacoesretrabalho using btree (unidade) TABLESPACE pg_default;

create index IF not exists idx_retrabalho_sapcode on public.solicitacoesretrabalho using btree (sapcode) TABLESPACE pg_default;
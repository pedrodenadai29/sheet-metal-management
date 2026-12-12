create table public.unidades (
  chave text not null,
  nome text not null,
  sap_code text null,
  ativo boolean not null default true,
  criado_em timestamp with time zone not null default now(),
  constraint unidades_pkey primary key (chave)
) TABLESPACE pg_default;
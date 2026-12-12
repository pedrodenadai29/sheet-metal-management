create table public.bobinas (
  id bigint generated always as identity not null,
  codigo character varying(50) not null,
  material character varying(50) not null,
  bitola numeric(10, 2) not null,
  largura integer not null,
  criado_em timestamp with time zone null default now(),
  atualizado_em timestamp with time zone null default now(),
  constraint bobinas_pkey primary key (id),
  constraint bobinas_codigo_key unique (codigo)
) TABLESPACE pg_default;

create index IF not exists idx_bobinas_material_bitola on public.bobinas using btree (material, bitola) TABLESPACE pg_default;

create index IF not exists idx_bobinas_largura on public.bobinas using btree (largura) TABLESPACE pg_default;

create index IF not exists idx_bobinas_codigo on public.bobinas using btree (codigo) TABLESPACE pg_default;
create table public.chapas (
  id bigint generated always as identity not null,
  codigo character varying(50) not null,
  material character varying(50) not null,
  bitola numeric(10, 2) not null,
  largura integer not null,
  comprimento integer not null,
  criado_em timestamp with time zone null default now(),
  atualizado_em timestamp with time zone null default now(),
  constraint chapas_pkey primary key (id),
  constraint chapas_codigo_key unique (codigo)
) TABLESPACE pg_default;

create index IF not exists idx_chapas_material_bitola on public.chapas using btree (material, bitola) TABLESPACE pg_default;

create index IF not exists idx_chapas_dimensoes on public.chapas using btree (largura, comprimento) TABLESPACE pg_default;

create index IF not exists idx_chapas_codigo on public.chapas using btree (codigo) TABLESPACE pg_default;

create index IF not exists chapas_material_idx on public.chapas using btree (material) TABLESPACE pg_default;

create index IF not exists chapas_comprimento_idx on public.chapas using btree (comprimento) TABLESPACE pg_default;
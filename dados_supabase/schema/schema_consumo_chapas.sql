create table public.consumo_chapas (
  id bigserial not null,
  fabrica text not null,
  codigo_chapa text not null,
  quantidade integer not null default 0,
  data_sol date not null,
  uploaded_at timestamp with time zone null default now(),
  constraint consumo_chapas_pkey primary key (id)
) TABLESPACE pg_default;

create index IF not exists idx_consumo_fabrica on public.consumo_chapas using btree (fabrica) TABLESPACE pg_default;

create index IF not exists idx_consumo_codigo on public.consumo_chapas using btree (codigo_chapa) TABLESPACE pg_default;

create index IF not exists idx_consumo_data_sol on public.consumo_chapas using btree (data_sol) TABLESPACE pg_default;
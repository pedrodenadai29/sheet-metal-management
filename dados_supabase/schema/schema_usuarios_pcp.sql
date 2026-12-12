create table public.usuarios_pcp (
  id uuid not null,
  nome text not null,
  email text not null,
  cargo text null,
  ativo boolean not null default true,
  criado_em timestamp with time zone not null default now(),
  ultimo_acesso timestamp with time zone not null default now(),
  unidades text[] null default '{}'::text[],
  constraint usuarios_pcp_pkey primary key (id),
  constraint usuarios_pcp_email_key unique (email),
  constraint usuarios_pcp_id_fkey foreign KEY (id) references auth.users (id) on delete CASCADE
) TABLESPACE pg_default;

create index IF not exists usuarios_pcp_criado_em_idx on public.usuarios_pcp using btree (criado_em) TABLESPACE pg_default;

create index IF not exists usuarios_pcp_cargo_idx on public.usuarios_pcp using btree (cargo) TABLESPACE pg_default;

create index IF not exists usuarios_pcp_ultimo_acesso_idx on public.usuarios_pcp using btree (ultimo_acesso) TABLESPACE pg_default;

create index IF not exists usuarios_pcp_ativo_idx on public.usuarios_pcp using btree (ativo) TABLESPACE pg_default;

create index IF not exists usuarios_pcp_nome_idx on public.usuarios_pcp using btree (nome) TABLESPACE pg_default;
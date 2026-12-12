create table public.usuarios (
  id bigint generated always as identity not null,
  email character varying(255) not null,
  ativo boolean null default true,
  criado_em timestamp without time zone null default now(),
  recebe_email boolean null,
  auth_id uuid null,
  perfil text null,
  funcionario text null,
  senha_hash text null,
  constraint usuarios_pkey primary key (id),
  constraint usuarios_email_key unique (email)
) TABLESPACE pg_default;
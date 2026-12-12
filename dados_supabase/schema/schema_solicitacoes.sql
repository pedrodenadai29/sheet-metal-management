create table public.solicitacoes (
  id bigint generated always as identity not null,
  material character varying(100) not null,
  bitola numeric(18, 3) not null,
  largura numeric(18, 3) not null,
  comprimento numeric(18, 3) not null,
  email_solicitante character varying(255) not null,
  decisao character varying(100) null default 'Pendente'::character varying,
  numero_solicitacao character varying(50) not null default (
    'CHAPA-'::text || (nextval('numero_solicitacao_seq'::regclass))::text
  ),
  status character varying(50) null default 'Pendente'::character varying,
  criado_em timestamp with time zone null default CURRENT_TIMESTAMP,
  motivo text null,
  arquivo_url text null,
  motivorejeicao text null,
  codigo_criado text null,
  motivoaprovacao text null,
  fabrica text null,
  constraint solicitacoes_pkey primary key (id)
) TABLESPACE pg_default;

create index IF not exists idx_solicitacoes_numero on public.solicitacoes using btree (numero_solicitacao) TABLESPACE pg_default;

create index IF not exists idx_solicitacoes_email on public.solicitacoes using btree (email_solicitante) TABLESPACE pg_default;

create index IF not exists idx_solicitacoes_status on public.solicitacoes using btree (status) TABLESPACE pg_default;

create index IF not exists idx_solicitacoes_decisao on public.solicitacoes using btree (decisao) TABLESPACE pg_default;

create index IF not exists idx_solicitacoes_criado_em on public.solicitacoes using btree (criado_em desc) TABLESPACE pg_default;
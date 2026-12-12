create table public.produtos (
  id bigserial not null,
  nome text not null,
  categoria text not null,
  cor text null,
  pdf_url text null,
  foto_url text null,
  notas text null,
  criado_em timestamp without time zone null default now(),
  atualizado_em timestamp without time zone null default now(),
  usuario_id bigint null,
  revisado_cadastrados boolean null default false,
  revisado_revisao1 boolean null default false,
  revisado_revisao2 boolean null default false,
  constraint produtos_pkey primary key (id),
  constraint produtos_usuario_id_fkey foreign KEY (usuario_id) references usuarios (id)
) TABLESPACE pg_default;

create trigger atualizar_produtos_timestamp BEFORE
update on produtos for EACH row
execute FUNCTION atualizar_timestamp ();
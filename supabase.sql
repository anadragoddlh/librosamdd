-- Pega todo esto en Supabase → SQL Editor → New query → Run

create table if not exists invitados (
  code text primary key,
  nombre text not null,
  celular text default '',
  correo text default '',
  tipo text not null default 'compra',          -- compra | especial
  estado text not null default 'sin-respuesta', -- sin-respuesta | confirmado | espera | no-asiste | cancelo
  cupo int unique,
  libro text default '',
  reconfirmado boolean not null default false,
  espera_desde timestamptz,
  confirmado_en timestamptz,
  creado timestamptz not null default now()
);
alter table invitados add column if not exists enviados jsonb not null default '{}';
alter table invitados add column if not exists mensaje text; -- mensaje de invitación personalizado ({link} = su invitación)
alter table invitados add column if not exists mas_tiempo boolean not null default false; -- dijo sí y pidió más tiempo para pagar
alter table invitados add column if not exists equipo boolean not null default false;     -- cortesía del equipo de trabajo (catering, apoyo)
alter table invitados add column if not exists flex boolean not null default false; -- dijo que sí por WhatsApp: recibe un mensaje más cercano el día límite

create table if not exists pedidos (
  id text primary key,
  creado timestamptz not null default now(),
  pago text not null default 'pendiente',       -- pendiente | aprobado | rechazado
  estado text,
  tipo text not null,                           -- tienda | evento | recoger
  nombre text, correo text, celular text, ciudad text, direccion text,
  dedicatoria text default '',
  regalo jsonb,
  items jsonb not null,
  envio int not null default 0,
  total int not null,
  invitado text references invitados(code) on delete set null,
  cupo int,
  bold_tx text,
  nota text default ''
);

create table if not exists avisos (
  id bigserial primary key,
  nombre text not null,
  celular text not null,
  fecha timestamptz not null default now()
);

-- Nadie de afuera puede leer ni escribir: solo el servidor del sitio, con la llave secreta.
alter table invitados enable row level security;
alter table pedidos enable row level security;
alter table avisos enable row level security;

-- Asigna el siguiente puesto libre sin que dos personas tomen el mismo.
create or replace function tomar_puesto(p_code text, p_max int) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(4242);
  select cupo into n from invitados where code = p_code and estado = 'confirmado' and cupo is not null;
  if n is not null then return n; end if;
  if (select count(*) from invitados where estado = 'confirmado' and tipo <> 'especial') >= p_max then return null; end if;
  select s into n from generate_series(1, p_max) s
    where s not in (select cupo from invitados where cupo is not null) order by s limit 1;
  if n is null then return null; end if;
  update invitados set cupo = n, estado = 'confirmado', confirmado_en = now(), reconfirmado = false where code = p_code;
  return n;
end $$;

revoke execute on function tomar_puesto(text, int) from public, anon, authenticated;

-- Permisos para el servidor del sitio (llave secreta)
grant usage on schema public to service_role;
grant all on table invitados, pedidos, avisos to service_role;
grant usage, select on sequence avisos_id_seq to service_role;
grant execute on function tomar_puesto(text, int) to service_role;

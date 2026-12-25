-- =========================================================
-- À exécuter sur la base FONTH : lecture seule des tâches ouvertes d'un compte, pour FAMAL.
-- La clé n'est jamais stockée ici, seulement son empreinte SHA-256. Pour couper l'accès :
-- delete from public.fonth_famal_keys;
-- =========================================================
create table if not exists public.fonth_famal_keys (
  hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.fonth_famal_keys enable row level security;
revoke all on public.fonth_famal_keys from anon, authenticated;

-- Tâches non terminées des espaces du compte : celles qui lui sont confiées et celles sans responsable.
create or replace function public.fonth_famal_tasks(p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid;
begin
  select user_id into uid from public.fonth_famal_keys
   where hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if uid is null then raise exception 'Clé invalide'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(t) order by t.due nulls last, t.created_at)
    from (
      select i.id, i.name, b.name as project, st.v as status, pr.v as priority, du.v as due, i.created_at
      from public.fonth_items i
      join public.fonth_boards b on b.id = i.board_id
      join public.fonth_members m on m.workspace_id = b.workspace_id and m.user_id = uid
      left join lateral (select i."values"->>c.id::text v from public.fonth_columns c where c.board_id = b.id and c.type = 'status' order by c.position limit 1) st on true
      left join lateral (select i."values"->>c.id::text v from public.fonth_columns c where c.board_id = b.id and c.type = 'priority' order by c.position limit 1) pr on true
      left join lateral (select nullif(i."values"->>c.id::text, '') v from public.fonth_columns c where c.board_id = b.id and c.type = 'date' order by (c.role = 'due') desc nulls last, c.position desc limit 1) du on true
      left join lateral (select nullif(i."values"->>c.id::text, '') v from public.fonth_columns c where c.board_id = b.id and c.type = 'person' order by c.position limit 1) pe on true
      where i.name <> '' and st.v is distinct from 'done' and (pe.v is null or pe.v = m.id::text)
      limit 100
    ) t), '[]'::jsonb);
end $$;
revoke all on function public.fonth_famal_tasks(text) from public;
grant execute on function public.fonth_famal_tasks(text) to anon, authenticated;

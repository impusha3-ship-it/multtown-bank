begin;

create schema if not exists school_summit;
revoke all on schema school_summit from public, anon, authenticated;

create table if not exists school_summit.rooms (
  code text primary key check (code ~ '^[0-9A-F]{8}$'),
  host_key text not null,
  team_keys text[] not null check (cardinality(team_keys) = 10),
  state jsonb not null,
  visible jsonb not null,
  orders jsonb not null default '{}',
  diplomacy jsonb not null default '[]',
  revision integer not null default 0
);
alter table school_summit.rooms enable row level security;
revoke all on school_summit.rooms from public, anon, authenticated;

create table if not exists school_summit.presence (
  room text not null references school_summit.rooms(code) on delete cascade,
  team integer not null check (team between 0 and 9),
  seen_at timestamptz not null,
  primary key (room, team)
);
alter table school_summit.presence enable row level security;
revoke all on school_summit.presence from public, anon, authenticated;

create or replace function public.school_summit_room(
  op text, room_code text, access_key text default '',
  payload jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, school_summit
as $$
declare
  room school_summit.rooms%rowtype;
  role_id integer;
  phase text;
  me integer;
  target integer;
  event text;
  item jsonb;
  window_no integer;
  current_ms bigint := (extract(epoch from statement_timestamp()) * 1000)::bigint;
begin
  if op = 'create' then
    if access_key !~ '^[0-9a-f]{48}$' or
       jsonb_typeof(payload->'teamKeys') <> 'array' or
       jsonb_array_length(payload->'teamKeys') <> 10 or
       exists(select 1 from jsonb_array_elements_text(payload->'teamKeys') key(value)
              where key.value !~ '^[0-9a-f]{48}$' or key.value = access_key) or
       (select count(distinct value) from jsonb_array_elements_text(payload->'teamKeys')) <> 10 then
      raise exception 'Неверные ключи комнаты.';
    end if;
    insert into school_summit.rooms(code,host_key,team_keys,state,visible)
    values (room_code,access_key,array(select jsonb_array_elements_text(payload->'teamKeys')),
            payload->'state',payload->'visible');
    return '{}'::jsonb;
  end if;

  if op = 'view' then
    select * into room from school_summit.rooms where code = room_code;
  else
    select * into room from school_summit.rooms where code = room_code for update;
  end if;
  if not found then raise exception 'Комната не найдена.'; end if;
  role_id := case when room.host_key = access_key then 0 else array_position(room.team_keys,access_key) end;
  if access_key <> '' and role_id is null then raise exception 'Неверный код доступа.'; end if;
  phase := room.state->>'phase';
  me := role_id - 1;

  if op = 'view' then
    if role_id > 0 then
      insert into school_summit.presence as presence(room,team,seen_at)
      values (room_code,me,statement_timestamp())
      on conflict on constraint presence_pkey do update set seen_at = excluded.seen_at
      where presence.seen_at < statement_timestamp() - interval '8 seconds';
    end if;
    return jsonb_build_object(
      'view', room.visible, 'revision',room.revision, 'role',role_id, 'now', current_ms,
      'connected', case when role_id = 0 or phase = 'lobby' then (
        select coalesce(jsonb_agg(team order by team), '[]'::jsonb) from school_summit.presence
        where presence.room = room_code and seen_at >= statement_timestamp() - interval '30 seconds'
      ) end,
      'ready', case when phase = 'orders' then (select jsonb_agg(key::integer) from jsonb_object_keys(room.orders) as keys(key)) end,
      'diplomacy', case when role_id = 0 then room.diplomacy
        when role_id is not null then (select jsonb_agg(x) from jsonb_array_elements(room.diplomacy) as items(x)
          where (x->>'from')::integer = me or (x->>'to')::integer = me) end,
      'team', case when role_id > 0 then room.state->'countries'->me end,
      'order', case when role_id > 0 then room.orders->me::text end,
      'state', case when role_id = 0 then room.state end,
      'orders', case when role_id = 0 then room.orders end,
      'teamKeys', case when role_id = 0 then to_jsonb(room.team_keys) end
    );
  elsif op = 'submit' then
    if role_id is null or role_id <= 0 or phase <> 'orders' or
       (payload->>'round')::integer is distinct from (room.state->>'round')::integer or
       (room.state->>'paused' is null and (room.state->>'deadline')::bigint < current_ms) then
      raise exception 'Приказы в этой фазе закрыты.';
    end if;
    if not exists (select 1 from jsonb_array_elements(room.state->'countries'->me->'cities') t
                   where (t->>'life')::integer > 0) then raise exception 'У страны нет действующих городов.'; end if;
    if jsonb_typeof(payload->'order') is distinct from 'array' or
       jsonb_array_length(payload->'order') > 32 or pg_column_size(payload->'order') > 8192 then
      raise exception 'Неверный бланк приказа.';
    end if;
    update school_summit.rooms set orders = jsonb_set(orders,array[me::text],payload->'order'),
      revision = revision + 1 where code = room_code;
  elsif op = 'diplomacy' then
    if role_id is null or role_id <= 0 or phase <> 'talks' or
       (room.state->>'paused' is null and (room.state->>'deadline')::bigint < current_ms) then
      raise exception 'Переговоры закрыты.';
    end if;
    target := (payload->>'target')::integer;
    event := payload->>'event';
    if target is null or target < 0 or target > 9 or target = me or event is null then
      raise exception 'Выберите другую страну.';
    end if;
    window_no := case when coalesce((room.state->>'paused')::bigint,(room.state->>'deadline')::bigint-current_ms) > 240000 then 1 else 2 end;
    item := jsonb_build_object('from',me,'to',target,'event',event,'window',window_no);
    if event in ('meet','accept') then
      if exists (select 1 from jsonb_array_elements(room.diplomacy) t
          where t->>'event' = 'accept' and (t->>'window')::integer = window_no
          and ((t->>'from')::integer in (me,target) or (t->>'to')::integer in (me,target))) then
        raise exception 'Одна из стран уже договорилась о встрече в этом окне.';
      end if;
      if event = 'accept' then
        if not (room.diplomacy @> jsonb_build_array(jsonb_build_object('from',target,'to',me,'event','meet','window',window_no))) then
          raise exception 'Приглашение отсутствует или истекло.';
        end if;
      else
        select coalesce(jsonb_agg(t), '[]'::jsonb) into room.diplomacy
        from jsonb_array_elements(room.diplomacy) t where not
          (t->>'event' = 'meet' and (t->>'from')::integer = me and (t->>'window')::integer = window_no);
      end if;
    elsif event in ('ally','confirm','break') then
      if event = 'confirm' and not (room.diplomacy @>
        jsonb_build_array(jsonb_build_object('from',target,'to',me,'event','ally'))) then
        raise exception 'Предложение союза отсутствует.';
      end if;
      if event <> 'ally' then
        select coalesce(jsonb_agg(t), '[]'::jsonb) into room.diplomacy
        from jsonb_array_elements(room.diplomacy) t where not (
          t->>'event' = 'ally' and ((t->>'from')::integer = me and (t->>'to')::integer = target
          or (t->>'from')::integer = target and (t->>'to')::integer = me));
      end if;
      item := item - 'window';
      if event in ('confirm','break') then
        select coalesce(jsonb_agg(t), '[]'::jsonb) into room.diplomacy
        from jsonb_array_elements(room.diplomacy) t where not (
          t->>'event' in ('confirm','break') and ((t->>'from')::integer = me and (t->>'to')::integer = target
          or (t->>'from')::integer = target and (t->>'to')::integer = me));
      end if;
    else raise exception 'Неизвестное действие.';
    end if;
    if not (room.diplomacy @> jsonb_build_array(item)) then
      update school_summit.rooms set diplomacy = room.diplomacy || jsonb_build_array(item), revision = revision + 1
      where code = room_code;
    end if;
  elsif op = 'save' then
    if role_id is distinct from 0 then raise exception 'Только ведущий управляет игрой.'; end if;
    if (payload->>'revision')::integer is distinct from room.revision then
      raise exception 'Данные обновились. Повторите действие.';
    end if;
    update school_summit.rooms
    set state = payload->'state', visible = payload->'visible', revision = revision + 1,
        orders = case when payload->>'reset' = 'true' then '{}'::jsonb else orders end,
        diplomacy = case when payload->>'reset' = 'true' then '[]'::jsonb else diplomacy end
    where code = room_code;
  else raise exception 'Неизвестное действие.';
  end if;
  return '{}'::jsonb;
end;
$$;

revoke all on function public.school_summit_room(text,text,text,jsonb) from public;
grant execute on function public.school_summit_room(text,text,text,jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
commit;

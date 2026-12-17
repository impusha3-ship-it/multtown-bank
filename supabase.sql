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
  room_regulation text;
  prepared jsonb;
  city_names jsonb;
  country_name text;
  city_entry record;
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
  room_regulation := room.state->>'regulation';
  me := role_id - 1;
  prepared := coalesce(room.state->'prepared', '[]'::jsonb);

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
      'prepared', case when phase = 'lobby' then prepared end,
      'ready', case when phase = 'orders' or (phase = 'talks' and room_regulation = '2')
        then (select jsonb_agg(key::integer) from jsonb_object_keys(room.orders) as keys(key)) end,
      'diplomacy', case when role_id = 0 then room.diplomacy
        when role_id is not null then (select jsonb_agg(x) from jsonb_array_elements(room.diplomacy) as items(x)
          where (x->>'from')::integer = me or (x->>'to')::integer = me) end,
      'team', case when role_id > 0 then room.state->'countries'->me end,
      'order', case when role_id > 0 then room.orders->me::text end,
      'state', case when role_id = 0 then room.state end,
      'orders', case when role_id = 0 then room.orders end,
      'teamKeys', case when role_id = 0 then to_jsonb(room.team_keys) end
    );
  elsif op = 'setup' then
    if role_id is null or role_id <= 0 or phase <> 'lobby' then
      raise exception 'Изменить названия можно только на подготовке.';
    end if;
    if jsonb_typeof(payload->'ready') is distinct from 'boolean' then
      raise exception 'Укажите готовность команды.';
    end if;
    if payload->>'ready' = 'true' then
      country_name := btrim(payload->>'name');
      city_names := payload->'cities';
      if jsonb_typeof(payload->'name') is distinct from 'string' or
         char_length(country_name) not between 1 and 28 or country_name ~ '[[:cntrl:]]' or
         jsonb_typeof(city_names) is distinct from 'array' then
        raise exception 'Введите название страны и четырёх городов, до 28 символов в каждом.';
      end if;
      if jsonb_array_length(city_names) <> 4 or exists (
        select 1 from jsonb_array_elements(city_names) as cities(name)
        where jsonb_typeof(name) <> 'string' or char_length(btrim(name #>> '{}')) not between 1 and 28 or
          (name #>> '{}') ~ '[[:cntrl:]]'
      ) then
        raise exception 'Введите название каждого города, до 28 символов.';
      end if;
      room.state := jsonb_set(room.state,array['countries',me::text,'name'],to_jsonb(country_name));
      room.visible := jsonb_set(room.visible,array['countries',me::text,'name'],to_jsonb(country_name));
      for city_entry in select to_jsonb(btrim(name)) as name, (position - 1)::text as city
        from jsonb_array_elements_text(city_names) with ordinality as cities(name,position)
      loop
        room.state := jsonb_set(room.state,array['countries',me::text,'cities',city_entry.city,'name'],city_entry.name);
        room.visible := jsonb_set(room.visible,array['countries',me::text,'cities',city_entry.city,'name'],city_entry.name);
      end loop;
      if not (prepared @> jsonb_build_array(me)) then prepared := prepared || jsonb_build_array(me); end if;
    else
      select coalesce(jsonb_agg(team), '[]'::jsonb) into prepared
      from jsonb_array_elements(prepared) as teams(team) where team <> to_jsonb(me);
    end if;
    update school_summit.rooms
    set state = jsonb_set(room.state,'{prepared}',prepared), visible = room.visible, revision = revision + 1
    where code = room_code;
  elsif op = 'submit' then
    if role_id is null or role_id <= 0 or
       phase is distinct from (case when room_regulation = '2' then 'talks' else 'orders' end) or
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
    window_no := case when coalesce((room.state->>'paused')::bigint,(room.state->>'deadline')::bigint-current_ms) >
      (case when room_regulation = '2' then 300000 else 240000 end) then 1 else 2 end;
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
    if phase = 'lobby' and (payload->'state'->>'phase') <> 'lobby' and
       (room_regulation = '2' or payload->'state'->>'regulation' = '2') and
       not (prepared @> '[0,1,2,3,4,5,6,7,8,9]'::jsonb) then
      raise exception 'Дождитесь готовности всех десяти команд.';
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

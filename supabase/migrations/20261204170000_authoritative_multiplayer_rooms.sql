-- Authoritative room registry and server-validated memberships.
-- Realtime remains the low-latency transport; room access is grounded in
-- durable memberships instead of accepting arbitrary client-selected UUIDs.

create extension if not exists pgcrypto;

create table if not exists public.multiplayer_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null default 'Bear Meadow',
  visibility text not null default 'private' check (visibility in ('private','public')),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  capacity smallint not null default 8 check (capacity between 2 and 16),
  world_id text not null default 'meadow' check (world_id in ('meadow','living-room')),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint multiplayer_rooms_name_length check (char_length(name) between 1 and 32)
);

create index if not exists multiplayer_rooms_public_open_idx
  on public.multiplayer_rooms (visibility, status, created_at desc)
  where visibility = 'public' and status = 'open';

create table if not exists public.multiplayer_room_members (
  room_id uuid not null references public.multiplayer_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists multiplayer_room_members_user_idx
  on public.multiplayer_room_members (user_id, last_seen_at desc);
-- One active room membership per authenticated player, including concurrent joins.
create unique index if not exists multiplayer_one_room_per_user_idx
  on public.multiplayer_room_members (user_id);

create or replace function public.bear_room_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  candidate text;
begin
  loop
    candidate := upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6));
    if not exists (select 1 from public.multiplayer_rooms where room_code = candidate) then
      return candidate;
    end if;
  end loop;
end;
$$;

create or replace function public.bear_create_room(
  p_name text default 'Bear Meadow',
  p_visibility text default 'private',
  p_capacity integer default 8,
  p_world_id text default 'meadow'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room public.multiplayer_rooms;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(trim(coalesce(p_name,''))) not between 1 and 32 then
    raise exception 'Room name must be between 1 and 32 characters';
  end if;
  if p_visibility not in ('private','public') then raise exception 'Invalid room visibility'; end if;
  if p_capacity not between 2 and 16 then raise exception 'Room capacity must be between 2 and 16'; end if;
  if p_world_id not in ('meadow','living-room') then raise exception 'Invalid world'; end if;

  -- Keep one active room membership per player. Close a room previously
  -- owned by this player before moving to a new room.
  update public.multiplayer_rooms r set status = 'closed', updated_at = now()
  where r.owner_id = v_user and r.status = 'open'
    and exists (select 1 from public.multiplayer_room_members m where m.room_id = r.id and m.user_id = v_user);
  delete from public.multiplayer_room_members where room_id in (
    select id from public.multiplayer_rooms where owner_id = v_user and status = 'closed'
  );
  delete from public.multiplayer_room_members where user_id = v_user;

  insert into public.multiplayer_rooms(room_code,name,visibility,owner_id,capacity,world_id)
  values (public.bear_room_code(), trim(p_name), p_visibility, v_user, p_capacity, p_world_id)
  returning * into v_room;

  insert into public.multiplayer_room_members(room_id,user_id,role)
  values (v_room.id,v_user,'owner');

  return jsonb_build_object(
    'id', v_room.id, 'room_code', v_room.room_code, 'name', v_room.name,
    'visibility', v_room.visibility, 'owner_id', v_room.owner_id,
    'capacity', v_room.capacity, 'world_id', v_room.world_id, 'role', 'owner'
  );
end;
$$;

create or replace function public.bear_join_room(
  p_room_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room public.multiplayer_rooms;
  v_count integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_room_code is null or p_room_code !~ '^[A-Za-z0-9]{6}$' then
    raise exception 'Enter a valid six-character room code';
  end if;

  select * into v_room
  from public.multiplayer_rooms
  where room_code = upper(p_room_code) and status = 'open'
  for update;

  if not found then raise exception 'Room not found or closed'; end if;

  if exists (
    select 1 from public.multiplayer_room_members m
    where m.room_id = v_room.id and m.user_id = v_user
  ) then
    update public.multiplayer_room_members
      set last_seen_at = now()
      where room_id = v_room.id and user_id = v_user;
    return jsonb_build_object(
      'id',v_room.id,'room_code',v_room.room_code,'name',v_room.name,
      'visibility',v_room.visibility,'owner_id',v_room.owner_id,
      'capacity',v_room.capacity,'world_id',v_room.world_id,
      'role',(select role from public.multiplayer_room_members where room_id=v_room.id and user_id=v_user)
    );
  end if;

  select count(*) into v_count
  from public.multiplayer_room_members where room_id = v_room.id;

  if v_count >= v_room.capacity then raise exception 'Room is full'; end if;

  update public.multiplayer_rooms r set status = 'closed', updated_at = now()
  where r.owner_id = v_user and r.id <> v_room.id and r.status = 'open'
    and exists (select 1 from public.multiplayer_room_members m where m.room_id = r.id and m.user_id = v_user);
  delete from public.multiplayer_room_members where room_id in (
    select id from public.multiplayer_rooms where owner_id = v_user and status = 'closed'
  );
  delete from public.multiplayer_room_members where user_id = v_user;
  insert into public.multiplayer_room_members(room_id,user_id,role)
  values (v_room.id,v_user,'member');

  return jsonb_build_object(
    'id',v_room.id,'room_code',v_room.room_code,'name',v_room.name,
    'visibility',v_room.visibility,'owner_id',v_room.owner_id,
    'capacity',v_room.capacity,'world_id',v_room.world_id,'role','member'
  );
end;
$$;

create or replace function public.bear_leave_room()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_owner uuid;
begin
  if v_user is null then return false; end if;
  select room_id into v_room_id from public.multiplayer_room_members where user_id = v_user;
  if v_room_id is null then return true; end if;
  select owner_id into v_owner from public.multiplayer_rooms where id = v_room_id;

  delete from public.multiplayer_room_members where room_id = v_room_id and user_id = v_user;

  if v_owner = v_user then
    update public.multiplayer_rooms set status = 'closed', updated_at = now()
    where id = v_room_id;
    delete from public.multiplayer_room_members where room_id = v_room_id;
  end if;
  return true;
end;
$$;

create or replace function public.bear_kick_room_member(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select room_id into v_room_id
  from public.multiplayer_room_members
  where user_id = v_user and role = 'owner';
  if v_room_id is null then raise exception 'Only the room owner can remove members'; end if;
  if p_user_id = v_user then raise exception 'Use leave room to exit'; end if;

  delete from public.multiplayer_room_members
  where room_id = v_room_id and user_id = p_user_id;
  return found;
end;
$$;

create or replace function public.bear_list_public_rooms()
returns table (
  id uuid, room_code text, name text, owner_id uuid, owner_name text,
  capacity integer, player_count bigint, world_id text, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.room_code, r.name, r.owner_id, p.username,
         r.capacity,
         (select count(*) from public.multiplayer_room_members m where m.room_id = r.id),
         r.world_id, r.created_at
  from public.multiplayer_rooms r
  join public.profiles p on p.id = r.owner_id
  where r.visibility = 'public' and r.status = 'open'
    and exists (select 1 from public.multiplayer_room_members m where m.room_id = r.id)
  order by r.created_at desc
  limit 50;
$$;

create or replace function public.bear_list_room_members()
returns table (
  user_id uuid, username text, display_name text, avatar_url text, role text, joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_room_id uuid;
begin
  select room_id into v_room_id from public.multiplayer_room_members where user_id = auth.uid();
  if v_room_id is null then return; end if;
  return query
    select m.user_id,p.username,p.display_name,p.avatar_url,m.role,m.joined_at
    from public.multiplayer_room_members m
    join public.profiles p on p.id=m.user_id
    where m.room_id=v_room_id
    order by m.joined_at;
end;
$$;

alter table public.multiplayer_rooms enable row level security;
alter table public.multiplayer_room_members enable row level security;

drop policy if exists "Room members can view their room" on public.multiplayer_rooms;
create policy "Room members can view their room"
  on public.multiplayer_rooms for select to authenticated
  using (exists (
    select 1 from public.multiplayer_room_members m
    where m.room_id = multiplayer_rooms.id and m.user_id = (select auth.uid())
  ));

drop policy if exists "Members can view their room membership" on public.multiplayer_room_members;
-- Member rosters are exposed through the SECURITY DEFINER RPC, avoiding
-- recursive RLS on this table and preventing direct cross-room row access.
create policy "Players can view their own room membership"
  on public.multiplayer_room_members for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.multiplayer_rooms from anon, authenticated;
revoke all on public.multiplayer_room_members from anon, authenticated;
grant select on public.multiplayer_rooms, public.multiplayer_room_members to authenticated;

revoke all on function public.bear_room_code() from public, anon, authenticated;
revoke all on function public.bear_create_room(text,text,integer,text) from public, anon;
revoke all on function public.bear_join_room(text) from public, anon;
revoke all on function public.bear_leave_room() from public, anon;
revoke all on function public.bear_kick_room_member(uuid) from public, anon;
revoke all on function public.bear_list_public_rooms() from public, anon;
revoke all on function public.bear_list_room_members() from public, anon;
grant execute on function public.bear_create_room(text,text,integer,text) to authenticated;
grant execute on function public.bear_join_room(text) to authenticated;
grant execute on function public.bear_leave_room() to authenticated;
grant execute on function public.bear_kick_room_member(uuid) to authenticated;
grant execute on function public.bear_list_public_rooms() to authenticated;
grant execute on function public.bear_list_room_members() to authenticated;

-- A room's channel is joinable only by a current, durable room member.
drop policy if exists "Friend invite participants can read their world channel" on realtime.messages;
drop policy if exists "Friend invite participants can publish to their world channel" on realtime.messages;
create policy "Room members can receive private game channel messages"
  on realtime.messages for select to authenticated
  using (
    extension in ('broadcast','presence')
    and exists (
      select 1 from public.multiplayer_room_members m
      join public.multiplayer_rooms r on r.id = m.room_id
      where m.user_id = (select auth.uid())
        and r.status = 'open'
        and (select realtime.topic()) = 'bear-friend-world:' || m.room_id::text
    )
  );
create policy "Room members can publish private game channel messages"
  on realtime.messages for insert to authenticated
  with check (
    extension in ('broadcast','presence')
    and exists (
      select 1 from public.multiplayer_room_members m
      join public.multiplayer_rooms r on r.id = m.room_id
      where m.user_id = (select auth.uid())
        and r.status = 'open'
        and (select realtime.topic()) = 'bear-friend-world:' || m.room_id::text
    )
  );

-- Complete room invitation joins, room chat and persistent character profiles.
alter table public.profiles
  add column if not exists fur_index smallint not null default 0 check (fur_index between 0 and 31),
  add column if not exists accessory_index smallint not null default 0 check (accessory_index between 0 and 31),
  add column if not exists stats jsonb not null default '{}'::jsonb,
  add column if not exists last_active_at timestamptz not null default now();

create or replace function public.bear_update_profile_cosmetics(p_fur smallint, p_accessory smallint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_fur not between 0 and 31 or p_accessory not between 0 and 31 then
    raise exception 'Invalid character appearance';
  end if;
  update public.profiles
    set fur_index=p_fur, accessory_index=p_accessory, last_active_at=now()
    where id=auth.uid();
  return found;
end;
$$;
revoke all on function public.bear_update_profile_cosmetics(smallint,smallint) from public,anon;
grant execute on function public.bear_update_profile_cosmetics(smallint,smallint) to authenticated;

create or replace function public.bear_join_invited_room(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.world_invites;
  v_room public.multiplayer_rooms;
  v_count integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select * into v_invite
    from public.world_invites
    where id=p_invite_id and guest_id=v_user and status='accepted';
  if not found then raise exception 'This invitation is no longer valid'; end if;

  select * into v_room from public.multiplayer_rooms
    where id=v_invite.room_id and status='open' for update;
  if not found then raise exception 'The host room is closed'; end if;

  if exists (select 1 from public.multiplayer_room_members where room_id=v_room.id and user_id=v_user) then
    update public.multiplayer_room_members set last_seen_at=now()
      where room_id=v_room.id and user_id=v_user;
  else
    select count(*) into v_count from public.multiplayer_room_members where room_id=v_room.id;
    if v_count >= v_room.capacity then raise exception 'Room is full'; end if;

    update public.multiplayer_rooms r set status='closed',updated_at=now()
      where r.owner_id=v_user and r.id<>v_room.id and r.status='open'
        and exists (select 1 from public.multiplayer_room_members m where m.room_id=r.id and m.user_id=v_user);
    delete from public.multiplayer_room_members where room_id in (
      select id from public.multiplayer_rooms where owner_id=v_user and status='closed'
    );
    delete from public.multiplayer_room_members where user_id=v_user;
    insert into public.multiplayer_room_members(room_id,user_id,role)
      values(v_room.id,v_user,'member');
  end if;

  return jsonb_build_object(
    'id',v_room.id,'room_code',v_room.room_code,'name',v_room.name,
    'visibility',v_room.visibility,'owner_id',v_room.owner_id,
    'capacity',v_room.capacity,'world_id',v_room.world_id,'role','member'
  );
end;
$$;
revoke all on function public.bear_join_invited_room(uuid) from public,anon;
grant execute on function public.bear_join_invited_room(uuid) to authenticated;

create or replace function public.bear_touch_room()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;
  update public.multiplayer_room_members
    set last_seen_at=now() where user_id=auth.uid();
  update public.profiles set last_active_at=now() where id=auth.uid();
  return found;
end;
$$;
revoke all on function public.bear_touch_room() from public,anon;
grant execute on function public.bear_touch_room() to authenticated;

create table if not exists public.multiplayer_room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.multiplayer_rooms(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 240),
  created_at timestamptz not null default now()
);
create index if not exists multiplayer_room_messages_history_idx
  on public.multiplayer_room_messages(room_id,created_at desc);
alter table public.multiplayer_room_messages enable row level security;
drop policy if exists "Members can read room messages" on public.multiplayer_room_messages;
create policy "Members can read room messages"
  on public.multiplayer_room_messages for select to authenticated
  using (exists (
    select 1 from public.multiplayer_room_members m
    where m.room_id=multiplayer_room_messages.room_id and m.user_id=(select auth.uid())
  ));
revoke all on public.multiplayer_room_messages from anon,authenticated;
grant select on public.multiplayer_room_messages to authenticated;

create table if not exists public.multiplayer_room_chat_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_sent_at timestamptz not null default now()
);
alter table public.multiplayer_room_chat_limits enable row level security;
revoke all on public.multiplayer_room_chat_limits from anon,authenticated;

create or replace function public.bear_send_room_message(p_message text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_message text := trim(coalesce(p_message,''));
  v_row public.multiplayer_room_messages;
  v_allowed uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if char_length(v_message) not between 1 and 240 then
    raise exception 'Messages must be between 1 and 240 characters';
  end if;
  select room_id into v_room_id from public.multiplayer_room_members where user_id=v_user;
  if v_room_id is null then raise exception 'Join a room before chatting'; end if;

  insert into public.multiplayer_room_chat_limits(user_id,last_sent_at)
    values(v_user,now())
    on conflict(user_id) do update set last_sent_at=excluded.last_sent_at
      where public.multiplayer_room_chat_limits.last_sent_at <= now()-interval '700 milliseconds'
    returning user_id into v_allowed;
  if v_allowed is null then raise exception 'You are sending messages too quickly'; end if;

  insert into public.multiplayer_room_messages(room_id,sender_id,message)
    values(v_room_id,v_user,v_message) returning * into v_row;

  return (
    select jsonb_build_object(
      'id',v_row.id,'room_id',v_row.room_id,'sender_id',v_row.sender_id,
      'username',p.username,'display_name',p.display_name,
      'message',v_row.message,'created_at',v_row.created_at
    )
    from public.profiles p where p.id=v_user
  );
end;
$$;
revoke all on function public.bear_send_room_message(text) from public,anon;
grant execute on function public.bear_send_room_message(text) to authenticated;

create or replace function public.bear_room_chat_history()
returns table (
  id uuid, room_id uuid, sender_id uuid, username text, display_name text,
  message text, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_room_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select room_id into v_room_id from public.multiplayer_room_members where user_id=auth.uid();
  if v_room_id is null then raise exception 'Join a room before viewing chat'; end if;
  return query
    select m.id,m.room_id,m.sender_id,p.username,p.display_name,m.message,m.created_at
    from public.multiplayer_room_messages m
    join public.profiles p on p.id=m.sender_id
    where m.room_id=v_room_id
    order by m.created_at desc
    limit 50;
end;
$$;
revoke all on function public.bear_room_chat_history() from public,anon;
grant execute on function public.bear_room_chat_history() to authenticated;

create or replace function public.broadcast_bear_room_chat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.broadcast_changes(
    'bear-friend-world:' || new.room_id::text,
    'room_chat',
    'INSERT',
    'multiplayer_room_messages',
    'public',
    new,
    null
  );
  return null;
end;
$$;
revoke all on function public.broadcast_bear_room_chat() from public,anon,authenticated;
drop trigger if exists broadcast_bear_room_chat_insert on public.multiplayer_room_messages;
create trigger broadcast_bear_room_chat_insert
  after insert on public.multiplayer_room_messages
  for each row execute function public.broadcast_bear_room_chat();

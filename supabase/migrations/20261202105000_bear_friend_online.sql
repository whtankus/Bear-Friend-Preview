-- Bear-Friend online accounts, username directory, friend requests and world invitations.
-- Applied to the dedicated Bear-Friend Supabase project on 2026-12-02.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null default 'Bear',
  avatar_url text,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username = lower(username) and username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_display_name_length check (char_length(display_name) between 1 and 24)
);

create or replace function public.create_bear_friend_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare requested_username text;
begin
  requested_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if requested_username !~ '^[a-z0-9_]{3,20}$' then
    requested_username := 'bear_' || replace(left(new.id::text, 8), '-', '');
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, requested_username, coalesce(nullif(left(new.raw_user_meta_data ->> 'display_name', 24), ''), 'Bear'))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_bear_friend_profile() from public, anon, authenticated;
create trigger on_auth_user_created_bear_friend
  after insert on auth.users for each row execute function public.create_bear_friend_profile();

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_low uuid generated always as (least(sender_id, receiver_id)) stored,
  user_high uuid generated always as (greatest(sender_id, receiver_id)) stored,
  constraint friend_requests_no_self check (sender_id <> receiver_id),
  constraint friend_requests_unique_pair unique (user_low, user_high)
);
create index friend_requests_receiver_status_idx on public.friend_requests(receiver_id, status);
create index friend_requests_sender_status_idx on public.friend_requests(sender_id, status);

create or replace function public.guard_friend_request_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.sender_id <> old.sender_id or new.receiver_id <> old.receiver_id or new.created_at <> old.created_at then
    raise exception 'Friend request participants cannot be changed';
  end if;
  if old.status <> 'pending' or new.status not in ('accepted','declined') then
    raise exception 'Invalid friend request transition';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.guard_friend_request_update() from public, anon, authenticated;
create trigger guard_friend_request_update before update on public.friend_requests
  for each row execute function public.guard_friend_request_update();

create table public.world_invites (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  guest_id uuid not null references public.profiles(id) on delete cascade,
  room_id uuid not null default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  responded_at timestamptz,
  constraint world_invites_no_self check (host_id <> guest_id)
);
create index world_invites_guest_pending_idx on public.world_invites(guest_id, status, created_at desc);
create index world_invites_host_idx on public.world_invites(host_id, created_at desc);

create or replace function public.guard_world_invite_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.host_id <> old.host_id or new.guest_id <> old.guest_id or new.room_id <> old.room_id
    or new.created_at <> old.created_at or new.expires_at <> old.expires_at then
    raise exception 'Invite details cannot be changed';
  end if;
  if old.status <> 'pending' or new.status not in ('accepted','declined') then
    raise exception 'Invalid invite transition';
  end if;
  new.responded_at := now();
  return new;
end;
$$;
revoke all on function public.guard_world_invite_update() from public, anon, authenticated;
create trigger guard_world_invite_update before update on public.world_invites
  for each row execute function public.guard_world_invite_update();

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.world_invites enable row level security;

create policy "Authenticated users can search profiles" on public.profiles
  for select to authenticated using (true);
create policy "Users can update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "Users can view their friend requests" on public.friend_requests
  for select to authenticated using ((select auth.uid()) in (sender_id, receiver_id));
create policy "Users can send friend requests" on public.friend_requests
  for insert to authenticated with check (
    (select auth.uid()) = sender_id and exists (
      select 1 from public.profiles p where p.id = receiver_id and p.id <> (select auth.uid())
    )
  );
create policy "Receivers can respond to friend requests" on public.friend_requests
  for update to authenticated using ((select auth.uid()) = receiver_id and status = 'pending')
  with check ((select auth.uid()) = receiver_id and status in ('accepted','declined'));

create policy "Invite participants can view world invites" on public.world_invites
  for select to authenticated using ((select auth.uid()) in (host_id, guest_id));
create policy "Friends can invite to their world" on public.world_invites
  for insert to authenticated with check (
    (select auth.uid()) = host_id and exists (
      select 1 from public.friend_requests f
      where f.status = 'accepted'
        and ((f.sender_id = host_id and f.receiver_id = guest_id)
          or (f.sender_id = guest_id and f.receiver_id = host_id))
    )
  );
create policy "Guests can accept or decline invites" on public.world_invites
  for update to authenticated using ((select auth.uid()) = guest_id and status = 'pending' and expires_at > now())
  with check ((select auth.uid()) = guest_id and status in ('accepted','declined'));

grant select, update on public.profiles to authenticated;
grant select, insert, update on public.friend_requests to authenticated;
grant select, insert, update on public.world_invites to authenticated;

alter publication supabase_realtime add table public.friend_requests, public.world_invites;

-- Restrict each private world channel to the two players on its invitation.
create policy "Friend invite participants can read their world channel"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast','presence')
  and exists (
    select 1 from public.world_invites i
    where (select realtime.topic()) = 'bear-friend-world:' || i.room_id::text
      and (select auth.uid()) in (i.host_id, i.guest_id)
      and i.status in ('pending','accepted')
      and i.expires_at > now()
  )
);
create policy "Friend invite participants can publish to their world channel"
on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension in ('broadcast','presence')
  and exists (
    select 1 from public.world_invites i
    where (select realtime.topic()) = 'bear-friend-world:' || i.room_id::text
      and (select auth.uid()) in (i.host_id, i.guest_id)
      and i.status in ('pending','accepted')
  )
);

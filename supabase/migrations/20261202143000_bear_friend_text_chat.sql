-- Sky-inspired friend-only chat for Bear-Friend.
create table if not exists public.bear_chat_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  room_id uuid not null,
  message text not null check (char_length(message) between 1 and 60),
  created_at timestamptz not null default now(),
  constraint bear_chat_no_self check (sender_id <> recipient_id)
);
create index if not exists bear_chat_pair_created_idx
  on public.bear_chat_messages (sender_id, recipient_id, created_at desc);
create index if not exists bear_chat_room_created_idx
  on public.bear_chat_messages (room_id, created_at desc);

create table if not exists public.bear_chat_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint bear_chat_block_no_self check (blocker_id <> blocked_id)
);

create table if not exists public.bear_chat_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid references public.bear_chat_messages(id) on delete set null,
  reason text not null default 'inappropriate chat',
  created_at timestamptz not null default now(),
  constraint bear_chat_report_no_self check (reporter_id <> reported_id)
);

create table if not exists public.bear_chat_rate_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_sent_at timestamptz not null default now()
);

alter table public.bear_chat_messages enable row level security;
alter table public.bear_chat_blocks enable row level security;
alter table public.bear_chat_reports enable row level security;
alter table public.bear_chat_rate_limits enable row level security;

drop policy if exists "Friends can read their chat history" on public.bear_chat_messages;
create policy "Friends can read their chat history" on public.bear_chat_messages
  for select to authenticated using (
    (select auth.uid()) in (sender_id, recipient_id)
    and exists (
      select 1 from public.friend_requests f
      where f.status = 'accepted'
        and ((f.sender_id = public.bear_chat_messages.sender_id and f.receiver_id = public.bear_chat_messages.recipient_id)
          or (f.sender_id = public.bear_chat_messages.recipient_id and f.receiver_id = public.bear_chat_messages.sender_id))
    )
    and not exists (
      select 1 from public.bear_chat_blocks b
      where (b.blocker_id = (select auth.uid()) and b.blocked_id = case when public.bear_chat_messages.sender_id = (select auth.uid()) then public.bear_chat_messages.recipient_id else public.bear_chat_messages.sender_id end)
         or (b.blocked_id = (select auth.uid()) and b.blocker_id = case when public.bear_chat_messages.sender_id = (select auth.uid()) then public.bear_chat_messages.recipient_id else public.bear_chat_messages.sender_id end)
    )
  );

drop policy if exists "Players can view their own chat blocks" on public.bear_chat_blocks;
create policy "Players can view their own chat blocks" on public.bear_chat_blocks
  for select to authenticated using ((select auth.uid()) = blocker_id);
drop policy if exists "Players can block other players" on public.bear_chat_blocks;
create policy "Players can block other players" on public.bear_chat_blocks
  for insert to authenticated with check ((select auth.uid()) = blocker_id);
drop policy if exists "Players can unblock players" on public.bear_chat_blocks;
create policy "Players can unblock players" on public.bear_chat_blocks
  for delete to authenticated using ((select auth.uid()) = blocker_id);

revoke all on public.bear_chat_messages from anon, authenticated;
-- Chat history is served only through the authenticated Edge Function.
-- Do not grant direct Data API access to message contents.
revoke all on public.bear_chat_blocks from anon, authenticated;
grant select, insert, delete on public.bear_chat_blocks to authenticated;
revoke all on public.bear_chat_reports from anon, authenticated;
revoke all on public.bear_chat_rate_limits from anon, authenticated;

create or replace function public.consume_bear_chat_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare changed uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  insert into public.bear_chat_rate_limits(user_id, last_sent_at)
  values (auth.uid(), now())
  on conflict (user_id) do update
    set last_sent_at = excluded.last_sent_at
    where public.bear_chat_rate_limits.last_sent_at <= now() - interval '1 second'
  returning user_id into changed;
  return changed is not null;
end;
$$;
revoke all on function public.consume_bear_chat_rate_limit() from public, anon;
grant execute on function public.consume_bear_chat_rate_limit() to authenticated;

-- Accepted shared-world invitations remain valid after their five-minute
-- response window; only pending invitations expire.
drop policy if exists "Friend invite participants can read their world channel" on realtime.messages;
create policy "Friend invite participants can read their world channel"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast','presence')
  and exists (
    select 1 from public.world_invites i
    where (select realtime.topic()) = 'bear-friend-world:' || i.room_id::text
      and (select auth.uid()) in (i.host_id, i.guest_id)
      and (
        i.status = 'accepted'
        or (i.status = 'pending' and i.expires_at > now())
      )
  )
);
drop policy if exists "Friend invite participants can publish to their world channel" on realtime.messages;
create policy "Friend invite participants can publish to their world channel"
on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension in ('broadcast','presence')
  and exists (
    select 1 from public.world_invites i
    where (select realtime.topic()) = 'bear-friend-world:' || i.room_id::text
      and (select auth.uid()) in (i.host_id, i.guest_id)
      and (
        i.status = 'accepted'
        or (i.status = 'pending' and i.expires_at > now())
      )
  )
);

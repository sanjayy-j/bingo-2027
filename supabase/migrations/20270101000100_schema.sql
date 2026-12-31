-- Tables for sign-in, groups, cards and locked-card edits.
-- Browsers never write to these tables directly. See the functions migration.

create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 50),
  owner_id uuid not null references public.profiles (id),
  invite_code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  lock_deadline timestamptz not null default '2027-01-07 23:59:59+05:30',
  ends_at timestamptz not null default '2027-12-31 23:59:59+05:30',
  created_at timestamptz not null default now(),
  check (lock_deadline <= ends_at)
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  user_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'locked')),
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (group_id, user_id),
  foreign key (group_id, user_id)
    references public.group_members (group_id, user_id) on delete cascade,
  check ((status = 'locked') = (locked_at is not null))
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 120),
  difficulty smallint not null check (difficulty between 1 and 5),
  position smallint not null check (position between 0 and 24),
  target integer check (target between 1 and 1000000),
  progress integer not null default 0 check (progress >= 0),
  is_private boolean not null default false,
  unique (card_id, position)
);

create table public.edit_requests (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  old_text text not null,
  new_text text not null check (char_length(new_text) between 1 and 120),
  old_target integer,
  new_target integer check (new_target between 1 and 1000000),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index one_pending_edit_per_goal
  on public.edit_requests (goal_id) where status = 'pending';

create table public.edit_votes (
  request_id uuid not null references public.edit_requests (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  approve boolean not null,
  created_at timestamptz not null default now(),
  primary key (request_id, voter_id)
);
create index edit_votes_voter_idx on public.edit_votes (voter_id);

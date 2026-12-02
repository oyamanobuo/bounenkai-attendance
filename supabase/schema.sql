create extension if not exists pgcrypto;

create table if not exists public.attendees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  status text not null default 'unanswered'
    check (status in ('attending','absent','pending','unanswered')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists attendees_created_at_idx on public.attendees(created_at);

-- Browserからの直接アクセスは禁止。Edge FunctionだけがService Roleで操作する。
alter table public.attendees enable row level security;
revoke all on public.attendees from anon, authenticated;

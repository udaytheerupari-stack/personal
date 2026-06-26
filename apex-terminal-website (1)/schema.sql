-- =========================================================================
-- APEX TERMINAL — Supabase Database Schema (simple key-value version)
-- Run this in: Supabase Dashboard -> SQL Editor -> New Query -> paste & Run
-- =========================================================================
-- This mirrors the exact key-value shape the app already uses internally
-- (trades, accounts, strategies, etc. each as one JSON blob per key), so the
-- app's existing logic barely has to change — only the storage functions do.
-- =========================================================================

create table user_data (
  user_id uuid references auth.users not null default auth.uid(),
  key text not null,
  value jsonb not null,
  updated_at timestamptz default now(),
  primary key (user_id, key)
);

-- Row Level Security: each user can only ever read/write their own rows
alter table user_data enable row level security;

create policy "Users manage their own data"
on user_data for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- =========================================================================
-- STORAGE BUCKET for trade screenshots
-- =========================================================================
-- Run after the table above. In the Dashboard you can also create this bucket
-- manually under Storage -> New Bucket -> name "trade-screenshots" -> Private.

insert into storage.buckets (id, name, public)
values ('trade-screenshots', 'trade-screenshots', false)
on conflict (id) do nothing;

create policy "Users can upload their own screenshots"
on storage.objects for insert
with check (bucket_id = 'trade-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can view their own screenshots"
on storage.objects for select
using (bucket_id = 'trade-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users can delete their own screenshots"
on storage.objects for delete
using (bucket_id = 'trade-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- Run once in Supabase Dashboard -> SQL Editor before deploying this change.

alter table public.quick_buttons
  add column if not exists title text;

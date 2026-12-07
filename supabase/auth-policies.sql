-- Run this once in Supabase Dashboard -> SQL Editor.
-- It makes the database enforce the same account isolation as the app.

alter table public.transactions enable row level security;
alter table public.quick_buttons enable row level security;
alter table public.user_settings enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'transactions'
      and policyname = 'Users manage their own transactions'
  ) then
    create policy "Users manage their own transactions"
      on public.transactions
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'quick_buttons'
      and policyname = 'Users manage their own quick buttons'
  ) then
    create policy "Users manage their own quick buttons"
      on public.quick_buttons
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'user_settings'
      and policyname = 'Users manage their own settings'
  ) then
    create policy "Users manage their own settings"
      on public.user_settings
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end
$$;

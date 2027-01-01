-- Let each signed-in user save a light or dark theme preference.
alter table public.profiles
  add column theme text not null default 'light'
  constraint profiles_theme_check check (theme in ('light', 'dark'));

-- Authenticated clients may update this preference, but no other profile field.
grant update (theme) on table public.profiles to authenticated;

create policy "users update own theme" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

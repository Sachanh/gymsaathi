-- GymSaathi core schema (applied to the Supabase project via the MCP). Re-runnable on a fresh project.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  username text unique check (username ~ '^[a-z0-9_]{3,24}$'),
  avatar_url text,
  city text,
  area text,
  gym text,
  goal text check (goal in ('weight_loss','muscle_gain','strength','fitness')),
  level text check (level in ('beginner','intermediate','experienced')),
  timings jsonb,
  budget jsonb,
  coach_rate integer check (coach_rate >= 0),
  years numeric,
  language text not null default 'hi' check (language in ('hi','en')),
  bio text check (char_length(bio) <= 280),
  is_coach boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('photo','routine','workout')),
  caption text check (char_length(caption) <= 600),
  image_url text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index posts_created_at_idx on public.posts (created_at desc);
create index posts_user_created_idx on public.posts (user_id, created_at desc);

create table public.likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index likes_user_idx on public.likes (user_id);

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id);

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('workout','meal','water')),
  day date not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index workout_logs_user_day_idx on public.workout_logs (user_id, day desc);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_id text not null,
  status text not null default 'requested',
  created_at timestamptz not null default now(),
  unique (user_id, target_id)
);

create table public.user_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.follows enable row level security;
alter table public.workout_logs enable row level security;
alter table public.connections enable row level security;
alter table public.user_state enable row level security;

-- Public read: profiles, posts, likes, follows. Owner-only writes.
create policy profiles_read on public.profiles for select to anon, authenticated using (true);
create policy profiles_insert_own on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy posts_read on public.posts for select to anon, authenticated using (true);
create policy posts_insert_own on public.posts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy posts_update_own on public.posts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy posts_delete_own on public.posts for delete to authenticated using ((select auth.uid()) = user_id);

create policy likes_read on public.likes for select to anon, authenticated using (true);
create policy likes_insert_own on public.likes for insert to authenticated with check ((select auth.uid()) = user_id);
create policy likes_delete_own on public.likes for delete to authenticated using ((select auth.uid()) = user_id);

create policy follows_read on public.follows for select to anon, authenticated using (true);
create policy follows_insert_own on public.follows for insert to authenticated with check ((select auth.uid()) = follower_id);
create policy follows_delete_own on public.follows for delete to authenticated using ((select auth.uid()) = follower_id);

-- Private per-user data.
create policy logs_select_own on public.workout_logs for select to authenticated using ((select auth.uid()) = user_id);
create policy logs_insert_own on public.workout_logs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy logs_delete_own on public.workout_logs for delete to authenticated using ((select auth.uid()) = user_id);

create policy conn_select_own on public.connections for select to authenticated using ((select auth.uid()) = user_id);
create policy conn_insert_own on public.connections for insert to authenticated with check ((select auth.uid()) = user_id);

create policy state_select_own on public.user_state for select to authenticated using ((select auth.uid()) = user_id);
create policy state_insert_own on public.user_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy state_update_own on public.user_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Data API grants (RLS still decides which rows).
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.posts, public.likes, public.follows to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.posts to authenticated;
grant insert, delete on public.likes, public.follows to authenticated;
grant select, insert, delete on public.workout_logs to authenticated;
grant select, insert on public.connections to authenticated;
grant select, insert, update on public.user_state to authenticated;

-- Storage: public-read bucket `media`; authenticated users upload only under their own <uid>/ prefix.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy media_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy media_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

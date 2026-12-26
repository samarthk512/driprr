-- 3D models of garments, made by a paid service. One row per attempt, kept for good: the rows are what the spending limit
-- counts, so deleting a garment or an account does not free up budget.

create table public.garment_models (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users (id) on delete set null,
  item_id    uuid references public.wardrobe_items (id) on delete set null,
  status     text not null default 'making' check (status in ('making', 'ready', 'failed')),
  -- The paid service's own id. It ends up in a URL, hence the narrow format.
  request_id text check (request_id ~ '^[A-Za-z0-9-]{8,80}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index garment_models_item_idx on public.garment_models (item_id, created_at desc);
create index garment_models_user_idx on public.garment_models (user_id);
-- Never pay twice for the same garment at the same time.
create unique index garment_models_one_at_a_time on public.garment_models (item_id) where status = 'making';

create trigger set_updated_at before update on public.garment_models
  for each row execute function private.set_updated_at();

revoke all on public.garment_models from public, anon, authenticated;
grant all on public.garment_models to service_role;
-- Read only: every change goes through the functions below.
grant select on public.garment_models to authenticated;

alter table public.garment_models enable row level security;
create policy "Users read their own models" on public.garment_models
  for select to authenticated using (user_id = (select auth.uid()));


-- Claims one of `p_limit` attempts, shared by everybody. No row means: not the caller's footwear, already made or being
-- made, or nothing left.
create function public.start_garment_model(p_item uuid, p_limit int) returns setof public.garment_models
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_limit is null then
    return;
  end if;
  -- One at a time, so that parallel calls cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtext('garment_models'));
  if not exists (
      select 1 from public.wardrobe_items
      where id = p_item and user_id = auth.uid() and category = 'footwear')
    or exists (select 1 from public.garment_models where item_id = p_item and status in ('making', 'ready'))
    or (select count(*) from public.garment_models) >= p_limit then
    return;
  end if;
  return query insert into public.garment_models (user_id, item_id) values (auth.uid(), p_item) returning *;
end;
$$;

-- Moves the caller's running attempt on. A finished one never changes again.
create function public.record_garment_model(p_id uuid, p_status text, p_request_id text default null)
returns setof public.garment_models
language sql
security definer
set search_path = ''
as $$
  update public.garment_models
  set status = p_status, request_id = coalesce(request_id, p_request_id)
  where id = p_id and user_id = auth.uid() and status = 'making'
  returning *;
$$;

-- Gives an attempt back. Only possible while the paid service has not accepted it.
create function public.cancel_garment_model(p_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.garment_models
  where id = p_id and user_id = auth.uid() and status = 'making' and request_id is null;
$$;

revoke all on function public.start_garment_model(uuid, int), public.record_garment_model(uuid, text, text),
  public.cancel_garment_model(uuid) from public, anon, authenticated, service_role;
grant execute on function public.start_garment_model(uuid, int), public.record_garment_model(uuid, text, text),
  public.cancel_garment_model(uuid) to authenticated;


-- Files: {user_id}/{item_id}/model.glb
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('models', 'models', false, 25 * 1024 * 1024, array['model/gltf-binary'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users read their own models" on storage.objects
  for select to authenticated
  using (bucket_id = 'models' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users add their own models" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'models' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users replace their own models" on storage.objects
  for update to authenticated
  using (bucket_id = 'models' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'models' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own models" on storage.objects
  for delete to authenticated
  using (bucket_id = 'models' and (storage.foldername(name))[1] = (select auth.uid())::text);

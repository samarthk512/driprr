-- Wardrobe foundation: tables, access rules, invite-only sign-up, AI quota and photo storage.
-- Vocabulary in the check constraints mirrors src/lib/domain/taxonomy.ts and garment.ts.
-- tests/db/constraints.test.ts fails if the two drift apart.

-- Helpers live outside `public` so the API cannot call them.
create schema if not exists private;
revoke all on schema private from public;


-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- A check constraint cannot contain a subquery, so per-element length rules need a function.
create function private.elements_have_length(items text[], min_chars int, max_chars int) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(item is not null and char_length(item) between min_chars and max_chars), true)
  from unnest(items) as item;
$$;

revoke all on all functions in schema private from public;
-- Check constraints run as the user who writes the row.
grant execute on function private.elements_have_length(text[], int, int) to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (char_length(display_name) <= 80),
  ai_consent_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.wardrobe_items (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  client_upload_id      uuid not null,

  -- Attributes. Null means "not known".
  name                  text check (char_length(name) between 1 and 80),
  category              text check (category in ('top', 'bottom', 'outerwear', 'footwear', 'accessory')),
  subcategory           text,
  main_colour           text check (main_colour in (
                          'black', 'white', 'grey', 'navy', 'blue', 'light blue', 'beige', 'cream', 'brown', 'tan',
                          'olive', 'green', 'red', 'burgundy', 'pink', 'purple', 'orange', 'yellow', 'multicolour')),
  secondary_colours     text[] not null default '{}'
                          check (cardinality(secondary_colours) <= 5 and secondary_colours <@ array[
                          'black', 'white', 'grey', 'navy', 'blue', 'light blue', 'beige', 'cream', 'brown', 'tan',
                          'olive', 'green', 'red', 'burgundy', 'pink', 'purple', 'orange', 'yellow', 'multicolour']),
  pattern               text check (pattern in (
                          'plain', 'striped', 'checked', 'graphic', 'printed', 'textured', 'camouflage', 'other')),
  material              text check (char_length(material) between 1 and 40),
  fit                   text check (fit in ('slim', 'regular', 'relaxed', 'oversized')),
  -- Free text in the shared schema, so only count and length are limited.
  style_tags            text[] not null default '{}'
                          check (cardinality(style_tags) <= 10 and private.elements_have_length(style_tags, 1, 30)),
  seasons               text[] not null default '{}'
                          check (cardinality(seasons) <= 4
                            and seasons <@ array['spring', 'summer', 'autumn', 'winter']),
  warmth                text check (warmth in ('light', 'medium', 'heavy')),
  formality             text check (formality in ('casual', 'smart casual', 'formal')),

  availability          text not null default 'available'
                          check (availability in ('available', 'laundry', 'archived')),
  notes                 text check (char_length(notes) <= 1000),

  processing_status     text not null default 'uploaded'
                          check (processing_status in ('uploaded', 'processing', 'needs_review', 'ready', 'failed')),
  processing_error      text,
  processing_started_at timestamptz,
  original_path         text not null,
  cutout_path           text,
  ai_result             jsonb check (jsonb_typeof(ai_result) = 'object'),
  user_confirmed_fields text[] not null default '{}'
                          check (user_confirmed_fields <@ array[
                          'name', 'category', 'subcategory', 'main_colour', 'secondary_colours', 'pattern',
                          'material', 'fit', 'style_tags', 'seasons', 'warmth', 'formality']),

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  -- Makes upload retries safe.
  constraint wardrobe_items_client_upload_key unique (user_id, client_upload_id),

  -- Same rule as isValidSubcategory(): a subcategory needs a category it belongs to.
  constraint wardrobe_items_subcategory_check check (
    subcategory is null or case category
      when 'top' then subcategory in (
        't-shirt', 'polo', 'shirt', 'hoodie', 'sweatshirt', 'jumper', 'cardigan', 'vest', 'other')
      when 'bottom' then subcategory in ('jeans', 'chinos', 'trousers', 'joggers', 'shorts', 'other')
      when 'outerwear' then subcategory in (
        'jacket', 'bomber', 'denim jacket', 'leather jacket', 'blazer', 'coat', 'puffer', 'gilet', 'raincoat', 'other')
      when 'footwear' then subcategory in ('trainers', 'boots', 'loafers', 'formal shoes', 'sandals', 'other')
      when 'accessory' then subcategory in (
        'belt', 'hat', 'scarf', 'gloves', 'bag', 'watch', 'tie', 'sunglasses', 'socks', 'other')
      else false
    end),

  -- A row can only ever point at files in its own folder.
  constraint wardrobe_items_original_path_check
    check (starts_with(original_path, user_id::text || '/' || id::text || '/')),
  constraint wardrobe_items_cutout_path_check
    check (starts_with(cutout_path, user_id::text || '/' || id::text || '/'))
);

-- A user's wardrobe, newest first. The id breaks ties between photos added together.
create index wardrobe_items_user_newest_idx on public.wardrobe_items (user_id, created_at desc, id desc);

-- Who may sign up. Managed from the SQL editor or with the secret key.
create table public.invited_emails (
  email text primary key check (email = lower(btrim(email)) and email <> '')
);

-- AI calls per user per UTC day.
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  count   int  not null default 0 check (count >= 0),
  primary key (user_id, day)
);

create trigger set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.wardrobe_items
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- Sign-up: invited emails only, then a profile
-- ---------------------------------------------------------------------------

-- Fails closed: no email, or no match, means no account.
-- Supabase Auth logs this message but tells the client only "Database error saving new user".
create function private.require_invitation() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or not exists (
    select 1 from public.invited_emails where email = lower(btrim(new.email))
  ) then
    raise exception 'This email address has not been invited.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create function private.create_profile() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Google sends full_name and name. This text is user-controlled, so it is only ever a label.
  insert into public.profiles (id, display_name)
  values (new.id, nullif(btrim(left(coalesce(
    new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 80)), ''));
  return new;
end;
$$;

revoke all on all functions in schema private from public;

create trigger require_invitation before insert on auth.users
  for each row execute function private.require_invitation();
create trigger create_profile after insert on auth.users
  for each row execute function private.create_profile();


-- ---------------------------------------------------------------------------
-- Grants: start from nothing, then add what the app needs
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.wardrobe_items, public.invited_emails, public.ai_usage
  from public, anon, authenticated;
grant all on public.profiles, public.wardrobe_items, public.invited_emails, public.ai_usage to service_role;

grant select on public.profiles to authenticated;
grant update (display_name, ai_consent_at) on public.profiles to authenticated;

grant select, insert, delete on public.wardrobe_items to authenticated;
-- Not updatable: id, user_id, client_upload_id, created_at, and updated_at (set by the trigger).
grant update (
  name, category, subcategory, main_colour, secondary_colours, pattern, material, fit, style_tags, seasons,
  warmth, formality, availability, notes, processing_status, processing_error, processing_started_at,
  original_path, cutout_path, ai_result, user_confirmed_fields
) on public.wardrobe_items to authenticated;

-- Read only: counts change through consume_ai_quota().
grant select on public.ai_usage to authenticated;


-- ---------------------------------------------------------------------------
-- Row level security. `(select auth.uid())` is evaluated once per query, not once per row.
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.wardrobe_items enable row level security;
alter table public.ai_usage       enable row level security;
-- No policies on purpose: no client role may touch the invitation list.
alter table public.invited_emails enable row level security;

create policy "Users read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Users update their own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Users read their own items" on public.wardrobe_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own items" on public.wardrobe_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users update their own items" on public.wardrobe_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users delete their own items" on public.wardrobe_items
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users read their own AI usage" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));


-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Uses one unit of today's quota. False means the limit is reached and nothing was used.
create function public.consume_ai_quota(p_limit int) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_limit int  := least(p_limit, 200);
begin
  if v_user is null then
    raise exception 'Not signed in.' using errcode = 'insufficient_privilege';
  end if;
  -- `least` ignores nulls, so a missing limit must be refused explicitly.
  if p_limit is null or v_limit < 1 then
    return false;
  end if;

  -- One statement, so parallel calls queue on the row and each sees the latest count.
  insert into public.ai_usage as usage (user_id, day, count)
  values (v_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = usage.count + 1 where usage.count < v_limit;
  return found;
end;
$$;

-- Takes the tagging lock on one of the caller's rows. Returns no row if someone else holds it.
create function public.claim_garment_for_tagging(p_id uuid) returns setof public.wardrobe_items
language sql
security invoker
set search_path = ''
as $$
  -- Postgres re-checks the where clause after waiting for a row lock, so one parallel caller wins.
  update public.wardrobe_items
  set processing_status = 'processing', processing_started_at = now(), processing_error = null
  where id = p_id
    and user_id = (select auth.uid())
    and (processing_status <> 'processing'
      or processing_started_at is null
      or processing_started_at <= now() - interval '2 minutes')
  returning *;
$$;

revoke all on function public.consume_ai_quota(int), public.claim_garment_for_tagging(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.consume_ai_quota(int), public.claim_garment_for_tagging(uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- Photo storage: {user_id}/{item_id}/original.jpg and {user_id}/{item_id}/cutout.webp
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 5 * 1024 * 1024, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users read their own photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users add their own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users replace their own photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users delete their own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);

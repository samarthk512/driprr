-- Outfit suggestions: where the user is, outfits, wears, feedback and the plan for each day.
-- The check constraints mirror src/lib/domain/outfit.ts. tests/db/outfit-constraints.test.ts fails if they drift apart.


-- ---------------------------------------------------------------------------
-- Helpers for the jsonb columns. A check constraint cannot contain a subquery, so these are functions.
-- They run as the user who writes the row, who has no access to this schema, so they cannot call each other.
-- ---------------------------------------------------------------------------

-- Mirrors placeSchema. Coordinates must already be rounded to one decimal, about 10 km.
create function private.is_place(value jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  -- `case` keeps the casts from running on something that is not a number.
  select coalesce(case
    when jsonb_typeof(value) <> 'object' then false
    when jsonb_typeof(value -> 'latitude') is distinct from 'number' then false
    when jsonb_typeof(value -> 'longitude') is distinct from 'number' then false
    else value - array['name', 'region', 'country', 'latitude', 'longitude', 'timezone'] = '{}'
      and jsonb_typeof(value -> 'name') = 'string' and char_length(value ->> 'name') between 1 and 100
      and jsonb_typeof(value -> 'region') in ('string', 'null') and coalesce(char_length(value ->> 'region'), 0) <= 100
      and jsonb_typeof(value -> 'country') = 'string' and char_length(value ->> 'country') <= 100
      and jsonb_typeof(value -> 'timezone') = 'string' and char_length(value ->> 'timezone') <= 60
      and (value ->> 'latitude')::numeric between -90 and 90
      and (value ->> 'longitude')::numeric between -180 and 180
      and (value ->> 'latitude')::numeric = round((value ->> 'latitude')::numeric, 1)
      and (value ->> 'longitude')::numeric = round((value ->> 'longitude')::numeric, 1)
  end, false);
$$;

-- Mirrors WeatherSummary.
create function private.is_weather(value jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case
    when jsonb_typeof(value) <> 'object' then false
    when exists (
      select from unnest(array['temp_min', 'temp_max', 'feels_min', 'feels_max', 'rain_chance', 'rain_mm', 'wind_max']) as key
      where jsonb_typeof(value -> key) is distinct from 'number') then false
    else jsonb_typeof(value -> 'place') = 'string'
      and jsonb_typeof(value -> 'snow') = 'boolean'
      and jsonb_typeof(value -> 'fetched_at') = 'string'
      and jsonb_typeof(value -> 'hours' -> 'from') = 'number'
      and jsonb_typeof(value -> 'hours' -> 'to') = 'number'
      and (value ->> 'rain_chance')::numeric between 0 and 100
      and (value ->> 'rain_mm')::numeric >= 0
      and (value ->> 'wind_max')::numeric >= 0
      and (value ->> 'temp_min')::numeric <= (value ->> 'temp_max')::numeric
      and (value ->> 'feels_min')::numeric <= (value ->> 'feels_max')::numeric
  end, false);
$$;

-- Mirrors SuggestedOutfit.parts: every part, each 0..1, and nothing else.
create function private.is_score_parts(value jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case
    when jsonb_typeof(value) <> 'object' then false
    when exists (
      select from unnest(array['weather', 'occasion', 'colour', 'style', 'rotation', 'preference']) as key
      where jsonb_typeof(value -> key) is distinct from 'number') then false
    else value - array['weather', 'occasion', 'colour', 'style', 'rotation', 'preference'] = '{}'
      and (select bool_and(part::numeric between 0 and 1) from jsonb_each_text(value) as entry (key, part))
  end, false);
$$;

-- Mirrors Reason[] and Compromise[]: a list of { <label>: one of the allowed values, text: a sentence }.
create function private.is_labelled_texts(value jsonb, label text, allowed text[]) returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) <> 'array' then false else (
    select coalesce(bool_and(coalesce(
      jsonb_typeof(entry) = 'object'
      and entry ->> label = any (allowed)
      and jsonb_typeof(entry -> 'text') = 'string'
      and char_length(entry ->> 'text') between 1 and 400, false)), true)
    from jsonb_array_elements(value) as entry
  ) end;
$$;


-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

alter table public.profiles add column place jsonb check (place is null or private.is_place(place));

-- Lets other tables point at (id, user_id), so a link to someone else's garment cannot exist.
alter table public.wardrobe_items add constraint wardrobe_items_id_user_key unique (id, user_id);

create table public.outfits (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  -- outfitKey(): the garment ids, sorted and joined with "+". Stays complete when a garment is deleted.
  item_key       text not null check (item_key ~ '^[0-9a-f-]{36}([+][0-9a-f-]{36}){0,5}$'),
  source         text not null check (source in ('generated', 'swapped')),
  occasion       text not null check (occasion in (
                   'casual', 'university', 'office', 'meeting', 'date', 'party', 'gym', 'travel', 'formal event')),
  score          numeric not null,
  parts          jsonb not null check (private.is_score_parts(parts)),
  reasons        jsonb not null default '[]' check (private.is_labelled_texts(reasons, 'part', array[
                   'weather', 'occasion', 'colour', 'style', 'rotation', 'preference'])),
  compromises    jsonb not null default '[]' check (private.is_labelled_texts(compromises, 'rule', array[
                   'occasion', 'warmth', 'rain', 'heat'])),
  explanation    text not null check (char_length(explanation) between 1 and 2000),
  explanation_ai boolean not null default false,
  name           text check (char_length(name) between 1 and 80),
  saved_at       timestamptz,
  created_at     timestamptz not null default now(),

  -- Suggesting the same clothes again reuses the row, so its wears, feedback and name stay with it.
  constraint outfits_user_items_occasion_key unique (user_id, item_key, occasion),
  constraint outfits_id_user_key unique (id, user_id)
);
create index outfits_user_saved_idx on public.outfits (user_id, saved_at desc) where saved_at is not null;

create table public.outfit_items (
  outfit_id uuid not null,
  item_id   uuid not null,
  user_id   uuid not null,
  slot      text not null check (slot in ('base', 'mid', 'outerwear', 'bottom', 'footwear', 'accessory')),

  -- Deferrable means it is checked per statement, not per row, so two garments can trade slots.
  constraint outfit_items_pkey primary key (outfit_id, slot) deferrable initially immediate,
  constraint outfit_items_outfit_item_key unique (outfit_id, item_id),
  -- One user_id for both parents: an outfit and its garments always have the same owner.
  constraint outfit_items_outfit_fkey foreign key (outfit_id, user_id)
    references public.outfits (id, user_id) on delete cascade,
  constraint outfit_items_item_fkey foreign key (item_id, user_id)
    references public.wardrobe_items (id, user_id) on delete cascade
);
create index outfit_items_item_idx on public.outfit_items (item_id, user_id);

-- Only written when the user says they wore it.
create table public.outfit_wears (
  outfit_id  uuid not null,
  user_id    uuid not null,
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (outfit_id, day),
  constraint outfit_wears_outfit_fkey foreign key (outfit_id, user_id)
    references public.outfits (id, user_id) on delete cascade
);
create index outfit_wears_user_day_idx on public.outfit_wears (user_id, day desc);

create table public.outfit_feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  outfit_id  uuid not null,
  type       text not null check (type in (
               'like', 'dislike', 'too_formal', 'too_casual', 'too_warm', 'too_cold', 'dislike_colours',
               'not_this_item')),
  item_id    uuid,
  day        date not null,
  created_at timestamptz not null default now(),

  constraint outfit_feedback_item_check check ((type = 'not_this_item') = (item_id is not null)),
  -- Pressing the same button twice counts once.
  constraint outfit_feedback_once_key unique nulls not distinct (outfit_id, type, item_id, day),
  constraint outfit_feedback_outfit_fkey foreign key (outfit_id, user_id)
    references public.outfits (id, user_id) on delete cascade,
  -- The garment must be part of that outfit, and therefore also belongs to the same user.
  constraint outfit_feedback_item_fkey foreign key (outfit_id, item_id)
    references public.outfit_items (outfit_id, item_id) on delete cascade
);
create index outfit_feedback_user_day_idx on public.outfit_feedback (user_id, day desc);

create table public.daily_plans (
  user_id    uuid not null references auth.users (id) on delete cascade,
  day        date not null,
  occasion   text not null check (occasion in (
               'casual', 'university', 'office', 'meeting', 'date', 'party', 'gym', 'travel', 'formal event')),
  -- Null when there was no forecast.
  weather    jsonb check (weather is null or private.is_weather(weather)),
  -- In display order. The trigger below stands in for the foreign key an array cannot have.
  outfit_ids uuid[] not null default '{}' check (cardinality(outfit_ids) <= 3),
  -- Item keys shown today, oldest first, so that "another" does not repeat them.
  shown_keys text[] not null default '{}'
               check (cardinality(shown_keys) <= 300 and private.elements_have_length(shown_keys, 36, 221)),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create function private.require_own_outfits() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.outfits where id = any (new.outfit_ids) and user_id = new.user_id)
    <> cardinality(new.outfit_ids) then
    raise exception 'A plan can only hold different outfits of the same user.' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger require_own_outfits before insert or update on public.daily_plans
  for each row execute function private.require_own_outfits();
create trigger set_updated_at before update on public.daily_plans
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- Grants: start from nothing, then add what the app needs
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public;
-- Check constraints run as the user who writes the row.
grant execute on function
  private.is_place(jsonb), private.is_weather(jsonb),
  private.is_score_parts(jsonb), private.is_labelled_texts(jsonb, text, text[])
  to authenticated, service_role;

revoke all on public.outfits, public.outfit_items, public.outfit_wears, public.outfit_feedback, public.daily_plans
  from public, anon, authenticated;
grant all on public.outfits, public.outfit_items, public.outfit_wears, public.outfit_feedback, public.daily_plans
  to service_role;

grant update (place) on public.profiles to authenticated;

-- Outfits are never deleted by the app: what was shown, saved or worn is history.
grant select on public.outfits to authenticated;
grant insert (user_id, item_key, source, occasion, score, parts, reasons, compromises, explanation)
  on public.outfits to authenticated;
grant update (score, parts, reasons, compromises, explanation, explanation_ai, name, saved_at)
  on public.outfits to authenticated;

grant select, insert on public.outfit_items to authenticated;
grant update (slot) on public.outfit_items to authenticated;

grant select, delete on public.outfit_wears to authenticated;
grant insert (outfit_id, user_id, day) on public.outfit_wears to authenticated;

grant select, delete on public.outfit_feedback to authenticated;
grant insert (user_id, outfit_id, type, item_id, day) on public.outfit_feedback to authenticated;

grant select on public.daily_plans to authenticated;
grant insert (user_id, day, occasion, weather, outfit_ids, shown_keys) on public.daily_plans to authenticated;
grant update (occasion, weather, outfit_ids, shown_keys) on public.daily_plans to authenticated;


-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.outfits         enable row level security;
alter table public.outfit_items    enable row level security;
alter table public.outfit_wears    enable row level security;
alter table public.outfit_feedback enable row level security;
alter table public.daily_plans     enable row level security;

create policy "Users read their own outfits" on public.outfits
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own outfits" on public.outfits
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users update their own outfits" on public.outfits
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Users read their own outfit items" on public.outfit_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own outfit items" on public.outfit_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users update their own outfit items" on public.outfit_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Users read their own wears" on public.outfit_wears
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own wears" on public.outfit_wears
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users delete their own wears" on public.outfit_wears
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users read their own feedback" on public.outfit_feedback
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own feedback" on public.outfit_feedback
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users delete their own feedback" on public.outfit_feedback
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Users read their own plans" on public.daily_plans
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users add their own plans" on public.daily_plans
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users update their own plans" on public.daily_plans
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));


-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------

-- Writes the caller's plan for a day together with its outfits and their garments, all or nothing.
--
-- p_outfits, in display order: {"id"} keeps an outfit as it is, or {"items": {slot: garment id}, "source", "score",
-- "parts", "reasons", "compromises", "explanation"} stores one, reusing the row if these clothes are known already.
-- p_expected is the updated_at of the plan the caller worked from, null if there was none. If the plan has changed
-- since, nothing is written and no row is returned: the caller reads again. So of two tabs, one wins.
-- p_restart forgets what was shown earlier today.
create function public.save_daily_plan(
  p_day date, p_occasion text, p_weather jsonb, p_outfits jsonb, p_expected timestamptz, p_restart boolean default false
) returns setof public.daily_plans
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user         uuid := auth.uid();
  v_weather      jsonb := nullif(p_weather, 'null'::jsonb);
  v_plan         public.daily_plans;
  v_same_weather boolean;
  v_outfit       jsonb;
  v_id           uuid;
  v_key          text;
  v_ids          uuid[] := '{}';
  v_shown        text[];
begin
  if v_user is null then
    raise exception 'Not signed in.' using errcode = 'insufficient_privilege';
  end if;
  if p_outfits is null or jsonb_typeof(p_outfits) <> 'array' then
    raise exception 'p_outfits must be a list.' using errcode = 'invalid_parameter_value';
  end if;

  -- Either statement waits for a parallel call for the same day, then sees what it left behind.
  if p_expected is null then
    insert into public.daily_plans (user_id, day, occasion, weather)
    values (v_user, p_day, p_occasion, v_weather)
    on conflict (user_id, day) do nothing
    returning * into v_plan;
  else
    select * into v_plan from public.daily_plans
    where user_id = v_user and day = p_day and updated_at = p_expected
    for update;
  end if;
  if not found then
    return;
  end if;

  v_same_weather := (v_plan.weather - 'fetched_at') is not distinct from (v_weather - 'fetched_at');
  v_shown := case when p_restart then '{}' else v_plan.shown_keys end;

  for v_outfit in
    select entry.value from jsonb_array_elements(p_outfits) with ordinality as entry (value, position) order by position
  loop
    if v_outfit ? 'id' then
      select id, item_key into v_id, v_key from public.outfits
      where id = (v_outfit ->> 'id')::uuid and user_id = v_user;
      if not found then
        raise exception 'No such outfit.' using errcode = 'foreign_key_violation';
      end if;
    else
      -- Same as outfitKey(). Built here so that it always matches the garments.
      select string_agg(item.value::uuid::text, '+' order by item.value::uuid::text collate "C") into v_key
      from jsonb_each_text(v_outfit -> 'items') as item;

      insert into public.outfits as known
        (user_id, item_key, source, occasion, score, parts, reasons, compromises, explanation)
      values (v_user, v_key, v_outfit ->> 'source', p_occasion, (v_outfit ->> 'score')::numeric, v_outfit -> 'parts',
        v_outfit -> 'reasons', v_outfit -> 'compromises', v_outfit ->> 'explanation')
      on conflict (user_id, item_key, occasion) do update set
        score = excluded.score,
        parts = excluded.parts,
        reasons = excluded.reasons,
        compromises = excluded.compromises,
        -- AI wording is kept only while every fact it was based on still holds.
        explanation_ai = known.explanation_ai and v_same_weather and known.id = any (v_plan.outfit_ids)
          and known.reasons = excluded.reasons and known.compromises = excluded.compromises,
        explanation = case when known.explanation_ai and v_same_weather and known.id = any (v_plan.outfit_ids)
          and known.reasons = excluded.reasons and known.compromises = excluded.compromises
          then known.explanation else excluded.explanation end
      returning id into v_id;

      -- The composite foreign keys refuse a garment that is gone or belongs to someone else.
      insert into public.outfit_items as known (outfit_id, item_id, user_id, slot)
      select v_id, item.value::uuid, v_user, item.key from jsonb_each_text(v_outfit -> 'items') as item
      on conflict (outfit_id, item_id) do update set slot = excluded.slot where known.slot <> excluded.slot;
    end if;

    v_ids := v_ids || v_id;
    v_shown := array_remove(v_shown, v_key) || v_key;
  end loop;

  return query
    update public.daily_plans
    set occasion = p_occasion, weather = v_weather, outfit_ids = v_ids,
        shown_keys = v_shown[greatest(cardinality(v_shown) - 299, 1):]
    where user_id = v_user and day = p_day
    returning *;
end;
$$;

revoke all on function public.save_daily_plan(date, text, jsonb, jsonb, timestamptz, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_daily_plan(date, text, jsonb, jsonb, timestamptz, boolean) to authenticated;

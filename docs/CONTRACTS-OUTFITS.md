# Shared contracts: outfit suggestions

Second slice. Types are in `src/lib/domain/outfit.ts`. Everything in `CONTRACTS.md` still holds (errors, sessions, access
rules, no service key, UK English). Product background: `AGENTS.md` sections 5.1, 5.5, 5.6, 6 and 7.

## Decisions

- **Rules choose the outfit. AI only words the explanation.** Suggestions work fully when Gemini is down.
- One recommendation and at most two alternatives. Reopening the app on the same day shows the same ones.
- Only items that are `ready`, `available` and have a category are used.
- An unknown attribute is unknown: it neither helps nor counts as a match, and no reason may be built on it.
- Without a forecast nothing is said about the weather, and the screen says the forecast is missing.
- Wearing is recorded only when the user says so. Suggested, saved and worn are separate facts.
- One piece of feedback nudges the ranking. It never bans an item or style, fades with time, and can be undone.
- Location is a city the user picks. Coordinates are rounded to one decimal before storing. No device location.

## Engine: `src/lib/stylist/`

Pure and deterministic: no I/O, no clock, no randomness beyond a seed from `day`.

- `suggest(input: StylistInput, count = 3): StylistResult`, best first, clearly different from each other.
- `swapOptions(input, outfit: OutfitItems, slot: Slot): SwapOption[]`, best first, the rest of the outfit unchanged.
- `evaluate(input, items: OutfitItems): SuggestedOutfit`, scores a given combination.
- `slotFor(item: StylistItem): Slot | null`
- All weights and thresholds live in `src/lib/stylist/config.ts`.

Hard rules first, then weighted scoring. If the wardrobe cannot meet the occasion or weather rule, relax that rule only and
return a `Compromise` saying so. Never relax availability or the required slots.

## Weather: `src/lib/weather/`

`WeatherProvider { forecast(place, day, hours): Promise<WeatherSummary>; search(query): Promise<Place[]> }` with an
Open-Meteo adapter and a mock (`WEATHER_PROVIDER=mock` only). Attribution "Weather data by Open-Meteo.com" is required on screen.
Hours out: 8 to 20 by default, 17 to 24 for `date` and `party`, starting no earlier than the current hour. When fewer than
two hours remain, use the next two. Forecasts are reused for an hour.

## Database

- `profiles` gains `place jsonb null` (a `Place`), which the owner may update.
- `outfits`: `id`, `user_id`, `item_key` (from `outfitKey`), `source` (`generated`, `swapped`), `occasion`, `score numeric`,
  `parts jsonb`, `reasons jsonb`, `compromises jsonb`, `explanation text`, `explanation_ai bool`, `name text null` (80),
  `saved_at timestamptz null`, `created_at`. `unique (user_id, item_key, occasion)`.
- `outfit_items`: `outfit_id`, `item_id`, `user_id`, `slot`, pk `(outfit_id, slot)`. Both parents cascade on delete.
  Composite foreign keys must make it impossible to link another user's outfit or garment.
- `outfit_wears`: `outfit_id`, `user_id`, `day`, `created_at`, pk `(outfit_id, day)`.
- `outfit_feedback`: `id`, `user_id`, `outfit_id`, `type`, `item_id null`, `day`, `created_at`.
- `daily_plans`: `user_id`, `day`, `occasion`, `weather jsonb`, `outfit_ids uuid[]`, `shown_keys text[]`, `updated_at`,
  pk `(user_id, day)`.

Row level security on all of them, own rows only.

## HTTP API

| Route | Body or query | Result |
|---|---|---|
| `POST /api/today` | `todayRequestSchema` | `TodayPlan` |
| `POST /api/today/swap` | `swapRequestSchema` | `TodayPlan`, the changed outfit in the same position |
| `GET /api/outfits/[id]/swaps` | `?slot=&day=` | `{ options: { garment: Garment, compromises: Compromise[] }[], removable: boolean }`, at most 12 |
| `GET /api/outfits` | `?view=saved` or `worn` | `{ outfits: Outfit[] }`, latest first |
| `PUT`, `DELETE /api/outfits/[id]/saved` | optional `{ name }` | `{ outfit }` |
| `PUT`, `DELETE /api/outfits/[id]/worn` | `{ day }`, or `?day=` for DELETE | `{ outfit }` |
| `POST /api/outfits/[id]/feedback` | `feedbackRequestSchema` | 201 `{ feedback_id }` |
| `DELETE /api/feedback/[id]` | none | 204 |
| `DELETE /api/feedback` | none | 204, forgets everything learned |
| `POST /api/outfits/[id]/explain` | none | `{ outfit }`, with AI wording if it could be had |
| `GET /api/places` | `?q=` (2 to 80 characters) | `{ places: Place[] }`, at most 6 |
| `GET /api/place` | none | `{ place: Place or null }` |
| `PUT`, `DELETE /api/place` | `Place` | 204 |

`day` must be within one day of today in UTC, except when removing a worn day. An outfit worn today stays in today's plan until
the user asks for another. `POST /api/today` keeps the stored plan when the day and occasion are the
same, every garment in it is still usable, and the forecast has not moved enough to matter; otherwise it plans again.
`another: true` skips everything shown today, and starts over when nothing new is left. With no `occasion`, use the
stored one, else `casual`. Garment pictures are signed URLs, as in the garment API.

`explain` sends Gemini only garment names and types, the occasion, the weather numbers without the place, and the
engine's reasons. It needs consent, uses one unit of the daily quota, and is skipped once `explanation_ai` is true. It answers 200 with
the engine's own text on any refusal or failure. The answer is one or two sentences, at most 240 characters, and is thrown away if it
names a garment, colour or weather fact that was not in the input.

## Environment

`WEATHER_PROVIDER` (`open-meteo` or `mock`, default `open-meteo`).

# Shared contracts: first vertical slice

Sign in, add photos, AI tags them, review, browse the wardrobe. `AGENTS.md` is the product brief.
Types and vocabulary live in `src/lib/domain/`; this file covers what types cannot say.

## Decisions

- Next.js 16 App Router, TypeScript strict, Tailwind 4, Supabase (EU), Gemini free tier, menswear only.
- Read `node_modules/next/dist/docs/` before using a Next API. Version 16 differs from older ones
  (for example `proxy.ts` instead of `middleware.ts`, async `params` and `cookies()`).
- There is no manual tagging step. AI always tags. The user can correct results, and a failed photo is retried.
- One garment per photo, many photos per upload.
- The image kept as the original is resized to at most 1600 px and has no EXIF data.
- UK English in the interface.

## Database (`public`)

`profiles`: `id uuid pk -> auth.users on delete cascade`, `display_name text`, `ai_consent_at timestamptz null`,
`created_at`, `updated_at`. Created by a trigger when a user is created.

`wardrobe_items`: exactly `GarmentRow` in `src/lib/domain/garment.ts`.
`unique (user_id, client_upload_id)` makes upload retries safe. Array columns are `text[] not null default '{}'`.
Defaults: `availability 'available'`, `processing_status 'uploaded'`.

`invited_emails`: `email text pk` (lowercase). No client access. Creating an auth user whose email is not listed
is refused by a database trigger, so sign-up fails closed.

`ai_usage`: `user_id`, `day date`, `count int`, pk `(user_id, day)`. Users may read their own rows only.

`rpc consume_ai_quota(p_limit int) returns boolean`: security definer, uses `auth.uid()`, increments atomically,
returns false once today's count has reached the limit. The function caps `p_limit` at 200.

`rpc claim_garment_for_tagging(p_id uuid) returns setof wardrobe_items`: security invoker. Atomically moves the caller's
row to `processing`, sets `processing_started_at`, clears `processing_error`. Returns no row if it is already
`processing` and that started under 2 minutes ago.

Row level security is on for every table. Users can select, insert, update and delete only their own items, and cannot
change `user_id`. They can select their own profile and update only `display_name` and `ai_consent_at`.

## Storage

Private bucket `wardrobe`, 5 MB limit, `image/jpeg`, `image/webp`, `image/png`.
Paths: `{user_id}/{item_id}/original.jpg`, `cutout.webp`, and for the 3D model
`front-{random}.webp` and `back-{random}.webp`, in the same folder.
Policies allow access only when the first folder is the caller's id.

Private bucket `models`, 25 MB limit, `model/gltf-binary`, same policies. Path: `{user_id}/{item_id}/model.glb`.

## 3D models

Every garment: `src/lib/solid/` builds a GLB in a worker on the user's device, each time the item page opens. It inflates the
outline of the cutout (`shape.ts`), dresses the front in the photo and the back in its cloth (`paint.ts`), and takes thickness
and shine from the garment's type (`look.ts`). Nothing is stored or sent. Depth is an estimate.
So is the back, unless the user added a picture of it (`wardrobe_items.front_path`, `back_path`), which `align.ts` fits onto
the front. The item page links to Google Lens and Google Images to find such pictures: Lens has no API.

Optionally, for footwear only and paid, a model made by Trellis 2 on fal.ai (`src/lib/models/`). `garment_models` holds one row per paid attempt and is never
cleaned up, because the total of `MODEL_LIMIT` attempts, shared by all users, is counted from it. Clients can only read their
own rows; `start_garment_model`, `record_garment_model` and `cancel_garment_model` do the writing. A refused request gives its
attempt back, an accepted one never does.

## HTTP API

All routes need a session and use the user's own Supabase client, never a service key. Errors use `ApiError`.

| Route | Body | Result |
|---|---|---|
| `GET /api/garments` | none | `{ garments: Garment[] }`, newest first |
| `POST /api/garments` | multipart: `file`, `client_upload_id` (uuid) | 201 `{ garment }`; 200 with the existing one on a repeat |
| `GET /api/garments/[id]` | none | `{ garment }` |
| `PATCH /api/garments/[id]` | `GarmentPatch` | `{ garment }` |
| `DELETE /api/garments/[id]` | none | 204, row and all files gone |
| `PUT /api/garments/[id]/cutout` | multipart: `file` (webp or png with alpha) | `{ garment }` |
| `PUT /api/garments/[id]/view/[front or back]` | multipart: `file` (webp or png with alpha) | `{ garment }` |
| `DELETE /api/garments/[id]/view/[front or back]` | none | `{ garment }` |
| `POST /api/garments/[id]/tag` | none | `{ garment }` once tagging ends; status `needs_review`, or `ready` for a second look |
| `GET /api/garments/[id]/model` | none | `{ model: GarmentModel }`; also moves a running model on |
| `POST /api/garments/[id]/model` | none | `{ model }`, costs about $0.30; 429 `quota_exceeded` once `MODEL_LIMIT` is used |
| `POST /api/consent` | none | 204, sets `ai_consent_at` |

Status codes: 401 `unauthenticated`; 404 `not_found` (also for another user's item); 400 `invalid_input`;
415 `unsupported_image`; 413 `too_large`; 403 `consent_required`; 409 `already_processing`;
429 `quota_exceeded` (our daily limit) or `rate_limited` (Gemini's, with `retry_after_seconds`); 503 `ai_unavailable`; 500 `internal`.

`POST /api/garments` and `/tag` both need consent. The server re-encodes uploads with sharp (rotate, max 1600 px, JPEG,
metadata dropped) and never trusts the declared type.

Tagging rules:
- A field in `user_confirmed_fields` is never changed by tagging.
- `brand`, `product` and `colourway` are filled only when the AI is sure (`SURE` in `src/lib/vision/parse.ts`). A recognised
  product becomes the garment's name.
- Raise `TAGGING_VERSION` when a prompt change is worth a second look. The app then tags older garments again on the next
  visit, within the daily limit. A garment that was `ready` stays `ready`.
- AI values fill the effective columns; the raw answer goes in `ai_result`.
- `material` stays null unless it is visually clear. Brand is never guessed.
- `is_garment: false` ends as `failed` with a plain `processing_error`.
- `rate_limited` returns the row to `uploaded`, so the client can try again later. Other AI errors set `failed`.

## Shared modules

- `src/lib/supabase/server.ts`: `createClient()`; `src/lib/supabase/client.ts`: `createClient()` for the browser.
- `src/lib/garments/service.ts` and `src/app/api/**`: server logic.
- `src/lib/vision/`: `VisionProvider { tagGarment(image: Uint8Array, mime: string): Promise<AiResult> }`, plus the Gemini
  and mock adapters. Typed errors: `VisionRateLimited(retryAfterSeconds)`, `VisionUnavailable`, `VisionBadResponse`.
  `getVisionProvider()` reads env. The mock runs only with `VISION_PROVIDER=mock` and names its model `mock`.
- `src/lib/images/prepare.ts` (browser): `prepareImage(file: File): Promise<Blob>`, JPEG at most 1600 px.
- `src/lib/images/cutout.ts` (browser): `createCutout(image: Blob): Promise<Blob | null>`, WebP with alpha, null if unsure.

## Environment

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`
(default `gemini-3.5-flash-lite`), `VISION_PROVIDER` (`gemini` or `mock`), `AI_DAILY_LIMIT` (default 50),
`FAL_KEY` (optional; without it 3D is not offered), `MODEL_LIMIT` (default 4), `MODEL_PROVIDER` (`mock` for tests).

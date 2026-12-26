# driprr

Photograph your clothes once. AI tags them, you check the result, and each day you get an outfit from what you own.
`AGENTS.md` is the product brief; `docs/CONTRACTS.md` and `docs/CONTRACTS-OUTFITS.md` are the technical contracts.

**Working now:** invite-only sign-in, photo upload, automatic tagging with Google Gemini, background removal in the
browser, review, wardrobe with search and filters, laundry and archive, daily outfits for an occasion and the weather, swaps,
saved and worn outfits, feedback.
**Not built yet:** inspiration photos.

Rules in `src/lib/stylist/` choose the outfits. Gemini only words the explanation, and suggestions work without it.

## Run it

Needs Node 22 and Docker.

```sh
npm install
npx supabase start -x studio,postgres-meta,realtime,edge-runtime,logflare,vector
cp .env.example .env.local     # then fill in the publishable key from `npx supabase status` and a Gemini key
npm run dev                    # http://127.0.0.1:3000
```

Invite your own address first (see `supabase/README.md`). Locally, sign-in emails arrive at http://127.0.0.1:54324.
Behind an HTTP proxy, start Next with `NODE_USE_ENV_PROXY=1`.

## Check it

| Command | What it covers | Needs |
|---|---|---|
| `npm test` | Rules and logic | nothing |
| `npm run test:db` | Access rules between real users | local Supabase |
| `npm run test:e2e` | Whole flow in a browser, with a fake tagger and fake weather | local Supabase |
| `E2E_VISION=gemini npm run test:e2e` | The same with real Gemini | a Gemini key |
| `E2E_WEATHER=open-meteo npm run test:e2e` | The same with real forecasts | internet |
| `npm run typecheck`, `npm run lint` | Types and style | nothing |

## Privacy

Photos are resized and stripped of location data before upload, and stored privately per user. Each photo goes to
Google Gemini for tagging, after the user agrees. On Gemini's free plan Google may use that content and people may
review it. To word an outfit's explanation, Gemini also gets garment names, the occasion and the weather numbers, but not
the city. Forecasts come from Open-Meteo, whose free service is for non-commercial use. It gets a city's position rounded to
about 10 km, never the device's location, and nothing about the user.

Google's terms require a paid plan for apps offered to users in the EEA, Switzerland or the UK, so turn
on billing for the key's project before inviting testers there. No code change is needed.

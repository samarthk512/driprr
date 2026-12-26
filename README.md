# driprr

Photograph your clothes once. AI tags them, you check the result, and your wardrobe is searchable.
`AGENTS.md` is the product brief, `docs/CONTRACTS.md` the technical contract.

**Working now:** invite-only sign-in, photo upload, automatic tagging with Google Gemini, background removal in the
browser, review, wardrobe with search and filters, laundry and archive.
**Not built yet:** outfit suggestions, weather, inspiration photos.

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
| `npm run test:e2e` | Whole flow in a browser, with a fake tagger | local Supabase |
| `E2E_VISION=gemini npm run test:e2e` | The same with real Gemini | a Gemini key |
| `npm run typecheck`, `npm run lint` | Types and style | nothing |

## Privacy

Photos are resized and stripped of location data before upload, and stored privately per user. Each photo goes to
Google Gemini for tagging, after the user agrees. On Gemini's free plan Google may use that content and people may
review it. Google's terms also require a paid plan for apps offered to users in the EEA, Switzerland or the UK, so turn
on billing for the key's project before inviting testers there. No code change is needed.

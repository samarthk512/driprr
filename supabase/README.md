# Database

Tables, access rules and photo storage live in `migrations/`. `docs/CONTRACTS.md` describes the intended behaviour.
Commands run from the repository root.

## Run locally

Docker must be running.

```sh
npx supabase start -x studio,postgres-meta,realtime,edge-runtime,logflare,vector   # only what the app needs
npx supabase status               # URL and keys; copy the URL and publishable key to .env.local
npx supabase migration up         # apply new migrations, keep data
npx supabase db reset             # wipe the local database and apply everything again
npm run test:db                   # access rules, quota and sign-up tests
```

If images fail to download, set `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` first.

Once a migration has been pushed to a hosted project, do not edit it. Add another with
`npx supabase migration new <name>`.

## Invite someone

Nobody can create an account unless their email is listed. Use lower case.

```sh
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -c "insert into invited_emails (email) values ('someone@example.com');"
```

On a hosted project, run the same `insert` in the dashboard's SQL Editor. Use the address of the person's Google
account. Removing an invitation does not remove an existing account; delete the user under Authentication > Users.

If someone is not invited, Supabase shows the app only "Database error saving new user". The real reason is in the
Auth logs.

## Set up a hosted project

1. Create a project at supabase.com in an EU region, for example West EU (Ireland) or Central EU (Frankfurt).
   The region cannot be changed later.
2. Link and push. The project ref is in the dashboard URL.

   ```sh
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push --remote --dry-run    # shows what would run
   npx supabase db push --remote              # without --remote it targets the local database
   ```

3. Invite yourself (above) before the first sign-in.
4. Copy the URL and publishable key from the dashboard to the app's environment. The app never needs the secret key.

`db push` sends migrations only, not `config.jsonc`, so sign-in settings are made in the dashboard. Never run
`db reset` against the hosted project: it wipes the database.

## Put the app online

Vercel builds `main` on every push; `vercel.json` keeps the server functions in Frankfurt, next to the database. Set these for
Production: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY` (as Sensitive), and
optionally the others in `.env.example`. The two public ones are built in, so redeploy after changing them.
In Supabase, open Authentication > URL Configuration, set the Site URL to the app's address and add
`https://<app address>/**` to the redirect URLs.

## Google sign-in

1. In Google Cloud Console, set up the OAuth consent screen, then create an OAuth client ID of type
   "Web application".
2. Add the redirect URI `https://<ref>.supabase.co/auth/v1/callback`.
3. In Supabase, open Authentication > Sign In / Providers > Google. Enable it and paste the client ID and secret.
   The app's Google button appears by itself once this is on.
4. If Google is the only way in, turn off the Email provider on the same Providers page.

While the Google consent screen is in testing mode, each person must also be added there as a test user.

## Email links

`templates/sign_in.html` makes links that work in any browser, including the installed home-screen app. On a hosted
project, paste it into Authentication > Emails for both "Magic link" and "Confirm signup". With Supabase's default
template, a link works only in the browser that asked for it.

Supabase's built-in email sender is meant for testing and allows only a few messages an hour. Set up custom SMTP before
inviting people who will use email links.

## Deleting an account

Deleting a user removes their database rows but not their photos. Delete the `<user_id>/` folder in the `wardrobe`
bucket first.

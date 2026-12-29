# Rebuild and host Play

Goal: the same app, built from this repository as it is. Do not redesign it, upgrade packages, or edit the migrations. Do every step you have access for. Stop only for the items marked **Owner**.

First ask the owner which case applies:

- **A. Restore the site only.** The existing Supabase project still works. Do steps 1, 2 and 5. Never run migrations `0001` to `0006` again, and never delete the database or the browser's data.
- **B. Start from nothing.** Do every step.

## What only the owner can do

Ask for all of this at the start:

1. Sign in to Supabase and Cloudflare, or give you access through their CLI login or MCP.
2. For case B: sign in to Google Cloud, to create the sign-in client.
3. For case B: the Google address that will own Play.
4. Optional: the private calendar link, which the owner pastes into Supabase themselves.
5. Optional: their latest Play backup `.zip`, to bring their records back.

Never ask for passwords in chat. Never commit keys, the owner's address, calendar links or backups.

## 1. Check the code

Needs Node 22.18 or newer. The `e2e` tests also need Google Chrome installed.

```sh
npm ci
npm test
npm run e2e
```

`npm run preview` opens a local sample version on http://localhost:5199 that needs no accounts.

## 2. Settings for the build

Copy `.env.example` to `.env.local` and fill in the Supabase project URL and the publishable key. Both are public client values. Never use a secret or `service_role` key.

## 3. Supabase (case B)

1. Create a new, empty project on the free plan.
2. Run `supabase/migrations/0001` to `0007` in order, once each. This also creates the private `play` storage bucket and its rules.
3. Run step 1 of `supabase/owner.sql` with the owner's Google address.
4. Authentication > Hooks: enable **Before User Created** with the Postgres function `public.play_signup`. It turns away everyone but the owner.
5. In Google Cloud, set up the consent screen, then create an OAuth client of type Web application. Its redirect URI is `https://<project-ref>.supabase.co/auth/v1/callback`. Only the basic email and profile scopes are needed.
6. Authentication > Providers: enable Google with that client ID and secret. Turn off email, anonymous and every other provider.
7. After step 5, set Authentication > URL Configuration: the site URL and the redirect URL are both the site's exact address with a trailing slash, for example `https://play-personal.pages.dev/`. Do not use wildcards.

## 4. Google Calendar (case B, optional)

1. In `supabase/functions/google-calendar/index.ts`, set `site` to the real site address, without a trailing slash.
2. Deploy it as `google-calendar` with JWT verification **off** (`supabase functions deploy google-calendar --no-verify-jwt`). This is on purpose: the project signs sessions with newer keys that the legacy check rejects, and the function itself answers only the owner.
3. **Owner:** save the private iCal link as the secret `GOOGLE_CALENDAR_LINKS`. See `docs/GOOGLE-CALENDAR.md`.
4. A request without a sign-in must get status 403.

## 5. Cloudflare Pages

```sh
npm run build
npx wrangler pages deploy dist --project-name <project-name>
```

Without the CLI, zip the *contents* of `dist` (with `index.html` at the top level) and upload it as a Production deployment under Workers & Pages.

- Always build with `npm run build`. It also makes `sw.js`, which offline use depends on.
- Never publish `artifacts/app`. That is the test version.
- If the site is hosted somewhere other than Cloudflare, send the headers in `public/_headers` and serve it over HTTPS.

## 6. First sign-in (case B)

1. **Owner:** open the site and press Continue with Google. Play will say the account has no access. That is expected.
2. Run step 2 of `supabase/owner.sql`.
3. **Owner:** sign in again. Play opens.
4. **Owner:** Settings > Storage > Backup: restore the backup file, if there is one.

## Done when

- The owner is signed in, and another Google account is refused.
- A new task made on one device appears on a second one.
- The site opens with the network off after one visit.
- Settings > Calendar says Connected, if step 4 was done.

## Changing the code later

Read `docs/NOTES.md` first. It lists the rules that keep syncing from breaking.

# MedNest

A family medication app from TruNest. People who take medicines confirm doses with one tap; family members they approve see it live and get an alert when a dose isn't confirmed.

**Status:** web beta for testing with made-up data. Not for real health information yet.

## How it fits together

| Part | What it is |
| --- | --- |
| `src/` | The app (React Native + Expo Router). Built for the web now; the same code builds the iPhone app later. |
| `supabase/migrations/` | Database tables, row-level security, invite and consent functions, and the every-minute scheduler. |
| `supabase/functions/send-push/` | Sends web push notifications for queued alerts. |
| `tests/db/` | 45+ permission and scheduler tests, run against Postgres on every push. |
| `.github/workflows/` | Builds and publishes the web app to GitHub Pages, and sets up the database. |

## One-time setup

1. **Supabase project.** Create one (free tier is fine for testing). For the beta, turn off *Authentication → Email → Confirm email*.
2. **Repository variables** (Settings → Secrets and variables → Actions → Variables):
   - `SUPABASE_URL` – the project URL
   - `SUPABASE_ANON_KEY` – the anon / publishable key (public by design)
   - `SUPABASE_PROJECT_REF` – the part of the URL before `.supabase.co`
   - `VAPID_PUBLIC_KEY` – web push public key
3. **Repository secrets** (same page → Secrets):
   - `SUPABASE_ACCESS_TOKEN` – from supabase.com/dashboard/account/tokens
   - `VAPID_PRIVATE_KEY`, `CRON_SECRET` – web push signing key and the scheduler's shared secret
4. **Pages:** Settings → Pages → Source: GitHub Actions.
5. Run **Set up database and push sender**, then **Build and publish web app** from the Actions tab.

If you'd rather not create an access token, paste each file in `supabase/migrations/` (in order) into the Supabase SQL editor and click Run. Everything works except closed-app push notifications.

## Local development

```bash
cp .env.example .env   # fill in the two Supabase values
npm install
npm run web            # opens the app in a browser
npm test               # schedule logic tests
tests/db/run.sh        # database tests (needs local Postgres)
```

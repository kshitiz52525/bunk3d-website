# Bunk3d waitlist

Pre-launch site: bunk the class (game) → admission form → story card → the monthly 500 race.
Vite + vanilla TypeScript on the front, Supabase (Postgres + two Edge Functions) on the back.
Design, copy, game and animations are the approved prototype, unchanged.

```
index.html                     head (title, OG/Twitter, favicon, theme-color) + the prototype markup
src/
  main.ts                      boot order
  config.ts  state.ts  util.ts  api.ts  analytics.ts
  game.ts                      "Bunk this class" + unlocked hero
  form.ts                      5-step form, consent, Turnstile, done state
  story.ts                     canvas story card, share/save
  scroll.ts                    tapes, lit statement, pinned day, ticket stack (one rAF loop)
  leaderboard.ts               500 race board + IST clocks
  ui.ts                        motion toggle, sound, confetti, cursor, reveals
  styles/  fonts/              prototype CSS; self-hosted Unbounded 800 + Inter 500/600/800 (woff2)
supabase/
  migrations/…_init.sql        tables, RLS, leaderboard view, college matching, admin helpers
  seed.sql                     launch colleges + aliases
  functions/signup             POST  → { ref_code, college_name, college_count, rank, already }
  functions/leaderboard        GET   → { goal, month, rows (top 10), mine }
  functions/_shared/           validation + handlers (tested under Node)
tests/                         node --test, runs the real migration in PGlite
```

## Run it

```bash
npm i
cp .env.example .env.local     # fill in VITE_SUPABASE_URL etc.
npm run dev                    # http://localhost:5173
npm run build                  # typecheck + production build in dist/
npm test                       # server logic + SQL against an in-process Postgres (29 tests)
```

Without `VITE_SUPABASE_URL` the page still runs, but the board shows "Couldn't load the board" and
submitting says sign-ups aren't open. Nothing is faked.

## Backend (Supabase), already deployed to project `mncndqbthzwusxwbcapk`

Done: migration applied, secret `IP_HASH_SALT` set, functions `signup`, `verify`, `leaderboard` deployed, Auth set to
6-digit codes valid for 10 minutes. Redeploy after changes:

```bash
supabase db push --linked
supabase functions deploy signup verify leaderboard --use-api --no-verify-jwt
supabase config push                      # Auth settings in supabase/config.toml
```

Flow: `/signup` stores the row **unverified** and sends a code through Supabase Auth → `/verify` checks the code, creates the
college if it's new, marks the row verified and returns the ref code and standing. Only verified rows count (`settings.require_verified`).
Ref codes and standings are never returned by `/signup`, so knowing someone's phone/email reveals nothing.
Colleges start empty and are created on the first verified student; `colleges.name` is the dropdown source.

| Secret | Default | Meaning |
| --- | --- | --- |
| `IP_HASH_SALT` | set | Salt for `ip_hash`. |
| `TURNSTILE_SECRET_KEY` | unset | If unset the bot check is skipped. Set with a site key before a public launch. |
| `SIGNUP_RATE_LIMIT` | 25 | New sign-ups per `ip_hash` per hour. |
| `ALLOWED_ORIGINS` | `*` | CORS allow-list. Set to the site URL once it exists. |

**Email codes (Resend), still to be switched on.** Sign-up is email-only; there is no SMS provider yet.

1. In Resend, add the domain `bunk3d.in` and create the DNS records it shows at the registrar. Wait for "Verified".
2. Create a Resend API key.
3. Push the Auth settings, then redeploy the functions:

```bash
read -s RESEND_API_KEY && export RESEND_API_KEY
supabase config push                      # review the diff before confirming
supabase functions deploy signup verify --use-api --no-verify-jwt
```

4. Deploy the site, then do one real sign-up. Check your Resend plan's daily send limit against expected sign-ups.

## Deploy the site

Any static host (Cloudflare Pages, Vercel, Netlify): build command `npm run build`, output `dist`.
Set the `VITE_*` variables from `.env.example` in the host's build environment (they are public by design).
Create a Turnstile widget for the domain and put its **site key** in `VITE_TURNSTILE_SITEKEY`.

## How the race is counted

- `leaderboard_current_month` counts sign-ups created in the current **IST calendar month**, `flagged = false`.
- `settings.require_verified` (default `false`): flip to `true` and only `verified = true` rows count.
  Nothing sets `verified` yet, there is no OTP flow, so don't flip it until one exists.
- College matching: the typed name is folded (case, spaces, punctuation) and matched against `colleges.name` / `aliases`,
  then against the sign-up's email domain vs `colleges.email_domains`. Unmatched names still count under what was typed
  (spellings folded together). Weekly: `select * from unmatched_colleges;`, add colleges/aliases, then `select public.rematch_signups();`.
- Moderation: `update signups set flagged = true where …;`.

## What was verified, and what wasn't

Verified here:
- `npm test` (21 tests): validation, the real migration, alias matching, duplicate handling, referrals, per-IP rate limit,
  Turnstile, IST month boundary, flagged/verified switches, empty state, RLS (anon/authenticated can read only `colleges.name`).
- Headless Chrome against the dev server with the API mocked: skip + real play-through (Space), all 5 steps, consent gate,
  referral `?ref=` surviving into the payload, done state, board, returning visitor, empty board, 360px (no horizontal scroll),
  no console errors. Story card renders in the self-hosted fonts.
- Lighthouse mobile on the production build: Performance 99, Accessibility 95, Best Practices 100, SEO 100.

**Not** verified:
- The two `index.ts` Edge Function entry points were never run under Deno/Supabase (no CLI or Docker here). They are thin
  adapters over the tested handlers, but do a real `supabase functions deploy` and one live sign-up before launch.
- Nothing has run on a real phone: iOS Safari long-press on the hold button, the share sheet, the photo picker, pinned-day
  scroll depth. See the QA checklist in the handoff.
- Turnstile with a real site key, and Plausible, have not been exercised.
- Supabase doesn't guarantee CDN caching of function responses. `/leaderboard` sends `s-maxage=60` and also caches 60s in-isolate;
  put a Cloudflare cache rule in front if traffic needs it.

## For the owner

1. **Consent wording and DPDP.** The checkbox reads "I'm 18 or older, or a parent or guardian has agreed to me signing up."
   That is placeholder wording. India's DPDP Act needs *verifiable* parental consent for under-18s; a checkbox is not that.
   Needs a lawyer's sign-off before launch.
2. **What counts toward 500** (open decision 2): currently every unique, unflagged contact. Needs OTP verification to be stronger.
3. **Domain and handles** (decision 3): The domain is `bunk3d.in`; `@bunk3d` handles are placeholders (`VITE_SITE_URL`, `VITE_*_URL`).
   Set `VITE_SITE_URL` to wherever the site is hosted before sharing links (OG tags, invite links and the card footer use it).
4. **College list** (decision 6): `seed.sql` uses the prototype's 15 colleges; `email_domains` are empty on purpose (not guessed).
5. **Scroll-lit statement contrast.** The unlit words are `#34343C` on `#0D0D0F` (1.6:1) by design and are the only remaining
   Lighthouse contrast failure. Everything is lit with reduced motion. Left as approved; lightening the dim colour would clear it.
6. **Analytics:** Plausible (cookieless) is wired for all events in the handoff; swap `src/analytics.ts` if PostHog is preferred.
7. **Photos** never leave the device; the sign-up payload has no image field.

## Changes from the prototype

Storage, leaderboard numbers, referrals, sharing fallbacks and the consent line were replaced as the handoff asks
(tasks 2–7). Beyond that: `clocks()` and the card's month label use IST; the game loop only runs while playing and releases
the hold if the tab is hidden; `frame()` skips hidden tabs; `<main>` landmark and `robots.txt` added; the done state has a
"you're already on the list" variant. Copy, colours and animations are untouched.

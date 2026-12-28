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
  form.ts                      7-step form, consent, Turnstile, done state
  story.ts                     canvas story card, share/save
  scroll.ts                    tapes, lit statement, pinned day, ticket stack (one rAF loop)
  leaderboard.ts               500 race board + IST clocks
  ui.ts                        motion toggle, sound, confetti, cursor, reveals
  styles/  fonts/              prototype CSS; self-hosted Unbounded 800 + Inter 500/600/800 (woff2)
privacy.html                   privacy notice (contact address from VITE_PRIVACY_EMAIL)
supabase/
  migrations/…_init.sql        tables, RLS, leaderboard view, college matching, admin helpers
  seed.sql                     empty on purpose: colleges are created as students sign up
  functions/signup             POST  → { ref_code, college_name, college_count, rank, already }
  functions/leaderboard        GET   → { goal, month, rows (top 10), mine }; ?ref=CODE → { me: position, invites }
  functions/_shared/           validation + handlers (tested under Node)
tests/                         node --test, runs the real migration in PGlite
```

## Run it

```bash
npm i
cp .env.example .env.local     # fill in VITE_SUPABASE_URL etc.
npm run dev                    # http://localhost:5173
npm run build                  # typecheck + production build in dist/
npm test                       # server logic + SQL against an in-process Postgres (28 tests)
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

Flow: `/signup` stores the row, attaches or creates the college, and returns the ref code and standing. **OTP verification is
off for now**, so every unflagged row counts (`settings.require_verified = false`) and emails are not proven to be real.
A repeat email gets its ref code back but not the stored college.

| Secret | Default | Meaning |
| --- | --- | --- |
| `IP_HASH_SALT` | set | Salt for `ip_hash`. |
| `TURNSTILE_SECRET_KEY` | unset | If unset the bot check is skipped. Set with a site key before a public launch. |
| `SIGNUP_RATE_LIMIT` | 25 | New sign-ups per `ip_hash` per hour. |
| `ALLOWED_ORIGINS` | `*` | CORS allow-list. Set to the site URL once it exists. |

**Apply the OTP-off change**, then deploy the site:

```bash
supabase db push --linked
supabase functions deploy signup --use-api --no-verify-jwt
```

**Bringing OTP back:** the `verify` function, `_shared/otp.ts`, the email template and the Resend settings in
`supabase/config.toml` are kept. Restore the OTP step in `/signup` and the form from git history, set `require_verified`
to true, verify `bunk3d.in` in Resend and run `supabase config push` with `RESEND_API_KEY` set.

## Deploy the site

Do these in order. The site only works against the OTP-off backend, so step 1 comes first.

**Domain:** `bunk3d.com`. On 26 December 2026 it was registered but still showed a parking page. Connect it to the host,
or set `VITE_SITE_URL` to the address you do use. Invite links, story cards and link previews all use that address.

1. **Backend:** run the two commands under "Apply the OTP-off change" above, if that hasn't been done.
2. **Host:** Cloudflare Pages, Vercel or Netlify. Build command `npm run build`, output `dist`, Node 22.18 or newer.
   Security and cache headers come from `public/_headers` (Cloudflare, Netlify) or `vercel.json` (Vercel).
   On Netlify, import the GitHub repo and `netlify.toml` fills in the build settings. Add the variables from step 3 before the first
   deploy, and don't mark the `VITE_*` ones as secret: they ship in the page, and Netlify's secret scan would fail the build.
   If you add another third-party script or API, add its host to the Content-Security-Policy in **both** files.
3. **Build variables** on the host (public by design): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
   `VITE_PRIVACY_EMAIL` are required, and a CI build fails without them. On Netlify, `netlify.toml` already sets `VITE_SUPABASE_URL`. Set `VITE_SITE_URL` too, unless the site is at `https://bunk3d.com`.
4. **Bot check:** create a Turnstile widget for the domain. Put the site key in `VITE_TURNSTILE_SITEKEY` and redeploy the site,
   *then* set `TURNSTILE_SECRET_KEY` on Supabase. The other way round rejects every sign-up until the site is redeployed.
5. **Rate limit:** `SIGNUP_RATE_LIMIT` is 25 sign-ups an hour per IP address. Students on one campus Wi-Fi often share an address,
   so a campus drive will hit it. Raise it once Turnstile is on.
6. **CORS:** set `ALLOWED_ORIGINS` to the exact site origin(s), comma-separated, including `www` if it is served.
7. **Smoke test:** make one real sign-up on a phone, check the invite link and the board, then delete the test row and its college.

## Waitlist position, links and analytics

**Position and referral reward.** Position is sign-up order, and every counted friend who joins with your code moves you up to 5 spots
(`waitlist_position` in `20261228000000_waitlist_position.sql`). The done screen promises that the front of the list gets in first when a
campus opens, so invite people in that order. The panel stays hidden until this is deployed:

```bash
supabase db push --linked
supabase functions deploy leaderboard --use-api --no-verify-jwt
```

Emails aren't verified while OTP is off, so someone could invent friends to climb. Flag fakes and they stop counting.

**Links you post.** Always tag them. Lowercase, no spaces:

| Where | Link |
| --- | --- |
| Instagram bio | `https://bunk3d.com/?utm_source=instagram&utm_medium=bio&utm_campaign=ep1` |
| Instagram story | `https://bunk3d.com/?utm_source=instagram&utm_medium=story&utm_campaign=ep1` |
| Instagram reel or DM | `https://bunk3d.com/?utm_source=instagram&utm_medium=reel&utm_campaign=ep1` |
| WhatsApp groups | `https://bunk3d.com/?utm_source=whatsapp&utm_medium=group&utm_campaign=ep1` |
| Meta ads | `https://bunk3d.com/?utm_source=instagram&utm_medium=paid&utm_campaign=ep1` |

Change `ep1` for each episode. Links the site makes (copy, WhatsApp, story share) are tagged with `utm_campaign=invite` automatically.

**Analytics.** Set on the host, then redeploy: `VITE_POSTHOG_KEY` (plus `VITE_POSTHOG_HOST=https://us.i.posthog.com` for a US project) and
`VITE_META_PIXEL_ID`. Each is off while empty. PostHog runs without cookies, autocapture or replay, so form answers are never sent and a
returning visitor counts as a new one. The pixel sets advertising cookies, so it asks first and only loads on "Allow"; it reports
`PageView` and `Lead` (a new sign-up). The privacy page updates itself to match what is switched on.

## How the race is counted

- `leaderboard_current_month` counts sign-ups created in the current **IST calendar month**, `flagged = false`.
- `settings.require_verified` (currently `false`): flip to `true` and only `verified = true` rows count.
  OTP is off, so don't flip it until it is back.
- College matching: the typed name is folded (case, spaces, punctuation) and matched against `colleges.name` / `aliases`,
  then against the sign-up's email domain vs `colleges.email_domains`. Unmatched names still count under what was typed
  (spellings folded together). Weekly: `select * from unmatched_colleges;`, add colleges/aliases, then `select public.rematch_signups();`.
- Deletion requests: `delete from signups where contact = 'their@email';` (lowercase). Also delete them under Authentication → Users
  if they signed up while OTP was on.
- Moderation: `update signups set flagged = true where …;`.

## What was verified, and what wasn't

Verified here:
- `npm test` (28 tests): validation, the real migration, alias matching, duplicate handling, referrals, per-IP rate limit,
  Turnstile, IST month boundary, flagged/verified switches, empty state, RLS (anon/authenticated can read only `colleges.name`).
- Headless Chrome against the dev server with the API mocked: skip + real play-through (Space), all 7 steps, consent gate,
  referral `?ref=` surviving into the payload, done state, board, returning visitor, empty board, 360px (no horizontal scroll),
  no console errors. Story card renders in the self-hosted fonts.
- Lighthouse mobile on the production build: Performance 99, Accessibility 95, Best Practices 100, SEO 100.

**Not** verified:
- The deployed `leaderboard` function returns real counts and `signup` rejects an empty form (checked 26 December 2026). Whether the
  OTP-off version of `signup` and the latest migration are live was not checked, so do one real sign-up before launch.
- Nothing has run on a real phone: iOS Safari long-press on the hold button, the share sheet, the photo picker, pinned-day
  scroll depth. See the QA checklist in the handoff.
- Turnstile with a real site key, and Plausible, have not been exercised.
- Supabase doesn't guarantee CDN caching of function responses. `/leaderboard` sends `s-maxage=60` and also caches 60s in-isolate;
  put a Cloudflare cache rule in front if traffic needs it.

## For the owner

1. **Privacy notice and DPDP.** `privacy.html` is a draft written from what the code does. Have a lawyer check it before launch, and
   update it whenever the form, database or third parties change. It promises that someone answers `VITE_PRIVACY_EMAIL`.
   The checkbox is an 18+ self-declaration ("I confirm I'm 18 or older."), not proof of age, and does not mention use of the data.
2. **What counts toward 500** (open decision 2): currently every unique, unflagged contact. Needs OTP verification to be stronger.
3. **Domain and handles** (decision 3): The domain is `bunk3d.com`; only Instagram (`@bunk3d.app`) is confirmed. WhatsApp, YouTube, LinkedIn and X links are hidden until their `VITE_*_URL` is set.
   Set `VITE_SITE_URL` to wherever the site is hosted before sharing links (OG tags, invite links and the card footer use it).
4. **College list** (decision 6): starts empty and grows as students sign up. Add `aliases` and `email_domains` in `colleges` by hand.
5. **Scroll-lit statement contrast.** The unlit words are `#34343C` on `#0D0D0F` (1.6:1) by design and are the only remaining
   Lighthouse contrast failure. Everything is lit with reduced motion. Left as approved; lightening the dim colour would clear it.
6. **Analytics:** PostHog, Meta Pixel and Plausible are wired; see "Waitlist position, links and analytics".
7. **Photos** never leave the device; the sign-up payload has no image field.

## Changes from the prototype

Storage, leaderboard numbers, referrals, sharing fallbacks and the consent line were replaced as the handoff asks
(tasks 2–7). Beyond that: `clocks()` and the card's month label use IST; the game loop only runs while playing and releases
the hold if the tab is hidden; `frame()` skips hidden tabs; `<main>` landmark and `robots.txt` added; the done state has a
"you're already on the list" variant. Copy, colours and animations are untouched.

# GymSaathi 🏋️ - बोलो, ट्रेन करो

**Voice-first gym buddy + peer-coaching marketplace for India.**

**Live demo:** https://gymsaathi-3s9o.onrender.com (HTTPS, mic works in Chrome). It runs on a free Render instance that sleeps after 15 minutes idle, so the first load can take about a minute. Please wait for it to wake up.
Built for the *Scaler × Wispr Flow - "India Runs on Voice"* hackathon, Round 2.
Theme: **Livelihoods & small business** - experienced gym-goers earn ₹100–300 per session as *peer coaches*; beginners get cheap, local, human guidance in their own language.

## The problem

India has millions of first-time gym-goers (tier-2/3 cities especially) who quit within weeks: they don't know the exercises, can't afford ₹3,000+/month personal trainers, and every fitness app assumes English typing with both hands free. At the same time, thousands of experienced lifters could earn a side income coaching a neighbour.

Typing "bench press, 3 sets, 12 reps, 40 kg" between sets is impractical; *saying it* is natural. And people speak **Hindi, Hinglish and English mixed in the same sentence** - so voice is not a feature here, it is the interface:

1. **Onboarding by voice** - one spoken sentence builds the whole profile.
2. **Matching by voice** - "pehle wale se connect karo".
3. **Logging by voice** - hands-free, between sets, in Hindi number words ("chaalis kilo, das reps").

## Run it (no keys, no .env)

```bash
git clone https://github.com/Sachanh/gymsaathi.git
cd gymsaathi
docker compose up --build        # → http://localhost:3000
```

Needs Docker with Compose v2 (Docker Desktop, or Docker Engine + the compose plugin). The first build takes about a minute. Stop with `Ctrl+C`; `docker compose down -v` also wipes the saved data volume.

No API keys are needed. Open it in **Chrome / Edge** (Android or desktop) for the microphone; every voice action also has a text box right next to the mic, so it also works in any other browser.

Without Docker: `npm install && npm start` (Node ≥ 18) → http://localhost:3000.
Tests: `npm test` (44 tests). Curl smoke test against a running instance: `bash scripts/smoke.sh`.

> Live demo: see the link at the top. Profiles you create on the free host are reset when it restarts; the 22 seeded profiles are always there. To host your own copy see [docs/DEPLOY.md](docs/DEPLOY.md).

> Mic permission: browsers allow it on `localhost` or HTTPS. For a phone, open the app through an HTTPS tunnel/host.

## Accounts, profiles and the feed

GymSaathi has real accounts, editable profiles and a social feed where people share **photos, routines and logged workouts**. Tabs: **Feed, Match, Log, Profile**, with a floating orange mic that works from every screen.

It runs in one of two modes, chosen by environment variables. The UI is identical.

| | Local mode (default) | Supabase mode |
|---|---|---|
| Switch | no variables set | set **both** `SUPABASE_URL` and `SUPABASE_ANON_KEY` |
| Login | username + passcode (scrypt-hashed), one-tap **demo account** | **Google** (when enabled in your Supabase project) and **email magic link** |
| Data | JSON file in the `/data` docker volume | Postgres tables `profiles`, `posts`, `likes`, `follows`, `workout_logs`, `connections`, `user_state` with Row Level Security |
| Photos | files in `/data/uploads` | Storage bucket `media` (public read, owner-only write under `<userId>/`) |
| Needs secrets | **none**, `docker compose up` just works | only the public anon key. **No service-role key is used anywhere.** |

**Demo data vs real data.** In local mode a clearly labelled demo community (22 fictional profiles and 8 posts, each tagged "Demo") is shown by default so a fresh `docker compose up` is not empty. Set `DEMO_DATA=false` to start empty. In Supabase mode demo data is never shown, so the live app contains only real sign-ups. With few real users the Feed and Match tabs show friendly empty states with invite buttons (WhatsApp, share sheet, copy link).

In Supabase mode the server forwards the signed-in user's own JWT to Supabase, so Postgres RLS (not application code) decides who can write what. The schema and policies are in [`supabase/migrations`](supabase/migrations). Seeded demo profiles and posts live in code and are merged into the feed and matches in both modes.

Posts: a **photo** (resized in the browser before upload), a **routine** (one exercise per line, parsed by the same Hinglish parser, e.g. `bench press 4x10 60 kg`) or a **workout** built from what you logged today by voice. Captions and routines can be dictated.

### Turning on Supabase mode
1. Create a Supabase project and run the SQL in `supabase/migrations/` (or `supabase db push`).
2. Authentication > URL Configuration: Site URL = your app URL; add `https://<your-host>/**` and `http://localhost:3000/**` to Redirect URLs.
3. Email magic link works out of the box (the built-in mailer is rate-limited; add custom SMTP for real traffic).
4. Google: create an OAuth **Web** client in Google Cloud Console with authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret in Authentication > Providers > Google. The Google button appears automatically once the provider is enabled.
5. Run the app with `SUPABASE_URL` and `SUPABASE_ANON_KEY` set (see `.env.example`).

## First-run walkthrough
* **Intro tour:** five illustrated slides (voice onboarding, matching, hands-free logging, sharing, streaks) shown once before login. Swipe, tap Next, or Skip. Stored on the device.
* **Coach marks:** skippable spotlight tips the first time you open Feed, Match, Log, Profile and on the mic button. Stored per user (`user_state.data.walkthrough` in Supabase, the user record in local mode) through `GET/POST /api/walkthrough`.
* **Replay:** Profile > "Replay the walkthrough", or the top-right menu.
* **Profile completeness:** a ring on Profile lists what is missing (photo, bio, gym, area, budget) so real profiles end up complete.

## Visual assets and sources
The 3D-style illustrations in `public/img/*.webp` (dumbbell, kettlebell, microphone, trophy, flame, muscle figure, buddies, share phone) were **generated for this project** with an AI image generator, then background-cleaned and compressed to WebP (8 to 25 KB each, lazy-loaded). They are original artwork with no third-party stock or open-licence assets, so there is nothing to attribute. The seed posters in `public/seed/*.svg` are generated by us as well. Fonts: Poppins and Noto Sans Devanagari from Google Fonts (SIL Open Font License). `public/vendor/supabase.js` is `@supabase/supabase-js` (MIT).

## The core flow (all three steps work end-to-end)

### 1 · Voice onboarding → profile → spoken read-back → voice confirmation
Say (or type) any of:

| Utterance | Extracted |
|---|---|
| `Main naya hoon, Kanpur mein rehta hoon, weight loss chahiye, shaam ko 7 baje gym jaata hoon, budget 500 rupaye` | beginner · Kanpur · weight_loss · 19:00 · ₹500/month |
| `I'm experienced, 5 saal se gym, ₹200 per session coach kar sakta hoon` | experienced (5 yrs) · coach rate ₹200/session |
| `मैं नया हूँ, दिल्ली में रहता हूँ, वज़न घटाना है, सुबह 6 बजे, बजट पाँच सौ रुपये` | beginner · Delhi · weight_loss · 06:00 · ₹500/month |

Missing details are asked one at a time ("आप जिम किस समय जाते हैं?"; bare answers like "7" or "Delhi" work; "skip" works). The profile is **read back via TTS** and the user answers by voice:
`haan sahi hai` → saved · `nahi, budget 800 rupaye hai` → corrected and re-read · `nahi` → "what should I change?".

### 2 · Buddy / peer-coach matching
22 seeded, realistic (fictional) profiles across Kanpur, Lucknow, Gurugram, Delhi, Bengaluru, Mumbai, Pune, Jaipur. Beginners are matched with **peer coaches** they can afford and with **gym buddies**; coaches are matched with nearby **students** who can afford their rate. The top 3 are spoken:
> "1. Deepak Saxena, Kakadeo, Kanpur। पीयर कोच, ₹100 प्रति सेशन, शाम 7 बजे। आपके शहर में, वही समय, वही लक्ष्य। …"

Then say `pehle wale se connect karo` / `dusre wale se connect karo` / `connect me to Rohit` → a (mock) connection request + intro message is stored.

### 3 · Hands-free workout & meal logging
| Say | Logged |
|---|---|
| `bench press 40 kilo 10 reps` | Bench Press · 1×10 @ 40 kg |
| `squat 3 sets 12 reps 60 kg` | Squat · 3×12 @ 60 kg (volume 2160 kg) |
| `chaalis kilo bench press das reps` · `चालीस किलो बेंच प्रेस दस रेप्स` | same as the first line (Hindi number words, either script) |
| `aaj 2 roti dal khaya` | 2 roti + 1 katori dal · 270 kcal · 12 g protein |
| `5 km running 30 minutes` · `plank 2 minute` · `20 pushups` | cardio / timed / bodyweight |
| `mera streak dikhao` · `undo` | today's summary + streak · remove last entry |

Each log is confirmed by voice (TTS), shows in *Today's log*, updates the **streak** (consecutive days, IST), flags **personal records**, and ends with a motivational nudge (PR, 3-day, 7-day streak, low-protein, generic).

### Robustness
* **Unclear / low-confidence input** → "I did not catch that, say it again or type it" and the transcript is dropped into the text box for editing. If the browser's STT confidence is < 0.5, or the parse is ambiguous (`bench press 10 40`), the app **asks "sahi hai?" before saving**.
* **Incomplete input** (`bench press`) → asks for reps/weight instead of logging junk.
* **Hindi number words**: 0–99 in Roman and Devanagari + `sau/hazaar/dedh/dhai/saadhe`, and English number words ("twenty five").
* **Mixed languages**: Devanagari STT output is transliterated and parsed by the same rules as typed Hinglish; replies are Hindi (Devanagari, so hi-IN TTS pronounces them well) or English, based on how you speak / the language selector.
* No mic / no speech support / permission denied → clear message and the text box keeps working.

## Architecture

```
Browser (mobile-first SPA, no build)           Node 20 + Express                       JSON file (data/db.json)
┌───────────────────────────────┐   REST    ┌───────────────────────────────┐        ┌───────────────┐
│ Web Speech API  hi-IN / en-IN │──text────▶│ text.js      romanize (देवनागरी→Latin),│        │ users         │
│   SpeechRecognition (STT)     │           │              number words → digits      │        │ logs (workout,│
│ + text box fallback           │◀─speech───│ onboarding.js profile extraction + draft│◀──────▶│  meal, water) │
│ speechSynthesis (TTS)         │  + data   │ matcher.js   ranking (area/time/goal/₹)│        │ connections   │
│ Tabs: Feed Match Log Profile  │           │ workout.js   exercises, sets/reps/kg,  │        └───────────────┘
└───────────────────────────────┘           │              foods → kcal/protein       │
                                            │ i18n.js      hi/en sentences            │
                                            │ llm.js       OPTIONAL OpenAI/Groq assist│
                                            └───────────────────────────────┘
```

* **STT/TTS run in the browser** (Web Speech API) → zero server cost, zero keys.
* **Parsing is rule-based on the backend**: one pipeline (`prep()` = romanize → lowercase → numberize) feeds tolerant regexes, so "bench press", "बेंच प्रेस", "bench pres" and "bench presss" all work.
* **Matching score (0–100)** = 30 city/area + 20 time-slot + 20 goal + 20 budget fit + 10 rating (+4 for coach↔student pairs). A monthly budget is converted to a per-session ceiling assuming 3 sessions/month. Different-city candidates appear only if they offer **online** coaching.
* **Persistence**: atomic JSON file writes (`DATA_DIR`, a Docker volume in compose). Seed profiles live in code.
* **Optional LLM** (`OPENAI_API_KEY` or `GROQ_API_KEY`): only fills fields the rules couldn't extract (profile) or parses sentences the rules found nothing in (logs); output is validated; any error silently falls back to rules. Without a key the UI shows a subtle *"AI key not set · rules mode"* chip.

### API (JSON)
Accounts and feed: `GET /api/config` · `POST /api/auth/signup|login|demo|logout` (local mode) · `GET/PUT /api/me` · `POST /api/upload` (raw image) · `GET /api/feed?kind=` · `POST /api/posts` · `DELETE /api/posts/:id` · `POST /api/posts/:id/like` · `GET /api/profile/:id`. Send `Authorization: Bearer <token>` on authenticated calls.

Voice and logging: `GET /api/health` · `POST /api/onboarding` `{text, draft, stage:"collect|confirm", sttConfidence?, lang?}` · `GET /api/matches` · `POST /api/command` `{text, sttConfidence?}` (routes matches / connect / log / summary / undo) · `POST /api/connect` · `GET /api/log` · `DELETE /api/log/:id` · `POST /api/language` · `POST /api/parse` `{text, kind:"profile|log"}` (debug view of the parsers).

## Environment variables (all optional)

| Var | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` / `GROQ_API_KEY` | _unset_ | enable LLM assist (see `.env.example`; no real keys are committed) |
| `OPENAI_MODEL` / `GROQ_MODEL` | `gpt-4o-mini` / `llama-3.3-70b-versatile` | model override |
| `PORT` | `3000` | HTTP port |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | _unset_ | set both to use Supabase Auth, Postgres and Storage (see above) |
| `DATA_DIR` | `./data` (`/data` in Docker) | where `db.json` lives |
| `TZ_OFFSET_MIN` | `330` | day boundary for streaks (IST) |

## Repo layout
```
server/  app.js index.js auth.js assistant.js repo/(local,supabase).js seedposts.js text.js onboarding.js workout.js matcher.js i18n.js logbook.js store.js seed.js llm.js
public/  index.html css/style.css js/(main,login,talk,feed,match,log,profile,voice,state,ui,art,walk).js img/*.webp vendor/supabase.js seed/*.svg
supabase/migrations/  schema, RLS policies, storage bucket
test/    parsers.test.js api.test.js llm.test.js social.test.js
scripts/ smoke.sh      Dockerfile  docker-compose.yml  .env.example
```

## Limitations / next steps
* Web Speech API recognition is Chrome/Edge (and Android WebView) only and needs internet; Firefox/Safari fall back to typing.
* Time of day without "subah/shaam" (e.g. "7 baje") assumes evening for 4–9 and the read-back lets the user correct it.
* Food database is ~25 common Indian items with approximate nutrition; exercise list is ~22 common lifts.
* Connections are mocked (no real chat/payments yet). Next: UPI payment for coaching sessions, WhatsApp hand-off, more languages (Tamil, Marathi, Bengali via the same architecture), and an on-device Whisper option for offline use.

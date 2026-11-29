# GymSaathi 🏋️ — बोलो, ट्रेन करो

**Voice-first gym buddy + peer-coaching marketplace for India.**

**Live demo:** https://gymsaathi-3s9o.onrender.com (HTTPS, mic works in Chrome). It runs on a free Render instance that sleeps after 15 minutes idle, so the first load can take about a minute. Please wait for it to wake up.
Built for the *Scaler × Wispr Flow — "India Runs on Voice"* hackathon, Round 2.
Theme: **Livelihoods & small business** — experienced gym-goers earn ₹100–300 per session as *peer coaches*; beginners get cheap, local, human guidance in their own language.

## The problem

India has millions of first-time gym-goers (tier-2/3 cities especially) who quit within weeks: they don't know the exercises, can't afford ₹3,000+/month personal trainers, and every fitness app assumes English typing with both hands free. At the same time, thousands of experienced lifters could earn a side income coaching a neighbour.

Typing "bench press, 3 sets, 12 reps, 40 kg" between sets is impractical; *saying it* is natural. And people speak **Hindi, Hinglish and English mixed in the same sentence** — so voice is not a feature here, it is the interface:

1. **Onboarding by voice** — one spoken sentence builds the whole profile.
2. **Matching by voice** — "pehle wale se connect karo".
3. **Logging by voice** — hands-free, between sets, in Hindi number words ("chaalis kilo, das reps").

## Run it (no keys, no .env)

```bash
git clone https://github.com/Sachanh/gymsaathi.git
cd gymsaathi
docker compose up --build        # → http://localhost:3000
```

Needs Docker with Compose v2 (Docker Desktop, or Docker Engine + the compose plugin). The first build takes about a minute. Stop with `Ctrl+C`; `docker compose down -v` also wipes the saved data volume.

No API keys are needed. Open it in **Chrome / Edge** (Android or desktop) for the microphone; every voice action also has a text box right next to the mic, so it also works in any other browser.

Without Docker: `npm install && npm start` (Node ≥ 18) → http://localhost:3000.
Tests: `npm test` (24 tests). Curl smoke test against a running instance: `bash scripts/smoke.sh`.

> Live demo: see the link at the top. Profiles you create on the free host are reset when it restarts; the 22 seeded profiles are always there. To host your own copy see [docs/DEPLOY.md](docs/DEPLOY.md).

> Mic permission: browsers allow it on `localhost` or HTTPS. For a phone, open the app through an HTTPS tunnel/host.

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
│ Tabs: Baat · Matches · Log    │           │ workout.js   exercises, sets/reps/kg,  │        └───────────────┘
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
`GET /api/health` · `POST /api/onboarding` `{text, draft, stage:"collect|confirm", sttConfidence?, lang?}` · `GET /api/matches?userId` · `POST /api/command` `{userId, text, sttConfidence?}` (routes matches / connect / log / summary / undo) · `POST /api/connect` · `GET /api/log?userId` · `DELETE /api/log/:id?userId` · `POST /api/language` · `POST /api/parse` `{text, kind:"profile|log"}` (debug view of the parsers).

## Environment variables (all optional)

| Var | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` / `GROQ_API_KEY` | _unset_ | enable LLM assist (see `.env.example`; no real keys are committed) |
| `OPENAI_MODEL` / `GROQ_MODEL` | `gpt-4o-mini` / `llama-3.3-70b-versatile` | model override |
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `./data` (`/data` in Docker) | where `db.json` lives |
| `TZ_OFFSET_MIN` | `330` | day boundary for streaks (IST) |

## Repo layout
```
server/  app.js index.js text.js onboarding.js workout.js matcher.js i18n.js logbook.js store.js seed.js llm.js
public/  index.html style.css app.js
test/    parsers.test.js api.test.js llm.test.js
scripts/ smoke.sh      Dockerfile  docker-compose.yml  .env.example
```

## Limitations / next steps
* Web Speech API recognition is Chrome/Edge (and Android WebView) only and needs internet; Firefox/Safari fall back to typing.
* Time of day without "subah/shaam" (e.g. "7 baje") assumes evening for 4–9 and the read-back lets the user correct it.
* Food database is ~25 common Indian items with approximate nutrition; exercise list is ~22 common lifts.
* Connections are mocked (no real chat/payments yet). Next: UPI payment for coaching sessions, WhatsApp hand-off, more languages (Tamil, Marathi, Bengali via the same architecture), and an on-device Whisper option for offline use.

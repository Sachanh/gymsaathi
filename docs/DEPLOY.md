# Hosting GymSaathi publicly (free, HTTPS)

The browser microphone only works on HTTPS (or localhost), so a public copy needs a host that gives you a TLS URL. Every option below builds the repo's own `Dockerfile`; no API keys are needed.

## Option A: Render free web service (recommended, no card)

1. Sign up at https://render.com (GitHub, Google or email).
2. Dashboard > **New > Blueprint**, paste `https://github.com/Sachanh/gymsaathi` (public repos work without connecting GitHub), pick the branch that contains `render.yaml`, click **Deploy Blueprint**.
3. Wait for the Docker build (about 3 to 5 minutes). The URL is `https://gymsaathi.onrender.com` (or with a suffix if the name is taken).
4. Check `https://<url>/api/health` returns `{"ok":true,...}`.

CLI alternative: `render login`, then `render services create --repo https://github.com/Sachanh/gymsaathi ...` and `render deploys create <SERVICE_ID> --wait`.

Free-plan behaviour: sleeps after 15 idle minutes, wakes in about 1 minute; filesystem is ephemeral, so users created through the app disappear on sleep or restart (seed profiles live in code and always come back). 750 free hours per month covers one always-on service.

Optional keep-awake: set the repo Actions variable `LIVE_URL` so `.github/workflows/keepalive.yml` pings `/api/health` every 10 minutes.

## Option B: Google Cloud Run (card needed, fastest wake-up)

```bash
gcloud run deploy gymsaathi --source . --region asia-south1 \
  --allow-unauthenticated --port 3000 --max-instances 1 --memory 512Mi
```

Scales to zero, cold start of a few seconds, HTTPS on `*.run.app`. Free tier covers this app easily, but billing must be enabled on the project (card).

## Option C: Railway Free plan

Free plan has $1 usage credit per month and no card, services sleep when idle, and one 0.5 GB volume can be mounted at `/data` for persistence (set `RAILWAY_RUN_UID=0` so the volume is writable).

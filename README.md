# AutoStudio

Muse (or any MCP-capable agent) -> your MCP server on a free Cloudflare Worker -> a free GitHub Actions
workflow that renders a 2D animated POV video in parallel -> private upload to YouTube -> you approve -> publish.

```
Muse --MCP--> Cloudflare Worker --dispatch--> GitHub Actions
                 (KV job state)                 plan -> N parallel render jobs -> stitch -> YouTube (private)
                      ^------ status callbacks ----------------------------------------------'
```

## What is in the box

| Path | What it is |
|---|---|
| `worker/` | MCP server (Streamable HTTP, plain JSON-RPC, no dependencies). Tools: `plan_video`, `start_video`, `get_status`, `list_jobs`, `publish` |
| `.github/workflows/render.yml` | plan -> parallel render matrix -> stitch + private YouTube upload |
| `shared/` | Script/scene planner and timing helpers used by both the Worker and the workflow |
| `scripts/` | Voice (Piper), per-chunk render, stitching (FFmpeg), upload, YouTube token helper |
| `remotion/` | The animation: code-drawn character (blink, breathing, lip sync, gestures), 6 backgrounds with parallax, camera moves, captions, titles |
| `prompts/muse-instructions.md` | Paste into Muse so it behaves like your director |
| `examples/` | A sample script (with markers) and a sample spec |
| `tests/` | `npm test` runs 12 offline tests |

## Honest status (read this first)

Tested here, offline: the planner, timing, WAV/lip-sync envelope, the whole Worker (MCP handshake, auth, jobs,
callbacks, publish logic, with mocked GitHub/YouTube), and the plan -> render -> stitch glue using a stub renderer
(real FFmpeg, no Chrome). The Remotion code passes a syntax check and a type check against stub typings.

NOT tested (this sandbox had no internet): a real Remotion render, the real GitHub runner setup, Piper download
URLs, a real YouTube upload, Cloudflare deployment, and whether Muse's connector accepts this server. Expect to
fix a few small things on first run. Section 6 lists the likely ones.

Also: the character and backgrounds are simple code-drawn vector art. They give you real moving video from day one,
but they are a starting look, not Pixar-grade art. You can replace backgrounds with your own images (section 5).

## 1. Accounts (all free)

1. GitHub: use a separate account for this project. Create a **public** repo (free runners are unlimited on public repos) and push this folder.
2. Cloudflare account (Workers + KV free tier).
3. Google Cloud project with YouTube Data API v3 enabled.
4. YouTube channel. Muse account.

Make two random secrets (run `openssl rand -hex 24` twice, or use any password generator):
`MCP_TOKEN`, `CALLBACK_TOKEN`. (You will also create a GitHub token and a YouTube token below.)

## 2. YouTube authorisation (once)

1. Google Cloud Console -> APIs & Services -> OAuth consent screen. Choose External, add yourself as a test user,
   then **click "Publish app" (In production)**. Apps left in "Testing" have refresh tokens that expire after 7 days. An unverified personal app only shows a warning screen.
2. Credentials -> Create OAuth client ID -> type **Desktop app**. Copy the client ID and secret.
3. On your own computer: `YT_CLIENT_ID=... YT_CLIENT_SECRET=... node scripts/get-youtube-token.mjs`, open the link, approve, copy `YT_REFRESH_TOKEN`.

## 3. Deploy the Worker

```bash
cd worker && npm install
npx wrangler login
npx wrangler kv namespace create JOBS      # paste the id into wrangler.toml
# edit wrangler.toml: GITHUB_REPO = "yourname/autostudio"
npx wrangler secret put MCP_TOKEN
npx wrangler secret put CALLBACK_TOKEN
npx wrangler secret put GITHUB_TOKEN        # see below
npx wrangler secret put YT_CLIENT_ID
npx wrangler secret put YT_CLIENT_SECRET
npx wrangler secret put YT_REFRESH_TOKEN
npx wrangler deploy                          # prints https://autostudio.<you>.workers.dev
```

`GITHUB_TOKEN`: GitHub -> Settings -> Developer settings -> Fine-grained tokens -> only your repo ->
Repository permissions: **Actions: Read and write**. Nothing else.

## 4. GitHub repository secrets

Repo -> Settings -> Secrets and variables -> Actions. Add: `CALLBACK_URL` (the Worker URL, no trailing slash),
`CALLBACK_TOKEN` (same value as the Worker), `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.

## 5. Connect Muse and make the first video

1. In Muse, add a custom connector with the URL `https://<your-worker>/mcp` and the bearer token `MCP_TOKEN`.
   If the app has no field for a token, use `https://<your-worker>/mcp/<MCP_TOKEN>` (tokens in URLs can show up in logs; rotate it if shared).
2. Paste `prompts/muse-instructions.md` into the chat.
3. First run: a **draft**. Paste the `scenes` from `examples/sample-spec.json` into the chat and say: "Start this as a draft video."
   Watch the Actions tab. When it finishes, a private video appears on your channel and `get_status` gives the link.
4. Watch it. Then tell Muse "publish" (or "schedule for <time>").

Bringing your own script: send it as `script` (it is narrated verbatim). Markers: `[SCENE: Title]`, `[VISUAL: office, shock]`, `[PAUSE 2s]`.
Letting Muse write it: it sends `scenes`. Either way `plan_video` shows you the scene list first.

Customising: character colours -> `DEFAULT_PALETTE` in `remotion/src/Character.tsx`. Your own background art -> put images in
`remotion/public/backgrounds/` and set `backgroundImage: "backgrounds/yourfile.jpg"` on a scene. Music -> drop an mp3 into `assets/music/`
(use only music you have the right to use). Voice -> change `PIPER_VOICE_URL` in the workflow. Speed -> `PIPER_LENGTH_SCALE`.

Local preview: `cd remotion && npm install && npm run studio`. Tests: `npm test` (needs Node 20+ and ffmpeg).

## 6. Likely first-run problems

| Symptom | Fix |
|---|---|
| Piper download step 404s | Open the Piper releases / piper-voices pages and update the three URLs at the top of `render.yml` |
| Remotion cannot start Chrome | Check Remotion's "Linux dependencies" doc and add the missing apt package in `render.yml` |
| Stitch fails on concat | The script falls back to re-encoding automatically; check the log if both fail |
| `GitHub dispatch failed (404/403)` | Wrong `GITHUB_REPO`, or the token lacks Actions: Read and write |
| `YouTube secrets are missing` | Add the three `YT_*` repo secrets |
| Upload works but no thumbnail | Custom thumbnails need a verified YouTube channel (non-fatal) |
| Muse rejects the connector | Try the `/mcp/<token>` URL form; if it still fails, the app may require OAuth for connectors, which this server does not implement |
| Job stuck on "rendering" | Open the "Workflow run" link from `get_status` |

## 7. Limits and risks

- **Public repo = public code and workflow logs.** Never commit secrets, private scripts or assets you do not want visible. Secrets live in GitHub/Cloudflare secret stores only. Artifacts last 1 day.
- **GitHub's terms.** Actions is meant for building and testing software. Check GitHub's current Actions terms for rendering use; use a separate account.
- **Free tiers have caps** (parallel jobs, Cloudflare KV writes, YouTube API quota). Speed depends on how many jobs GitHub lets you run at once. Measure with a 1-minute draft first.
- **Timing is approximate.** Captions and beats are timed proportionally to the audio, and lip sync follows loudness, not phonemes. A Whisper pass for exact word timing is a good future upgrade.
- **YouTube policy.** Repetitive, template-like or low-originality videos can lose monetisation; AI personas giving health/finance/legal advice are restricted. Use your own scripts, angles and variety, vary backgrounds and scenes, and set YouTube's AI/altered-content disclosure where it applies (set `YT_SYNTHETIC_FLAG=1` in the workflow's upload step only if your API access supports `containsSyntheticMedia`).
- **Do not copy other creators' videos, scripts or characters.** Use references for structure only.
- **Remotion licence.** Free for individuals and small teams at the time of writing; check remotion.dev/license.
- Uploads default to `selfDeclaredMadeForKids: false`. Change it in `scripts/upload.mjs` if that is wrong for your content.

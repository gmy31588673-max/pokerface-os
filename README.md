# ♠ PokerFace OS

**A salary-negotiation game where your body is the tell.**

You negotiate against Mara Voss, VP of People. Your words matter — but so does
your pulse. The [Presage SmartSpectra SDK](https://smartspectra.presagetech.com)
measures pulse, breathing rate, HRV and facial expression from an ordinary
camera, in real time, on-device. Spike above your personal baseline, hold your
breath on a hard question, or leak a fear expression, and Mara notices: she
presses harder, calls your bluff, and squeezes the offer. Stay ice-cold and
your arguments land at full value.

Built for the **Presage SmartSpectra SDK Challenge: Round Two** (DEV,
Dec 9–27, 2026). Entering **Best Game or Interactive Experience** (and eligible
for Best Overall).

## How it plays

1. **Calibration (30s default, 15s option)** — "Mara is connecting." The SDK's natural signal
   warm-up becomes a baseline ritual: we learn *your* resting pulse/breathing,
   so tells are personal, not population averages.
2. **Five rounds** of negotiation. Each dialogue choice has a power value, but
   your live **Composure score** (0–100) scales it: composed delivery
   multiplies gains ×1.6, a tremor under strong words cuts them to ×0.25, and
   bluffing with a racing pulse gets called — offer drops.
3. **Live tells** — pulse spike vs baseline, breath-hold (<6/min), racing
   breathing, fear/surprise expression leak. Sustained low composure mid-round
   triggers Mara squeezing the offer in real time.
4. **Outcome** — final offer from ~$98k (read like a dashboard) to ~$152k
   (statue with a spreadsheet).

## Signal sources (three modes)

| Mode | What it does | Needs |
|---|---|---|
| 📷 **Live Camera** | `useCamera(CameraSelection.default)` — real Presage measurement | Free API key + consent |
| 🎞 **Recorded Video** | `useFile(path)` — measures a face video file | Free API key + video path |
| 🧪 **Simulated Demo** | Synthetic stress-wave signals, **banner-labeled in the UI at all times** | Nothing — judges can play instantly |

Simulated mode is a fallback for evaluation only; it is never presented as
Presage data. The real entry is the SDK integration, visible in
[`server.mjs`](server.mjs) and in the demo video.

## Run it

Requires Node ≥ 20. No dependencies beyond the SDK itself.

```bash
npm install

# Simulated demo (no key):
npm start
# → http://127.0.0.1:4173

# Live camera / recorded video:
# 1. Get a free key at https://physiology.presagetech.com/auth/register
#    (challenge participants: promo PRESAGEDEV26 = 2 months Premium)
SMARTSPECTRA_API_KEY=your-key npm start
SMARTSPECTRA_API_KEY=your-key SMARTSPECTRA_VIDEO=/path/to/face.mp4 npm start
```

Tests: `npm test` (metric-extraction unit tests, no key needed).

### Run in GitHub Codespaces (recommended for the demo)

The native SDK needs a direct connection to Presage for key authentication,
so a plain cloud dev environment works better than a proxied one.

1. **Code → Codespaces → Create codespace on main.** The devcontainer
   (Node 22, Debian bookworm) runs `npm install && npm test` and forwards
   port 4173.
2. **Add your key as a Codespaces secret** (never commit it):
   repo **Settings → Secrets and variables → Codespaces → New repository
   secret**, name exactly `SMARTSPECTRA_API_KEY`, value = your Presage key.
   Restart/rebuild the codespace so the secret is injected as an env var.
3. **Sample face video:** no face video is in this repo. Upload a clip you
   have the right to use as `sample-face.mp4` in the repo root (git-ignored)
   — see [`samples/README.md`](samples/README.md) for licensing guidance.
4. Run and open the forwarded port 4173:

   ```bash
   SMARTSPECTRA_VIDEO=$PWD/sample-face.mp4 npm start
   ```

   Pick **Recorded Video** in the UI; the HUD badge must read
   `RECORDED CLIP` with the SDK packet counter rising. Record that screen
   for the demo video, then delete `sample-face.mp4` from the codespace.

## How the SDK is used

`server.mjs` creates one `SmartSpectraSDK` per session with
`requestedMetrics: [...breathingMetrics, ...cardioMetrics, ...faceMetrics, ...edaMetrics]`
(pulse rate, arterial pressure trace, HRV, chest/abdomen breathing, breathing
rate, face landmarks, blinking, talking, expressions, EDA proxy trace) and
**`enableTelemetry: false`**. The `metrics` event buffer is decoded with
`decodeMetrics` from `@smartspectra/node-sdk/messages`;
[`metrics.mjs`](metrics.mjs) defensively extracts the latest pulse, breathing
rate, HRV (RMSSD/SDNN), expression (top-scored label) and pressure trace —
missing fields become `null`, never a crash. Normalized JSON streams to the
browser over Server-Sent Events; the browser never touches the camera.

Game logic (baseline-relative composure, tell detection, opponent state
machine) lives in [`public/app.js`](public/app.js), vanilla JS, no build step.

## Consent & data handling

- **Consent first:** live-camera mode shows an explicit consent modal
  explaining what is measured before any session starts. Stop ends the
  session immediately.
- **No frames stored:** camera/video frames are processed by the SDK locally
  and discarded. This app never records, saves, or uploads frames.
- **Derived numbers only:** bpm, breaths/min, HRV, expression label — held in
  browser memory for the session, never written to disk, no accounts, no
  analytics.
- **Telemetry off:** `enableTelemetry: false`. The SDK contacts Presage
  servers only to authenticate the API key / validate the subscription;
  measurement itself is on-device.
- **Insight is opt-in:** the post-game "SmartSpectra insight" button calls
  the SDK's `requestInsight` only when clicked during a live session; it is
  never sent automatically. Mara's dialogue is a hand-written state machine.
- **Not medical:** this is a game. No diagnosis, treatment, or health claims.
  Composure is a game score, not a clinical measure.
- Server binds to `127.0.0.1` only.

## Disclosure

AI-assisted development: this project was built with AI coding assistants
(concept brainstormed with Gemini; code written with Muse), as explicitly
allowed by the challenge rules. All code is in this repo; no third-party game
code was copied. SmartSpectra SDK © Presage Technologies, used under its
license.

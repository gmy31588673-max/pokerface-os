---
title: "PokerFace OS: a salary-negotiation game where your pulse is the tell"
published: false
tags: presagechallenge, gamedev, javascript, ai
---

<!-- DRAFT — fill placeholders before publishing. Tag #presagechallenge is required. -->

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

**PokerFace OS** — you negotiate a salary against Mara Voss, VP of People.
Your dialogue choices matter, but so does your body: the Presage SmartSpectra
SDK measures your pulse, breathing rate, HRV and facial expression from an
ordinary camera, in real time. Spike above your personal baseline, hold your
breath on a hard question, or leak a fear expression, and Mara notices — she
presses harder, calls your bluff, and squeezes the offer. Deliver the same
line ice-cold and it lands at full value.

Most biofeedback apps ask you to calm down. PokerFace OS makes physiological
regulation a *tactical* mechanic with real-world stakes: the exact skill you
need in an actual negotiation or interview.

**Prize categories:** Best Game or Interactive Experience (also eligible for
Best Overall Human-Sensing App).

## Demo

<!-- TODO: demo video link — must show LIVE Presage signals driving the game -->
🎥 Demo video: [TODO]

<!-- TODO: screenshots / GIF -->

## Code

<!-- TODO: replace with the public repo URL once created -->
💻 Repository: https://github.com/gmy31588673-max/pokerface-os

**Fastest judge path — GitHub Codespaces:** Code → Codespaces → Create
codespace (devcontainer installs deps and forwards port 4173). For real
signals, add a Codespaces secret named `SMARTSPECTRA_API_KEY` with your free
Presage key, upload a face clip you have the right to use as
`sample-face.mp4` (git-ignored, see `samples/README.md`), then run
`SMARTSPECTRA_VIDEO=$PWD/sample-face.mp4 npm start` and pick Recorded Video.
No key handy? Simulated Demo plays instantly and is banner-labeled as such.

Run it (Node ≥ 20, no deps beyond the SDK):

```bash
npm install
npm start                                    # simulated demo, no key needed
SMARTSPECTRA_API_KEY=your-key npm start      # live camera
SMARTSPECTRA_API_KEY=your-key SMARTSPECTRA_VIDEO=face.mp4 npm start
```

Free API key: https://physiology.presagetech.com/auth/register
(challenge promo `PRESAGEDEV26` = 2 months Premium).

Three signal modes: **Live Camera** (`useCamera`), **Recorded Video**
(`useFile`), and a clearly banner-labeled **Simulated Demo** with synthetic
signals so judges can play instantly with no key or camera. Simulated mode is
never presented as Presage data.

## How It Responds to Human Signals

- **30s baseline calibration** (15s option) ("Mara is connecting…") turns SDK warm-up into
  a ritual and makes tells personal: a spike is measured against *your*
  resting pulse, not a population average.
- **Composure score (0–100)** fuses pulse-vs-baseline, breath-hold detection
  (<6 breaths/min), racing breathing, HRV (RMSSD) drop, and fear/surprise
  expression leaks.
- **The body votes on every line:** composed delivery multiplies a strong
  argument ×1.6; the same words with a tremor land at ×0.25; bluffing about a
  competing offer with a racing pulse gets *called* — the offer drops.
- **Tell interrupts:** sustained low composure mid-round and Mara squeezes
  the offer live, with a coaching hint ("Breathe. Slowly. She can see it
  work.").
- **Post-game biometric debrief:** your pulse/composure timeline across the
  negotiation, so the game doubles as practice feedback.

## How I Used the SmartSpectra SDK

Node server (`server.mjs`) creates one `SmartSpectraSDK` per session:

```js
import { SmartSpectraSDK, CameraSelection, breathingMetrics, cardioMetrics, faceMetrics, edaMetrics }
  from '@smartspectra/node-sdk';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';

const sdk = new SmartSpectraSDK({
  apiKey: process.env.SMARTSPECTRA_API_KEY,
  requestedMetrics: [...breathingMetrics, ...cardioMetrics, ...faceMetrics, ...edaMetrics],
  enableTelemetry: false,
});
sdk.on('metrics', buf => streamToBrowser(extractMetrics(decodeMetrics(buf))));
sdk.useCamera(CameraSelection.default, { width: 1280, height: 720 }); // or useFile(path)
sdk.start();
```

`metrics.mjs` defensively extracts latest pulse / breathing / HRV / top
expression / pressure trace (missing fields → `null`). Normalized JSON streams
to a vanilla-JS frontend over Server-Sent Events; the browser never touches
the camera. `validationStatus` hints surface in the HUD ("face not centered",
"too dark", …). Zero dependencies beyond the SDK; no build step.

## Consent and Data Handling

- **Explicit consent modal** before the camera opens, explaining what is
  measured; Stop ends the session immediately.
- **Frames are never stored, recorded, or uploaded by this app.** The SDK
  processes them on-device and they are discarded.
- Only derived numbers (bpm, breaths/min, HRV, expression label) reach the
  page, held in memory for the session — nothing written to disk, no
  accounts, no analytics.
- **SDK telemetry disabled** (`enableTelemetry: false`). The SDK contacts
  Presage servers only to authenticate the API key / validate subscription.
- **Insight is opt-in only:** the SDK's `requestInsight` runs solely when the
  player clicks the post-game insight button in a live session. Mara is a
  hand-written state machine. Server binds `127.0.0.1` only.
- **Not a medical device.** No diagnosis or health claims; composure is a
  game score.

## Disclosure

AI-assisted development, as allowed by the rules: concept brainstormed with
Gemini, code written with Muse. No third-party game code copied.

## What's Next

Speech input (say your line, watch your voice shake), more scenarios
(thesis defense, hostage-negotiator parody), and a two-player mode where both
pulses are on the table.

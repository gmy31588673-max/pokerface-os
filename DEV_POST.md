---
title: "PokerFace OS: Negotiate a $150k Salary Without Letting Your Pulse Betray Your Bluff"
published: false
tags: presagechallenge, gamedev, javascript, node
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

Every salary-negotiation guide tells you *what* to say: *"Another company is circling."* *"I need $150k to move."*
None of them check what your body is broadcasting right after you say it.

**PokerFace OS** turns your camera into a live negotiation table across from **Mara Voss, VP of People**. Across five rounds of high-stakes compensation bargaining, your dialogue tactics carry base leverage — but the **Presage SmartSpectra SDK** (`@smartspectra/node-sdk` v3.5.0) measures your physiological signals in real time and gives your body a vote on every line:

- **Personal Baseline Ritual ("Mara is connecting…"):** A 30-second SmartSpectra warm-up learns *your* resting pulse and breathing baseline before Round 1, so tells are scored against you — not a generic population average.
- **Cold-Blooded Multipliers vs. Tremor Penalties:** Deliver a strong anchor while keeping your **Composure Score (0–100)** at `75+`, and your gain multiplies by **×1.6**. Deliver the exact same words while rattled (`< 35` composure), and it lands at **×0.25**.
- **Physical Bluff-Lock & Live Interrupts:** Hold your breath (`< 6 breaths/min`) on a tough question and bluff options physically lock on screen until you exhale slowly. Spike your pulse above baseline mid-round or bluff under physiological strain, and Mara calls your bluff immediately — slashing **$1,500 to $4,500** off the live offer.
- **Post-Game Biometric Debrief:** At the end of Round 5, an inline SVG chart maps your pulse trajectory against your composure curve across the entire negotiation.

Most biofeedback apps ask you to calm down in a quiet room. **PokerFace OS** turns physiological self-regulation into an **active tactical mechanic under pressure**.

## Demo

<!-- TODO: Replace with your 60-90s demo video URL (YouTube / Loom / direct MP4) before setting published: true -->
🎥 **Live SDK Demo Video:** https://github.com/gmy31588673-max/pokerface-os/releases/download/v1.0/demo.mp4

<!-- TODO: Optional — add 1-2 screenshots of the negotiation HUD + Biometric Debrief chart -->

## Code

💻 **Public Repository:** https://github.com/gmy31588673-max/pokerface-os

Zero runtime dependencies beyond `@smartspectra/node-sdk` (`^3.5.0`) — pure Node.js ES modules (`server.mjs`, `metrics.mjs`, `smoke.mjs`) streaming over Server-Sent Events to a zero-build vanilla JS frontend (`public/app.js`).

### Quick Start (Local or GitHub Codespaces)

Requires **Node.js ≥ 20** (Linux x64/ARM64 with glibc ≥ 2.35, macOS Apple Silicon, or Windows x64).

```bash
git clone [https://github.com/gmy31588673-max/pokerface-os.git](https://github.com/gmy31588673-max/pokerface-os.git)
cd pokerface-os
npm install
npm test
```

Three clearly separated signal modes are built in so judges can verify both instant gameplay and live SmartSpectra processing:

```bash
# 1. Instant Simulated Demo (no API key or camera needed — permanently banner-labeled as synthetic):
npm start
# -> Open [http://127.0.0.1:4173](http://127.0.0.1:4173)

# 2. Live Webcam Mode (real Presage on-device sensing via CameraSelection.default + explicit consent gate):
SMARTSPECTRA_API_KEY=your_key npm start

# 3. Recorded Video Mode (headless/Codespaces verification via sdk.useFile with 30fps pacing):
SMARTSPECTRA_API_KEY=your_key SMARTSPECTRA_VIDEO=/path/to/sample-face.mp4 npm start

# Optional: enable facial expression tells when running with a GPU or Mesa lavapipe Vulkan driver:
SMARTSPECTRA_ENABLE_FACE=1 SMARTSPECTRA_API_KEY=your_key npm start

# Headless CLI smoke verification:
SMARTSPECTRA_API_KEY=your_key SMARTSPECTRA_VIDEO=/path/to/sample-face.mp4 node smoke.mjs
```

Need a free key? Register at [physiology.presagetech.com](https://physiology.presagetech.com/auth/register).

## How It Responds to Human Signals

1. **Pulse Rate (`cardio.pulseRate`)**: Compared continuously against your calibrated baseline. Rising `+10 bpm` over baseline triggers an unprompted mid-round squeeze from Mara (`-$2,000`); bluffing while composure is degraded (`< 45`) triggers a `-$4,500` bluff-call penalty.
2. **Breathing Rate (`breathing.rate`) & Chest Waveform (`breathing.upperTrace`)**: Holding your breath (`< 6 breaths/min`) triggers a **hesitation tell** (`-22` composure) and disables `data-bluff` dialogue choices until slow exhalation restores your rate (`>= 8/min`). Racing respiration above baseline degrades composure, while the ~20 Hz chest/pressure trace drives the live gold oscilloscope in the HUD.
3. **Heart Rate Variability (`cardio.hrv` — RMSSD / SDNN)**: Drops below your calibrated RMSSD baseline contribute to sustained autonomic strain, pushing Mara's state machine from `😐 can't get a read on you` to `🤨 watching you closely` to `😏 she smells blood — pressing harder` (paired with an optional Web Audio low-frequency tension drone).
4. **Optional Facial Expressions (`face.expression`) & Live Validation Coaching (`validationStatus`)**: When `SMARTSPECTRA_ENABLE_FACE=1` is active on GPU/Vulkan hosts, high-confidence `fear` or `surprise` leaks register as visible tells; meanwhile, SmartSpectra's `validationStatus` codes (`kTooDark`, `kChestNotVisible`, `kFaceNotCentered`, etc.) surface live framing hints in the HUD.

## How I Used the SmartSpectra SDK

`server.mjs` manages one `SmartSpectraSDK` lifecycle per session, decoding binary protobuf packets via `@smartspectra/node-sdk/messages` (`decodeMetrics`) and streaming normalized JSON over SSE (`/api/events`):

- **Sparse Packet Sample-and-Hold (`createMetricsLatch` in `metrics.mjs`)**: At ~30 fps, SmartSpectra emits ~20–30 `metrics` packets per second, where high-frequency waveform traces (`breathing.upperTrace` / `cardio.arterialPressureTrace`) update almost every packet while windowed physiological rates (`cardio.pulseRate` at ~0.3 Hz, `breathing.rate` at ~0.2 Hz) arrive sparsely as non-empty arrays. Naive per-packet extraction overwrites valid BPM readings with `null` 50 ms later. `createMetricsLatch()` atomically latches each rate with its `confidence` and `stable` flags (normalizing omitted `protobufjs` default values) and expires stale readings cleanly if tracking drops.
- **Headless / CPU-Resilient Metric Tiers & Seamless Clip Replay**: On headless cloud containers (such as GitHub Codespaces without a physical GPU), requesting Vulkan-bound expression models without a Vulkan ICD causes pipeline error `8` (`kProcessingFailed`). `server.mjs` defaults to the rock-solid `[...breathingMetrics, ...cardioMetrics]` bundle — verified in headless Codespaces smoke runs (`1,018` live SDK packets, `82.9 bpm` at `81%` confidence) — with opt-in `faceMetrics` and automatic tier downgrade on error `8`/`14`, plus seamless `useFile(..., { interframeDelayMs: 33 })` replay across `ProcessingStatus.kIdle` transitions so shorter test clips can sustain a full 5-round session without dropping the latched baseline.

## Challenges I Ran Into

- **Root vs. `/messages` Protobuf Decoder**: Importing `decodeMetrics` from the root `@smartspectra/node-sdk` entry point returns the raw `Buffer` unless `setMetricsClass()` is registered first; switching to `@smartspectra/node-sdk/messages` unlocked direct `presage.smartspectra.Metrics` decoding.
- **Headless Container Vulkan & Framing Constraints**: Running inside a GPU-less Debian Bookworm container surfaced two real-world lessons: (1) pacing `useFile` with `{ interframeDelayMs: 33 }` is essential so remote physiology model delivery completes before end-of-file, and (2) tight face-only stock clips readily yield high-confidence rPPG pulse (`82.9 bpm`, `conf 81`) while `breathing.rate` strictly requires stationary framing with the **upper chest/shoulders visible** for a ~30-second window.

## Consent and Data Handling

- **Explicit Camera Consent & Instant Kill-Switch:** Live camera mode never starts automatically; clicking **Start** opens a dedicated consent modal explaining what signals are measured before `sdk.start()` can run. Pressing **Stop** or the global **`Escape`** key immediately invokes `sdk.stopAsync()` and `sdk.destroy()`.
- **Zero Frame or Biometric Persistence:** Camera and video frames are processed locally in memory by the native SmartSpectra runtime and discarded immediately. PokerFace OS never records, writes to disk, or uploads raw video, images, or vital-sign logs. Session numbers live only in volatile memory until the tab closes or `Stop` is pressed, and the local server binds strictly to `127.0.0.1`.
- **SDK Network Traffic & Telemetry Off:** `enableTelemetry: false` is explicitly set on every `SmartSpectraSDK` instance so optional aggregate session/readiness telemetry is disabled. Over the network, the SDK communicates with Presage servers over TLS solely for required API-key authentication/entitlement checks and first-run remote physiology model delivery (plus on-demand `sdk.requestInsight()` **only** if the player explicitly clicks the post-game *SmartSpectra Insight* button during a live session; Mara's dialogue itself is a deterministic local state machine).
- **Honest Simulation Fallback & Non-Medical Scope:** Simulated Demo mode exists strictly so judges without an API key or webcam can test gameplay mechanics immediately; it is permanently banner-labeled `● SIMULATED DEMO — synthetic, not Presage` and never presented as SDK output. PokerFace OS is a game, not a medical device, and makes no diagnostic, clinical, or health claims.

## Prize Categories

- **Best Game or Interactive Experience** (primary category — live physiological signals directly govern dialogue multipliers, bluff locks, mid-round opponent interrupts, and post-game debriefs).
- Also eligible for **Best Overall Human-Sensing App**.

## Disclosure

Built by an individual participant using AI coding assistance as permitted by the contest rules (concept brainstormed with Gemini; implementation assisted by Muse & Gemini). All application and game logic in this repository is original; `@smartspectra/node-sdk` is proprietary to Presage Technologies and used under its license.

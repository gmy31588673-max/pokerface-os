# Sample face video (bring your own, licensed only)

No face video is committed to this repository, and none should be.

For the recorded-video mode / demo recording you need a 60-90s clip:
frontal face, head-and-shoulders filling the frame, even light, first ~30s
still (baseline), then visible breathing / expression change.

Use only video you have the right to use:
- your own recording (only if you are happy for it to appear in the demo), or
- a stock clip whose license you have checked on the source page
  (e.g. Pexels / Pixabay license pages — verify the specific clip), or
- a research dataset (e.g. UBFC-rPPG, PURE) **only** if its terms allow your
  use — most are research-only and require an agreement, so check first.

Do not download random "face video" samples of unclear provenance.

Upload the file into the Codespace as `sample-face.mp4` in the repo root
(it is git-ignored via `*.mp4`), then:

```bash
SMARTSPECTRA_VIDEO=$PWD/sample-face.mp4 npm start
```

Delete the upload from the Codespace when the demo is recorded.

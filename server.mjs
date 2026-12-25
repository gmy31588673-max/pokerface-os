// PokerFace OS — salary-negotiation game driven by live SmartSpectra signals.
// Zero dependencies beyond @smartspectra/node-sdk. SSE for signal streaming.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractMetrics, createMetricsLatch } from './metrics.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const API_KEY = process.env.SMARTSPECTRA_API_KEY || '';
const VIDEO_PATH = process.env.SMARTSPECTRA_VIDEO || process.argv.find(a => a.startsWith('--video='))?.slice(8) || '';

const clients = new Set();
let session = null; // { mode, sdk?, timer? }
let lastStatus = { state:'idle', message:'No session. Pick a mode and press Start.', mode:null };

function broadcast(event, data) {
  const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) { try { res.write(line); } catch {} }
}
function status(state, message, mode = session?.mode || null) {
  lastStatus = { state, message, mode, hasKey: !!API_KEY, hasVideo: !!VIDEO_PATH };
  broadcast('status', { ...lastStatus, ts: Date.now() });
}

async function stopSession(reason = 'stopped') {
  if (!session) return;
  const s = session; session = null;
  if (s.timer) clearInterval(s.timer);
  if (s.sdk) {
    try { await s.sdk.stopAsync(); } catch {}
    try { await s.sdk.destroy(); } catch {}
  }
  status('idle', `Session ${reason}.`, s.mode);
}

function startSimulated() {
  // Clearly-labeled synthetic signals so judges can play with no key/camera.
  // NOT Presage data — the UI banners this mode at all times.
  let t = 0, stress = 0.25;
  const timer = setInterval(() => {
    t += 0.2;
    // Stress waves: calm -> pressure spike -> recovery, so tells actually fire.
    const phase = (t % 45) / 45;
    const target = phase < 0.35 ? 0.2 : phase < 0.55 ? 0.9 : phase < 0.8 ? 0.45 : 0.15;
    stress += (target - stress) * 0.04;
    const wob = Math.sin(t * 1.7) * 1.5 + Math.sin(t * 4.3) * 0.6;
    const pulse = 68 + stress * 34 + wob;
    const breathing = stress > 0.75 && phase > 0.48 && phase < 0.56
      ? 3.5 // breath-hold tell
      : 13 + stress * 7 + Math.sin(t * 0.9) * 0.8;
    broadcast('metrics', {
      source: 'simulated',
      pulse: +pulse.toFixed(1), pulseConfidence: 92, pulseStable: true,
      breathing: +breathing.toFixed(1), breathingConfidence: 88, breathingStable: true,
      hrvRmssd: +(52 - stress * 30).toFixed(1), hrvSdnn: +(64 - stress * 34).toFixed(1), hrvConfidence: 85,
      expression: stress > 0.7 ? 'fear' : stress > 0.45 ? 'surprise' : 'neutral',
      expressionConfidence: 70 + stress * 25,
      eda: +(0.4 + stress * 1.8).toFixed(2), edaStable: true,
      trace: Math.sin(t * pulse / 60 * Math.PI * 2),
      ts: Date.now(),
    });
  }, 200);
  session = { mode: 'simulated', timer };
  status('running', 'Simulated demo running — synthetic signals, NOT Presage measurement.');
}

async function startSdk(mode) {
  if (!API_KEY) {
    status('error', 'No SMARTSPECTRA_API_KEY set. Get a free key at physiology.presagetech.com, then run: SMARTSPECTRA_API_KEY=your-key npm start — or use Simulated Demo.', mode);
    return;
  }
  if (mode === 'file' && !VIDEO_PATH) {
    status('error', 'Recorded-video mode needs a video: SMARTSPECTRA_VIDEO=/path/to/face.mp4 npm start', mode);
    return;
  }
  if (mode === 'file' && !fs.existsSync(VIDEO_PATH)) {
    status('error', `Video file not found: ${VIDEO_PATH}`, mode);
    return;
  }
  let sdkMod, decode;
  try {
    sdkMod = await import('@smartspectra/node-sdk');
    ({ decodeMetrics: decode } = await import('@smartspectra/node-sdk/messages'));
  } catch (e) {
    status('error', `Could not load @smartspectra/node-sdk: ${e.message}. Run npm install.`, mode);
    return;
  }
  const { SmartSpectraSDK, CameraSelection, breathingMetrics, cardioMetrics, faceMetrics, edaMetrics } = sdkMod;
  let sdk;
  try {
    sdk = new SmartSpectraSDK({
      apiKey: API_KEY,
      requestedMetrics: [...breathingMetrics, ...cardioMetrics],
      enableTelemetry: false,
    });
  } catch (e) {
    status('error', `SDK init failed: ${e.message}`, mode);
    return;
  }
  session = { mode, sdk };
  const latch = createMetricsLatch();
  sdk.on('metrics', (buf) => {
    let decoded;
    try { decoded = decode(buf); } catch { return; }
    broadcast('metrics', { source: mode === 'camera' ? 'presage-camera' : 'presage-file', ...latch(decoded), ts: Date.now() });
  });
  sdk.on('validationStatus', (code, _ts, hint) => broadcast('validation', { code, hint: hint || '' }));
  // requestInsight() exists in SDK 3.5.0 (js/index.d.ts); response arrives
  // via 'insight' (buf, requestId). No public Insight decoder is exported
  // from /messages, so surface text/JSON if parseable, else byte count.
  sdk.on('insight', (buf, requestId) => {
    let text = null;
    try { const s = Buffer.from(buf).toString('utf8'); if (/^[\x20-\x7e\s]+$/.test(s)) text = s.slice(0, 2000); } catch {}
    broadcast('insight', { requestId, text, bytes: buf?.length ?? 0 });
  });
  sdk.on('processingStatus', (s) => broadcast('processing', { status: s }));
  sdk.on('error', (code, message, retryable) => {
    if (!retryable) status('error', `SmartSpectra error ${code}: ${message}`, mode); else console.error('retryable sdk error', code, message);
  });
  try {
    if (mode === 'camera') sdk.useCamera(CameraSelection.default, { width: 1280, height: 720 });
    else sdk.useFile(VIDEO_PATH, { interframeDelayMs: 33 });
    sdk.start();
    status('running', mode === 'camera'
      ? 'Live camera session started. Signals take ~10–15s to stabilize — calibration covers this.'
      : `Measuring recorded video: ${path.basename(VIDEO_PATH)}`);
  } catch (e) {
    const hint = e.code === 2 ? ' (authentication failed — check SMARTSPECTRA_API_KEY)'
      : e.code === 7 ? ' (input unavailable — camera busy/missing, or video unreadable)' : '';
    status('error', `Could not start ${mode} session: ${e.message}${hint}`, mode);
    session = null;
    try { await sdk.destroy(); } catch {}
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(`event: status\ndata: ${JSON.stringify(lastStatus)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/api/start' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      let mode = 'simulated';
      try { mode = JSON.parse(body || '{}').mode || mode; } catch {}
      await stopSession('replaced');
      if (mode === 'simulated') startSimulated();
      else if (mode === 'camera' || mode === 'file') await startSdk(mode);
      else status('error', `Unknown mode: ${mode}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode, hasKey: !!API_KEY, hasVideo: !!VIDEO_PATH }));
    });
    return;
  }
  if (url.pathname === '/api/stop' && req.method === 'POST') {
    await stopSession('stopped by user');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }
  if (url.pathname === '/api/insight' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      let prompt = 'In one sentence, how composed does this person seem from their measured signals?';
      try { prompt = JSON.parse(body || '{}').prompt || prompt; } catch {}
      if (!session?.sdk || typeof session.sdk.requestInsight !== 'function') {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'No live SDK session — insight needs camera/file mode.' }));
        return;
      }
      try {
        const requestId = session.sdk.requestInsight(String(prompt).slice(0, 500));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, requestId }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, mode: session?.mode || null, hasKey: !!API_KEY, hasVideo: !!VIDEO_PATH }));
    return;
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(ROOT, 'public', file);
  if (!full.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`PokerFace OS → http://127.0.0.1:${PORT}`);
  console.log(`API key: ${API_KEY ? 'set' : 'NOT set (simulated demo still works)'} · Video: ${VIDEO_PATH || 'not set'}`);
});
process.on('SIGINT', async () => { await stopSession('shutdown'); process.exit(0); });

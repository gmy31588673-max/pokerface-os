// Smoke test: does SmartSpectra emit metric packets for a recorded face clip?
// Usage: SMARTSPECTRA_API_KEY=... SMARTSPECTRA_VIDEO=/path/sample-face.mp4 node smoke.mjs
// Prints packet count and first decoded pulse/breathing values. No frames stored.
import fs from 'node:fs';
import { extractMetrics } from './metrics.mjs';

const API_KEY = process.env.SMARTSPECTRA_API_KEY || '';
const VIDEO = process.env.SMARTSPECTRA_VIDEO || process.argv[2] || '';
if (!API_KEY) { console.error('FAIL no SMARTSPECTRA_API_KEY'); process.exit(2); }
if (!VIDEO || !fs.existsSync(VIDEO)) { console.error('FAIL video not found:', VIDEO); process.exit(2); }

const { SmartSpectraSDK, breathingMetrics, cardioMetrics, faceMetrics, edaMetrics } =
  await import('@smartspectra/node-sdk');
const { decodeMetrics } = await import('@smartspectra/node-sdk/messages');

const sdk = new SmartSpectraSDK({
  apiKey: API_KEY,
  requestedMetrics: [...breathingMetrics, ...cardioMetrics, ...faceMetrics, ...(edaMetrics || [])],
  enableTelemetry: false,
});
let packets = 0, first = null, last = null;
sdk.on('metrics', (buf) => {
  packets++;
  try {
    const decoded = decodeMetrics(buf);
    if (packets <= 3 || packets % 30 === 0) console.log('raw keys', Object.keys(decoded || {}), JSON.stringify(decoded).slice(0, 800));
    const m = extractMetrics(decoded);
    if (!first && (m.pulse || m.breathing)) first = m;
    last = m;
    if (packets % 30 === 0) console.log(`packets=${packets} pulse=${m.pulse} breathing=${m.breathing} expr=${m.expression}`);
  } catch {}
});
sdk.on('validationStatus', (code, _ts, hint) => console.log('validation', code, hint || ''));
sdk.on('error', (code, message, retryable) => console.error('SDK error', code, message, retryable ? '(retryable)' : ''));

sdk.useFile(VIDEO, { interframeDelayMs: 33 });
sdk.start();
console.log('smoke test running 35s on', VIDEO);
await new Promise(r => setTimeout(r, 35000));
try { await sdk.stopAsync(); } catch {}
try { await sdk.destroy(); } catch {}
console.log(JSON.stringify({ packets, first, last }, null, 2));
console.log(packets > 0 ? 'PASS packets emitted' : 'FAIL zero packets');
process.exit(packets > 0 ? 0 : 1);

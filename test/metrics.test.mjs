import assert from 'node:assert';
import { extractMetrics } from '../metrics.mjs';

// Realistic decoded shape per SDK 3.5.0 generated.d.ts
const m = extractMetrics({
  breathing: { rate: [{ value: 12, confidence: 80, stable: true }, { value: 15.5, confidence: 90, stable: true }] },
  cardio: {
    pulseRate: [{ value: 71, confidence: 95, stable: true }],
    arterialPressureTrace: [{ value: 0.42, confidence: 90 }],
    hrv: [{ rmssd: 48.2, sdnn: 61.0, meanNn: 830, confidence: 88, stable: true }],
  },
  eda: { trace: [{ value: 1.25, stable: true }] },
  face: { expression: [{ stable: true, scores: [
    { type: 6, confidence: 30 }, { type: 4, confidence: 62.5 }, { type: 5, confidence: 7.5 },
  ] }] },
});
assert.equal(m.pulse, 71);
assert.equal(m.breathing, 15.5); // latest wins
assert.equal(m.hrvRmssd, 48.2);
assert.equal(m.expression, 'fear');
assert.equal(m.expressionConfidence, 62.5);
assert.equal(m.trace, 0.42);
assert.equal(m.eda, 1.25);

// Empty / garbage payloads -> all null, never throws
for (const bad of [null, undefined, {}, Buffer.from([1, 2]), { cardio: { pulseRate: 'x' } }, { face: { expression: [{ scores: [] }] } }]) {
  const r = extractMetrics(bad);
  assert.equal(r.pulse, null);
  assert.equal(r.expression, null);
}
// NaN values become null
assert.equal(extractMetrics({ cardio: { pulseRate: [{ value: NaN }] } }).pulse, null);
console.log('metrics.test.mjs: all assertions passed');

// Defensive extraction from a decoded SmartSpectra Metrics payload.
// Shape (SDK 3.5.0 generated.d.ts):
//   metrics.breathing.rate[]        MeasurementWithConfidence {value, confidence, stable}
//   metrics.cardio.pulseRate[]      MeasurementWithConfidence
//   metrics.cardio.hrv[]            {rmssd, meanNn, sdnn, baevsky, confidence, stable}
//   metrics.cardio.arterialPressureTrace[] MeasurementWithConfidence
//   metrics.face.expression[]       {stable, scores:[{type, confidence}]}
//   metrics.face.blinking / talking DetectionStatus-ish arrays
// Anything missing / non-finite becomes null — never throws.

const EXPRESSIONS = ['unspecified','angry','contempt','disgust','fear','happy','neutral','sad','surprise'];

function num(v) {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
function last(arr) {
  return Array.isArray(arr) && arr.length ? arr[arr.length - 1] : null;
}
function meas(arr) {
  const m = last(arr);
  if (!m || typeof m !== 'object') return { value: null, confidence: null, stable: null };
  return { value: num(m.value), confidence: num(m.confidence), stable: typeof m.stable === 'boolean' ? m.stable : null };
}

export function extractMetrics(m) {
  const out = {
    pulse: null, pulseConfidence: null, pulseStable: null,
    breathing: null, breathingConfidence: null, breathingStable: null,
    hrvRmssd: null, hrvSdnn: null, hrvConfidence: null,
    expression: null, expressionConfidence: null,
    trace: null, eda: null, edaStable: null,
  };
  try {
    if (!m || typeof m !== 'object' || Buffer.isBuffer(m)) return out;
    const p = meas(m.cardio?.pulseRate);
    out.pulse = p.value; out.pulseConfidence = p.confidence; out.pulseStable = p.stable;
    const b = meas(m.breathing?.rate);
    out.breathing = b.value; out.breathingConfidence = b.confidence; out.breathingStable = b.stable;
    const h = last(m.cardio?.hrv);
    if (h && typeof h === 'object') {
      out.hrvRmssd = num(h.rmssd); out.hrvSdnn = num(h.sdnn); out.hrvConfidence = num(h.confidence);
    }
    const t = meas(m.cardio?.arterialPressureTrace);
    out.trace = t.value;
    // EDA Proxy trace (edaMetrics / MetricType.EDA_TRACE=10); first result
    // needs >35s of processing per generated.d.ts.
    const eda = meas(m.eda?.trace);
    out.eda = eda.value; out.edaStable = eda.stable;
    const e = last(m.face?.expression);
    if (e && Array.isArray(e.scores) && e.scores.length) {
      let best = null;
      for (const s of e.scores) {
        const c = num(s?.confidence);
        if (c !== null && (best === null || c > best.confidence)) {
          best = { type: s.type, confidence: c };
        }
      }
      if (best) {
        out.expression = typeof best.type === 'number'
          ? (EXPRESSIONS[best.type] ?? null)
          : String(best.type).toLowerCase();
        out.expressionConfidence = best.confidence;
      }
    }
  } catch { /* return whatever we have */ }
  return out;
}

export function createMetricsLatch() {
  const held = { pulse:null,pulseConfidence:null,pulseStable:null,breathing:null,breathingConfidence:null,breathingStable:null,hrvRmssd:null,hrvSdnn:null,hrvConfidence:null,expression:null,expressionConfidence:null,trace:null,eda:null,edaStable:null };
  return function latch(m) {
    const cur = extractMetrics(m);
    for (const k of Object.keys(held)) if (cur[k] != null) held[k] = cur[k];
    const upper = m?.breathing?.upperTrace;
    if (Array.isArray(upper) && upper.length) held.trace = upper[upper.length-1]?.value ?? held.trace;
    return { ...held };
  };
}

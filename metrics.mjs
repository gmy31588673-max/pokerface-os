// metrics.mjs
// Defensive extraction from a decoded SmartSpectra Metrics payload.
// Shape (SDK 3.5.0 generated.d.ts / official Data Types):
//   metrics.breathing.rate[]                 MeasurementWithConfidence {value, confidence, stable}
//   metrics.breathing.upperTrace[]           Measurement {value, stable, timestamp}
//   metrics.cardio.pulseRate[]               MeasurementWithConfidence
//   metrics.cardio.hrv[]                     {rmssd, meanNn, sdnn, baevsky, confidence, stable}
//   metrics.cardio.arterialPressureTrace[]   MeasurementWithConfidence
//   metrics.face.expression[]                {stable, scores:[{type, confidence}]}
//   metrics.face.blinking / talking          DetectionStatus {detected, stable, timestamp}
// Anything missing / non-finite becomes null — never throws.

const EXPRESSIONS = ['unspecified', 'angry', 'contempt', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise'];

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
  return {
    value: num(m.value),
    confidence: num(m.confidence),
    stable: typeof m.stable === 'boolean' ? m.stable : null,
  };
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
      out.hrvRmssd = num(h.rmssd);
      out.hrvSdnn = num(h.sdnn);
      out.hrvConfidence = num(h.confidence);
    }

    const t = meas(m.cardio?.arterialPressureTrace);
    out.trace = t.value;

    // EDA Proxy trace (MetricType.EDA_TRACE=10); requires >35s of processing.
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
  } catch {
    /* return whatever we have */
  }
  return out;
}

// Sample-and-hold latch for sparse rate packets (~0.2-0.3 Hz) interleaved with
// ~20-30 Hz trace/face packets, with staleness expiry so dropped tracking clears cleanly.
export function createMetricsLatch({ rateStaleMs = 15000, hrvStaleMs = 30000, exprStaleMs = 5000 } = {}) {
  const held = {
    pulse: null, pulseConfidence: null, pulseStable: null,
    breathing: null, breathingConfidence: null, breathingStable: null,
    hrvRmssd: null, hrvSdnn: null, hrvConfidence: null,
    expression: null, expressionConfidence: null,
    trace: null, eda: null, edaStable: null,
    talking: null, blinking: null,
  };
  const stamps = { pulse: 0, breathing: 0, hrv: 0, expression: 0, eda: 0 };

  return function latch(m, now = Date.now()) {
    const cur = extractMetrics(m);

    // protobufjs omits false/0 defaults; normalize confidence->0 and stable->false when a value is present
    if (cur.pulse != null) {
      held.pulse = cur.pulse;
      held.pulseConfidence = cur.pulseConfidence ?? 0;
      held.pulseStable = cur.pulseStable ?? false;
      stamps.pulse = now;
    } else if (stamps.pulse && now - stamps.pulse > rateStaleMs) {
      held.pulse = null; held.pulseConfidence = null; held.pulseStable = null;
    }

    if (cur.breathing != null) {
      held.breathing = cur.breathing;
      held.breathingConfidence = cur.breathingConfidence ?? 0;
      held.breathingStable = cur.breathingStable ?? false;
      stamps.breathing = now;
    } else if (stamps.breathing && now - stamps.breathing > rateStaleMs) {
      held.breathing = null; held.breathingConfidence = null; held.breathingStable = null;
    }

    if (cur.hrvRmssd != null || cur.hrvSdnn != null) {
      held.hrvRmssd = cur.hrvRmssd;
      held.hrvSdnn = cur.hrvSdnn;
      held.hrvConfidence = cur.hrvConfidence ?? 0;
      stamps.hrv = now;
    } else if (stamps.hrv && now - stamps.hrv > hrvStaleMs) {
      held.hrvRmssd = null; held.hrvSdnn = null; held.hrvConfidence = null;
    }

    if (cur.expression != null) {
      held.expression = cur.expression;
      held.expressionConfidence = cur.expressionConfidence ?? 0;
      stamps.expression = now;
    } else if (stamps.expression && now - stamps.expression > exprStaleMs) {
      held.expression = null; held.expressionConfidence = null;
    }

    if (cur.eda != null) {
      held.eda = cur.eda;
      held.edaStable = cur.edaStable ?? false;
      stamps.eda = now;
    } else if (stamps.eda && now - stamps.eda > hrvStaleMs) {
      held.eda = null; held.edaStable = null;
    }

    // Prefer arterialPressureTrace if present; otherwise fall back to 20 Hz chest upperTrace
    if (cur.trace != null) {
      held.trace = cur.trace;
    } else {
      const upper = meas(m?.breathing?.upperTrace);
      if (upper.value != null) held.trace = upper.value;
    }

    const tk = last(m?.face?.talking);
    if (tk && typeof tk === 'object') held.talking = Boolean(tk.detected);

    const bl = last(m?.face?.blinking);
    if (bl && typeof bl === 'object') held.blinking = Boolean(bl.detected);

    return { ...held };
  };
}
'use strict';
const $ = id => document.getElementById(id);
let mode = 'simulated', running = false, calibrated = false;
let baseline = { pulse: 72, breathing: 14, hrv: 45 };
let latest = null, composure = 70, tells = [], packets = 0, lastPacketAt = 0, breathLocked = false;
const history = []; // {t, pulse, composure} for debrief
const traceBuf = [];

// ---------- signal stream ----------
const es = new EventSource('/api/events');
es.addEventListener('metrics', e => { latest = JSON.parse(e.data); onMetrics(latest); });
es.addEventListener('status', e => {
  const s = JSON.parse(e.data);
  $('statusLine').textContent = s.message;
  $('statusLine').classList.toggle('error', s.state === 'error');
  const eb = $('errorBanner');
  eb.classList.toggle('hidden', s.state !== 'error');
  if (s.state === 'error') eb.textContent = '⚠ ' + s.message;
  if (s.state === 'error') { running = false; syncButtons(); }
});
es.addEventListener('validation', e => {
  const v = JSON.parse(e.data);
  $('validation').textContent = v.code === 0 ? '' : `⚠ ${v.hint || 'signal quality issue (code ' + v.code + ')'} — face the camera, good light helps.`;
});

function onMetrics(m) {
  packets++; lastPacketAt = Date.now();
  const badge = { 'presage-camera': '● LIVE — Presage SmartSpectra', 'presage-file': '● RECORDED — Presage SmartSpectra useFile', simulated: '● SIMULATED DEMO — synthetic, not Presage' }[m.source] || '● ' + m.source;
  $('modeBanner').textContent = badge;
  $('packetInfo').textContent = `SDK packets: ${packets} · last ${new Date(lastPacketAt).toLocaleTimeString()}`;
  $('vPulse').textContent = m.pulse?.toFixed(0) ?? '—';
  $('vBreath').textContent = m.breathing?.toFixed(1) ?? '—';
  $('vHrv').textContent = m.hrvRmssd?.toFixed(0) ?? '—';
  $('vExpr').textContent = m.expression ?? '—';
  $('vEda').textContent = m.eda != null ? m.eda.toFixed(2) : '—';
  if (m.trace != null) { traceBuf.push(m.trace); if (traceBuf.length > 160) traceBuf.shift(); drawWave(); }
  if (calibrating) { calSamples.push(m); $('calReadout').textContent =
    `pulse ${m.pulse?.toFixed(0) ?? '…'} bpm · breathing ${m.breathing?.toFixed(1) ?? '…'} /min`; return; }
  if (!running || !game.active) return;
  composure = computeComposure(m);
  tells = detectTells(m);
  history.push({ t: Date.now(), pulse: m.pulse, composure });
  if (history.length > 900) history.shift();
  // Breath tell locks bluff options until a slow exhale (breathing back >=8)
  const holding = m.breathing != null && m.breathing < 6;
  if (holding && !breathLocked) { breathLocked = true; lockBluffs(true); }
  if (!holding && breathLocked && (m.breathing ?? 0) >= 8) { breathLocked = false; lockBluffs(false); }
  renderHud();
  maybeOpponentReacts(m);
}

function computeComposure(m) {
  let score = 100;
  if (m.pulse != null) score -= Math.max(0, (m.pulse - baseline.pulse)) * 1.6;         // spike above YOUR baseline
  if (m.breathing != null) {
    if (m.breathing < 6) score -= 22;                                                  // breath-hold
    else score -= Math.max(0, (m.breathing - baseline.breathing - 3)) * 2.2;           // racing breath
  }
  if (m.hrvRmssd != null && baseline.hrv) score -= Math.max(0, (baseline.hrv - m.hrvRmssd)) * 0.55;
  if (['fear', 'surprise', 'angry', 'disgust'].includes(m.expression) && (m.expressionConfidence ?? 0) > 55) score -= 12;
  if (m.expression === 'neutral' || m.expression === 'happy') score += 4;
  return Math.max(0, Math.min(100, Math.round(score)));
}
function detectTells(m) {
  const t = [];
  if (m.pulse != null && m.pulse - baseline.pulse >= 14) t.push({ bad: true, text: `💓 Pulse spike: ${m.pulse.toFixed(0)} bpm (${(m.pulse - baseline.pulse).toFixed(0)} over your baseline)` });
  if (m.breathing != null && m.breathing < 6) t.push({ bad: true, text: '🫁 Breath held — classic hesitation tell' });
  else if (m.breathing != null && m.breathing - baseline.breathing >= 6) t.push({ bad: true, text: `🌬 Breathing racing at ${m.breathing.toFixed(1)}/min` });
  if (['fear', 'surprise'].includes(m.expression) && (m.expressionConfidence ?? 0) > 60)
    t.push({ bad: true, text: `😬 Expression leak: ${m.expression} (${m.expressionConfidence.toFixed(0)}%)` });
  if (composure >= 82) t.push({ bad: false, text: '🧊 Ice cold. Mara can\'t read you.' });
  return t;
}
function renderHud() {
  $('composureBar').style.width = composure + '%';
  $('composureNum').textContent = composure;
  $('composureNum').style.color = composure >= 65 ? 'var(--good)' : composure >= 40 ? 'var(--mid)' : 'var(--bad)';
  $('tells').innerHTML = tells.map(t => `<div class="tell ${t.bad ? 'bad' : 'good'}">${t.text}</div>`).join('');
  $('oppFace').textContent = composure < 40 ? '😏' : composure < 65 ? '🤨' : '😐';
  $('oppFace').classList.toggle('press', composure < 40);
  $('oppMood').textContent = composure < 40 ? 'she smells blood — pressing harder'
    : composure < 65 ? 'watching you closely' : 'can\'t get a read on you';
  updateAudio();
}
function drawWave() {
  const c = $('wave'), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#e8b84b'; ctx.lineWidth = 2; ctx.beginPath();
  const max = Math.max(1, ...traceBuf.map(Math.abs));
  traceBuf.forEach((v, i) => {
    const x = i / 159 * c.width, y = c.height / 2 - v / max * c.height * 0.42;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

// ---------- tension audio (muted unless enabled) ----------
let audio = null;
function updateAudio() {
  if (!$('audioToggle').checked) { if (audio) { audio.ctx.close(); audio = null; } return; }
  if (!audio) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'sine'; gain.gain.value = 0.0;
    osc.connect(gain).connect(ctx.destination); osc.start();
    audio = { ctx, osc, gain };
  }
  const tension = 1 - composure / 100;
  audio.osc.frequency.value = 55 + tension * 65;
  audio.gain.gain.setTargetAtTime(0.015 + tension * 0.05, audio.ctx.currentTime, 0.2);
}

// ---------- game ----------
const ROUNDS = [
  { mara: "Thanks for coming in. We loved your portfolio — the band for this role is $118k. That's a strong, fair number.",
    choices: [
      { text: "“I appreciate it. Based on market data for this scope, I was expecting closer to $150k.”", hint: 'Anchor high, cite data', power: 3 },
      { text: "“$118k works if there's a signing bonus.”", hint: 'Trade, don\'t concede', power: 1 },
      { text: "“Oh — okay, that sounds fine!”", hint: 'Accept fast (weak)', power: -3 } ] },
  { mara: "Hmm. $150k is above band. Help me justify it — what makes you worth that here?",
    choices: [
      { text: "“Last year I shipped the project that cut churn 18%. That's the scope you're hiring for.”", hint: 'Evidence, calmly', power: 3 },
      { text: "“Another company is circling, honestly.”", hint: 'Bluff — your pulse will fact-check you', power: 2, bluff: true },
      { text: "“I just… really need it. Rent went up.”", hint: 'Need ≠ leverage', power: -2 } ] },
  { mara: "Let me be transparent: I have another finalist. They'd take $120k tomorrow.",
    choices: [
      { text: "“Then they're your safe choice. I'm the one who changes the roadmap.”", hint: 'Confidence, no flinch', power: 3 },
      { text: "“Can you match $135k? I'll sign today.”", hint: 'Split the difference', power: 1 },
      { text: "“Please — $125k and I won't ask again.”", hint: 'Begging leaks', power: -3 } ] },
  { mara: "Finance is watching headcount. What if we do $128k now, review in six months?",
    choices: [
      { text: "“Put the six-month target in writing at $145k and we have a deal structure.”", hint: 'Paper it', power: 3 },
      { text: "“$138k now beats a promise later.”", hint: 'Cash over promises', power: 2 },
      { text: "“Six months… sure, I trust you.”", hint: 'Verbal promises evaporate', power: -2 } ] },
  { mara: "Final stretch. I can stretch — but I need to hear you're all-in. Are you?",
    choices: [
      { text: "“All-in at $142k. Send the letter and I'll sign tonight.”", hint: 'Close it', power: 3 },
      { text: "“All-in. Meet me at $135k and we're done.”", hint: 'Safe close', power: 1 },
      { text: "“I… think so? Let me ask my group chat.”", hint: 'Wobble at the line', power: -3 } ] },
];
const game = { active: false, round: 0, offer: 118000, leverage: 0, reactedAt: 0 };
const fmt = n => '$' + Math.round(n).toLocaleString();

function bubble(who, text) {
  const d = document.createElement('div');
  d.className = 'bubble ' + who; d.textContent = text;
  $('dialogue').appendChild(d);
  d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function setOffer(n) {
  const el = $('offer');
  el.className = 'offer ' + (n > game.offer ? 'up' : n < game.offer ? 'down' : '');
  game.offer = Math.max(98000, Math.min(152000, n));
  el.textContent = fmt(game.offer);
}
function startGame() {
  game.active = true; game.round = 0; game.leverage = 0;
  $('dialogue').innerHTML = ''; setOffer(118000);
  bubble('system', `Baseline locked: pulse ${baseline.pulse.toFixed(0)} bpm · breathing ${baseline.breathing.toFixed(1)}/min. Stay composed — Mara is watching your body, not just your words.`);
  nextRound();
}
function nextRound() {
  if (game.round >= ROUNDS.length) return endGame();
  const r = ROUNDS[game.round];
  bubble('mara', r.mara);
  $('roundInfo').textContent = `Round ${game.round + 1} of ${ROUNDS.length} · leverage ${game.leverage >= 0 ? '+' : ''}${game.leverage}`;
  $('choices').innerHTML = '';
  r.choices.forEach(ch => {
    const b = document.createElement('button');
    b.className = 'choice';
    b.innerHTML = `${ch.text}<small>${ch.hint}</small>`;
    if (ch.bluff) b.dataset.bluff = '1';
    b.onclick = () => choose(ch);
    $('choices').appendChild(b);
  });
}
function choose(ch) {
  [...$('choices').children].forEach(b => b.disabled = true);
  bubble('you', ch.text.replace(/[“”]/g, ''));
  // The body votes too: composure scales your move; a bluff with a racing
  // pulse gets called.
  let delta = ch.power * 2200;
  let note = null;
  if (ch.bluff && composure < 45) { delta = -4500; note = "Mara: “Interesting. Your voice says one thing…” She called the bluff. Offer drops."; }
  else if (composure >= 75 && ch.power > 0) { delta *= 1.6; note = 'Delivered ice-cold. Mara recalculates — you look expensive to lose.'; }
  else if (composure < 35 && ch.power > 0) { delta *= 0.25; note = 'The words were strong; the tremor under them wasn\'t. She barely budges.'; }
  game.leverage += ch.power + (composure >= 65 ? 1 : composure < 40 ? -1 : 0);
  setTimeout(() => {
    if (note) bubble('system', note);
    setOffer(game.offer + delta);
    game.round++;
    setTimeout(nextRound, 900);
  }, 700);
}
function lockBluffs(lock) {
  document.querySelectorAll('.choice[data-bluff="1"]').forEach(b => {
    b.disabled = lock;
    b.title = lock ? 'Locked: Mara can hear you holding your breath. Exhale slowly to unlock.' : '';
    if (lock) bubble('system', '🫁 Breath-hold tell — bluff options locked until you exhale slowly.');
  });
}
function maybeOpponentReacts(m) {
  // Pulse +10 over baseline: immediate squeeze interrupt
  const now0 = Date.now();
  if (m?.pulse != null && m.pulse - baseline.pulse >= 10 && now0 - game.reactedAt > 15000 && game.round < ROUNDS.length) {
    game.reactedAt = now0;
    bubble('mara', `Your pulse just jumped to ${m.pulse.toFixed(0)}. Something about that number scares you, doesn't it?`);
    setOffer(game.offer - 2000);
    bubble('system', 'Pulse-spike interrupt — offer squeezed $2,000.');
    return;
  }
  // Mid-round pressure: sustained low composure lets Mara squeeze the offer.
  const now = Date.now();
  if (composure < 30 && now - game.reactedAt > 12000 && game.round < ROUNDS.length) {
    game.reactedAt = now;
    bubble('mara', "You seem… tense. Should I be worried you'll fold under deadline pressure too?");
    setOffer(game.offer - 1500);
    bubble('system', 'Tell detected under pressure — offer squeezed by $1,500. Breathe. Slowly. She can see it work.');
  }
}
function endGame() {
  game.active = false;
  $('choices').innerHTML = '';
  const o = game.offer;
  const verdict = o >= 140000 ? '🏆 MASTERCLASS. You negotiated like a statue with a spreadsheet.'
    : o >= 130000 ? '✅ Strong close. Composure paid rent.'
    : o >= 118000 ? '🤝 You held the line, mostly. Your pulse negotiated too — sometimes against you.'
    : '💸 Mara read you like a dashboard. Train the baseline, run it back.';
  bubble('mara', `Final offer: ${fmt(o)}. ${o >= 130000 ? 'Deal?' : 'Take it or leave it.'}`);
  bubble('system', verdict);
  $('roundInfo').textContent = 'Negotiation complete — press Start to run it back.';
  renderDebrief();
}

// ---------- calibration ----------
let calibrating = false, calSamples = [], calTimer = null;
function calibrate(seconds) {
  calibrating = true; calSamples = [];
  $('calibration').classList.remove('hidden');
  let left = seconds;
  $('calCount').textContent = left;
  $('calBar').style.width = '100%';
  calTimer = setInterval(() => {
    left--;
    $('calCount').textContent = Math.max(0, left);
    $('calBar').style.width = (left / seconds * 100) + '%';
    if (left <= 0) finishCalibration();
  }, 1000);
}
function finishCalibration() {
  clearInterval(calTimer); calibrating = false;
  $('calibration').classList.add('hidden');
  const avg = key => {
    const vals = calSamples.map(s => s[key]).filter(v => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  baseline = {
    pulse: avg('pulse') ?? 72,
    breathing: avg('breathing') ?? 14,
    hrv: avg('hrvRmssd') ?? 45,
  };
  calibrated = true;
  startGame();
}
$('calSkip').onclick = finishCalibration;

// ---------- controls ----------
document.querySelectorAll('.mode-btn').forEach(b => b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('.mode-btn').forEach(x => x.classList.toggle('selected', x === b));
});
function syncButtons() { $('startBtn').disabled = running; $('stopBtn').disabled = !running; }
async function begin() {
  running = true; syncButtons();
  const r = await fetch('/api/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) });
  const j = await r.json();
  if (mode !== 'simulated' && !j.hasKey) { running = false; syncButtons(); return; } // status line explains
  calibrate(mode === 'simulated' ? 6 : Number($('baselineSecs').value || 30));
}
$('startBtn').onclick = () => {
  if (mode === 'camera') $('consentModal').classList.remove('hidden');
  else begin();
};
$('consentCancel').onclick = () => $('consentModal').classList.add('hidden');
$('consentAccept').onclick = () => { $('consentModal').classList.add('hidden'); begin(); };
$('stopBtn').onclick = async () => {
  running = false; game.active = false; syncButtons();
  await fetch('/api/stop', { method: 'POST' });
  $('modeBanner').textContent = '● NO SIGNAL';
};
// Esc = kill switch: stop session/camera immediately from anywhere.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    $('consentModal').classList.add('hidden');
    if (calibrating) { clearInterval(calTimer); calibrating = false; $('calibration').classList.add('hidden'); }
    if (running) $('stopBtn').click();
  }
});
$('insightBtn').onclick = async () => {
  const r = await fetch('/api/insight', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const j = await r.json().catch(() => ({}));
  bubble('system', j.ok ? '✦ Insight requested from SmartSpectra…' : `✦ Insight unavailable: ${j.error || 'no live session'}`);
};
es.addEventListener('insight', e => {
  const i = JSON.parse(e.data);
  bubble('system', i.text ? `✦ SmartSpectra insight: ${i.text}` : `✦ Insight received (${i.bytes} bytes, no public decoder in SDK 3.5.0).`);
});

function renderDebrief() {
  if (history.length < 5) return;
  const W = 520, H = 130, t0 = history[0].t, t1 = history[history.length - 1].t || t0 + 1;
  const line = (key, min, max, color) => {
    const pts = history.filter(h => h[key] != null).map(h =>
      `${((h.t - t0) / (t1 - t0) * W).toFixed(1)},${(H - (h[key] - min) / (max - min) * H).toFixed(1)}`).join(' ');
    return pts ? `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2"/>` : '';
  };
  const pulses = history.map(h => h.pulse).filter(v => v != null);
  const pMin = Math.min(...pulses, baseline.pulse) - 5, pMax = Math.max(...pulses, baseline.pulse) + 5;
  $('debrief').innerHTML = `<div class="hud-label" style="margin-top:16px">BIOMETRIC DEBRIEF</div>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;background:#0a0f1a;border:1px solid var(--line);border-radius:12px">
    ${line('composure', 0, 100, '#3ddc97')}${line('pulse', pMin, pMax, '#ff5d6c')}</svg>
    <div class="validation">🟢 composure · 🔴 pulse (baseline ${baseline.pulse.toFixed(0)} bpm) · ${history.length} samples</div>`;
}
setInterval(() => {
  if (lastPacketAt) $('packetInfo').textContent =
    `SDK packets: ${packets} · last packet ${((Date.now() - lastPacketAt) / 1000).toFixed(1)}s ago`;
}, 500);

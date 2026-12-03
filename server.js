import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import Anthropic from '@anthropic-ai/sdk';
import { BOXES, SYSTEM_PROMPT, MOCK_TEXT, aiUserPrompt } from './prompts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const MOCK = process.env.MOCK_AI === '1';
const N_BOXES = BOXES.length;            // 10
const N_AI = N_BOXES / 2;                // 5 with AI, 5 without
const MAX_RUN = 3;                       // no more than 3 identical conditions in a row

fs.mkdirSync(DATA_DIR, { recursive: true });
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl');
const sessions = fs.existsSync(SESSIONS_FILE) ? JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8')) : {};
const save = () => fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 1));
const logEvent = (o) => fs.appendFile(EVENTS_FILE, JSON.stringify(o) + '\n', () => {});

if (!MOCK && !process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is missing. Put it in .env (see .env.example) or run with MOCK_AI=1.');
  process.exit(1);
}
const client = MOCK ? null : new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ---------- randomisation ----------
// Each person gets exactly 5 AI and 5 no-AI boxes in random order (max 3 in a row).
// Among many random candidates we pick the one that keeps the share of AI per box
// balanced across participants, so box content is not confounded with condition.
function maxRun(a) { let m = 1, r = 1; for (let i = 1; i < a.length; i++) { r = a[i] === a[i - 1] ? r + 1 : 1; m = Math.max(m, r); } return m; }
function shuffled() {
  const a = [...Array(N_AI).fill('ai'), ...Array(N_BOXES - N_AI).fill('no_ai')];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function makePlan() {
  const done = Object.values(sessions);
  const counts = Array(N_BOXES).fill(0);
  done.forEach(s => s.plan.forEach((p, i) => { if (p.condition === 'ai') counts[i]++; }));
  const target = (done.length + 1) / 2;
  let best = [], bestScore = Infinity;
  for (let k = 0; k < 300; k++) {
    const c = shuffled();
    if (maxRun(c) > MAX_RUN) continue;
    const score = c.reduce((s, x, i) => s + Math.abs(counts[i] + (x === 'ai' ? 1 : 0) - target), 0);
    if (score < bestScore) { bestScore = score; best = [c]; } else if (score === bestScore) best.push(c);
  }
  const pick = best[crypto.randomInt(best.length)];
  return pick.map((condition, i) => ({ box: i, key: BOXES[i].key, condition }));
}

// ---------- app ----------
const app = express();
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));
const get = (id) => sessions[id];
const need = (req, res) => { const s = get(req.body?.sessionId); if (!s) { res.status(400).json({ error: 'unknown session' }); return null; } return s; };
const bx = (s, i) => (s.boxes[i] ??= { t: {} });

app.post('/api/start', (req, res) => {
  const { participantId, consent } = req.body || {};
  if (!participantId || !consent) return res.status(400).json({ error: 'participant ID and consent required' });
  const id = crypto.randomUUID();
  sessions[id] = { id, participantId: String(participantId).slice(0, 60), createdAt: new Date().toISOString(), project: null, plan: makePlan(), boxes: {}, finished: false };
  save(); logEvent({ sid: id, name: 'session_start', wall: Date.now(), plan: sessions[id].plan.map(p => p.condition) });
  res.json({ sessionId: id, restSeconds: Number(process.env.REST_SECONDS || 30), boxes: BOXES.map((b, i) => ({ i, key: b.key, title: b.title, q: b.q, condition: sessions[id].plan[i].condition })) });
});

app.post('/api/project', (req, res) => {
  const s = need(req, res); if (!s) return;
  s.project = String(req.body.project || '').slice(0, 1000); save(); res.json({ ok: true });
});

// Streams the AI text for one box (only if this box is assigned to the AI condition).
app.post('/api/ai', async (req, res) => {
  const s = need(req, res); if (!s) return;
  const i = Number(req.body.box);
  if (!(i >= 0 && i < N_BOXES) || s.plan[i].condition !== 'ai') return res.status(400).json({ error: 'not an AI box' });
  const b = bx(s, i); b.ai_attempts = (b.ai_attempts || 0) + 1;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  let full = '', t0 = Date.now();
  try {
    if (MOCK) {
      for (const w of MOCK_TEXT.split(/(\s+)/)) { full += w; res.write(w); await new Promise(r => setTimeout(r, 25)); }
    } else {
      const stream = client.messages.stream({ model: MODEL, max_tokens: 400, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: aiUserPrompt(s, i) }] });
      stream.on('text', (t) => { full += t; res.write(t); });
      const final = await stream.finalMessage();
      b.ai_usage = final.usage;
    }
    b.ai_text = full.trim(); b.ai_latency_ms = Date.now() - t0; b.ai_model = MOCK ? 'mock' : MODEL; save();
    res.end();
  } catch (e) {
    console.error('AI error', e?.message || e);
    logEvent({ sid: s.id, name: 'ai_error', box: i, wall: Date.now(), msg: String(e?.message || e) });
    res.write('\u0000AI_ERROR'); res.end();
  }
});

app.post('/api/answer', (req, res) => {
  const s = need(req, res); if (!s) return; const i = Number(req.body.box);
  Object.assign(bx(s, i), { answer: String(req.body.text || '').slice(0, 5000), typing_ms: req.body.typingMs, paste_count: req.body.pasteCount });
  save(); res.json({ ok: true });
});
app.post('/api/rating', (req, res) => {
  const s = need(req, res); if (!s) return; const i = Number(req.body.box);
  Object.assign(bx(s, i), { happy: req.body.happy, motivated: req.body.motivated }); save(); res.json({ ok: true });
});
app.post('/api/event', (req, res) => {
  const s = need(req, res); if (!s) return;
  const { name, box, t_client, wall, data } = req.body;
  const e = { sid: s.id, pid: s.participantId, name, box: box ?? null, condition: box != null ? s.plan[box]?.condition : null, t_client, wall, server_wall: Date.now(), data };
  logEvent(e);
  if (box != null) { bx(s, box).t[name] = wall; save(); }
  res.json({ ok: true });
});
app.post('/api/finish', (req, res) => { const s = need(req, res); if (!s) return; s.finished = true; save(); res.json({ ok: true }); });

// ---------- export (one row per box) ----------
const csvCell = (v) => { v = v == null ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
app.get('/admin/export.csv', (req, res) => {
  if (!process.env.ADMIN_TOKEN || req.query.token !== process.env.ADMIN_TOKEN) return res.status(403).send('forbidden');
  const ev = ['prompt_complete', 'typing_start', 'answer_submit', 'rest_start', 'rest_end', 'rating_shown', 'rating_submit'];
  const head = ['session', 'participant', 'project', 'box', 'box_key', 'condition', 'answer', 'ai_text', 'ai_attempts', 'ai_latency_ms', 'happy', 'motivated', 'typing_ms', 'paste_count', ...ev.map(e => 't_' + e)];
  const rows = [head.join(',')];
  for (const s of Object.values(sessions)) for (let i = 0; i < N_BOXES; i++) {
    const b = s.boxes[i] || { t: {} };
    rows.push([s.id, s.participantId, s.project, i + 1, BOXES[i].key, s.plan[i].condition, b.answer, b.ai_text, b.ai_attempts, b.ai_latency_ms, b.happy, b.motivated, b.typing_ms, b.paste_count, ...ev.map(e => b.t?.[e])].map(csvCell).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.send(rows.join('\n'));
});
app.get('/admin/events.jsonl', (req, res) => {
  if (!process.env.ADMIN_TOKEN || req.query.token !== process.env.ADMIN_TOKEN) return res.status(403).send('forbidden');
  res.sendFile(EVENTS_FILE);
});

app.listen(PORT, () => console.log(`Study running on http://localhost:${PORT}  (${MOCK ? 'MOCK AI' : 'model ' + MODEL})`));

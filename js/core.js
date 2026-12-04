/* CHI Universe: data, clock and on-device storage. */
"use strict";

const CONFIG = {
  // Point this at data/chi2027.json once the CHI 2027 feed is live (April 2027)
  // and set replay to false to follow real time.
  dataUrl: "data/chi2026.json",
  replay: true,
};

/* ---------- Data ---------- */
const DATA = { conf: null, sessions: [], byId: new Map(), papers: {}, topics: [], breaks: [], days: [] };

async function loadData() {
  const res = await fetch(CONFIG.dataUrl, { cache: "no-cache" });
  if (!res.ok) throw new Error("Could not load programme data (" + res.status + ")");
  const d = await res.json();
  DATA.conf = d.conf;
  DATA.sessions = d.sessions;
  DATA.papers = d.papers;
  DATA.topics = d.topics;
  DATA.breaks = d.breaks || [];
  DATA.licence = d.licence;
  DATA.byId = new Map(d.sessions.map((s) => [s.id, s]));
  const days = new Map();
  for (const s of d.sessions) {
    const k = dayKey(s.s);
    if (!days.has(k)) days.set(k, { key: k, first: s.s, label: fmtDay(s.s) });
    else days.get(k).first = Math.min(days.get(k).first, s.s);
  }
  DATA.days = [...days.values()].sort((a, b) => a.first - b.first);
  DATA.days.forEach((day) => (day.midnight = midnightOf(day.first)));
}

/* ---------- Time (always shown in the venue's time zone) ---------- */
const _fmtCache = {};
function fmt(opts) {
  const k = JSON.stringify(opts);
  if (!_fmtCache[k]) _fmtCache[k] = new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: (DATA.conf && DATA.conf.tz) || "UTC" }, opts));
  return _fmtCache[k];
}
const fmtTime = (ms) => fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);
const fmtDay = (ms) => fmt({ weekday: "short", day: "numeric", month: "short" }).format(ms);
const fmtDayLong = (ms) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(ms);
function partsOf(ms) {
  const o = {};
  fmt({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(ms).forEach((p) => (o[p.type] = p.value));
  return o;
}
function dayKey(ms) { const p = partsOf(ms); return `${p.year}-${p.month}-${p.day}`; }
function midnightOf(ms) { const p = partsOf(ms); return ms - (+p.hour * 60 + +p.minute) * 60000 - (ms % 60000); }
function minsLabel(m) {
  m = Math.max(0, Math.round(m));
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/* ---------- Clock ---------- */
const CLOCK = {
  replay: CONFIG.replay,
  sim: 0,
  speed: 20, // simulated seconds per real second
  playing: true,
  now() { return this.replay ? this.sim : Date.now(); },
  tick(dtMs) { if (this.replay && this.playing) this.sim += dtMs * this.speed; },
  jumpToDay(i) {
    const day = DATA.days[i];
    if (day) this.sim = day.first - 15 * 60000;
  },
  setMinuteOfDay(min) {
    const k = dayKey(this.sim);
    const day = DATA.days.find((d) => d.key === k) || DATA.days[0];
    this.sim = day.midnight + min * 60000;
  },
  minuteOfDay() { const p = partsOf(this.sim); return +p.hour * 60 + +p.minute; },
  dayIndex() { const k = dayKey(this.sim); return Math.max(0, DATA.days.findIndex((d) => d.key === k)); },
};
function initClock() {
  // Start on the first day that has paper sessions, ten minutes before the first one.
  const firstPaperDay = DATA.days.findIndex((d) =>
    DATA.sessions.some((s) => dayKey(s.s) === d.key && s.ty === "Paper"));
  const i = Math.max(0, firstPaperDay);
  const day = DATA.days[i];
  const firstPaper = DATA.sessions.filter((s) => dayKey(s.s) === day.key && s.ty === "Paper").sort((a, b) => a.s - b.s)[0];
  CLOCK.sim = (firstPaper ? firstPaper.s : day.first) - 10 * 60000;
  if (!CONFIG.replay) CLOCK.replay = false;
}

/* ---------- Session helpers ---------- */
const isLive = (s, now) => now >= s.s && now < s.e;
const hasEnded = (s, now) => now >= s.e;
function statusText(s, now) {
  if (isLive(s, now)) return "Live now, " + minsLabel((s.e - now) / 60000) + " left";
  if (hasEnded(s, now)) return "Ended at " + fmtTime(s.e);
  return "Starts in " + minsLabel((s.s - now) / 60000);
}
const topicOf = (s) => DATA.topics[s.t] || { n: "Other", c: 6 };
function currentBreak(now) { return DATA.breaks.find((b) => now >= b[0] && now < b[1]) || null; }
function hashId(id) { let h = 2166136261; const s = String(id); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }

/* ---------- On-device state ---------- */
const STORE_KEY = "chi-universe.v1";
const STATE = {
  saved: {}, // sessionId -> time saved
  att: {}, // sessionId -> time checked in
  met: [], // {nick, body, color, ids:[...], shared:[...], at}
  planet: { body: "rocky", color: "default" },
  nick: "",
  reduce: null, // null = follow system setting
  seenIntro: false,
};
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) Object.assign(STATE, JSON.parse(raw));
  } catch (e) { /* storage unavailable: run in memory */ }
}
function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(STATE)); } catch (e) { /* ignore */ }
}
function resetState() {
  Object.assign(STATE, { saved: {}, att: {}, met: [], planet: { body: "rocky", color: "default" }, nick: "", seenIntro: true });
  saveState();
}
const isSaved = (id) => !!STATE.saved[id];
const isAttended = (id) => !!STATE.att[id];
function attendedSessions() { return Object.keys(STATE.att).map(Number).map((id) => DATA.byId.get(id)).filter(Boolean).sort((a, b) => STATE.att[a.id] - STATE.att[b.id]); }
function missedSessions(now) {
  return Object.keys(STATE.saved).map(Number).map((id) => DATA.byId.get(id))
    .filter((s) => s && !isAttended(s.id) && hasEnded(s, now)).sort((a, b) => a.s - b.s);
}
function tetheredSessions(now) {
  return Object.keys(STATE.saved).map(Number).map((id) => DATA.byId.get(id))
    .filter((s) => s && !isAttended(s.id) && !hasEnded(s, now)).sort((a, b) => a.s - b.s);
}
function cometCount() { return attendedSessions().filter((s) => s.rare).length; }
function unlocks() {
  const moons = attendedSessions().length;
  return { rings: moons >= 3, craters: cometCount(), lights: STATE.met.length };
}

/* ---------- Meeting codes (QR) ----------
   Format: CHIU1|nickname|body|colour|id,id,id (session ids in base 36).
   Only what you attended goes in. Nothing is sent anywhere: the other phone reads it. */
function myMeetCode() {
  const nick = (STATE.nick || "").replace(/[|\n\r]/g, " ").trim().slice(0, 24);
  const ids = Object.keys(STATE.att).map((id) => Number(id).toString(36));
  return ["CHIU1", nick, STATE.planet.body, STATE.planet.color, ids.join(",")].join("|");
}
function parseMeetCode(text) {
  const t = String(text || "").trim();
  const parts = t.split("|");
  if (parts[0] !== "CHIU1" || parts.length < 5) return null;
  const ids = parts[4] ? parts[4].split(",").map((x) => parseInt(x, 36)).filter((n) => Number.isFinite(n)) : [];
  const body = BODIES.some((b) => b.id === parts[2]) ? parts[2] : "rocky";
  const color = COLORWAYS.some((c) => c.id === parts[3]) ? parts[3] : "default";
  return { nick: parts[1].slice(0, 24) || "A fellow attendee", body, color, ids };
}
function recordMeeting(p) {
  const shared = p.ids.filter((id) => isAttended(id) && DATA.byId.has(id));
  const entry = { nick: p.nick, body: p.body, color: p.color, ids: p.ids.slice(0, 200), shared, at: Date.now() };
  STATE.met.push(entry);
  saveState();
  return entry;
}

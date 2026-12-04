// Build a compact programme file for CHI Universe from a CHI programme feed.
// Usage: node tools/build-data.mjs <feed.json> <out.json>
// Feed: https://chidigitalexperience.org/data/<edition>/latest.json
// Programme data © ACM CHI, licensed under CC BY-NC-SA 4.0.
import fs from "node:fs";

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error("Usage: node tools/build-data.mjs <feed.json> <out.json>");
  process.exit(1);
}
const feed = JSON.parse(fs.readFileSync(inPath, "utf8"));
const arr = (x) => (Array.isArray(x) ? x : []);
const byId = (list) => new Map(arr(list).map((o) => [o.id, o]));

const rooms = byId(feed.rooms);
const slots = byId(feed.timeSlots);
const types = byId(feed.contentTypes);
const people = byId(feed.people);
const contents = byId(feed.contents);
const recognitions = byId(feed.recognitions);

// Topics. Order matters for ties. Colour indices refer to the 16-colour palette in js/pixel.js.
const TOPICS = [
  { n: "AI and language models", c: 12, re: /\b(ai|llms?|language models?|gpt|chatgpt|chatbots?|agents?|agentic|generative|genai|machine learning|neural|copilot|prompt\w*|automat\w*|algorithm\w*|foundation models?)\b/ },
  { n: "Accessibility", c: 11, re: /(accessib|\bblind|low[- ]vision|\bdeaf|hard of hearing|disabilit|disabled|screen[- ]reader|wheelchair|neurodiver|autis|adhd|dyslex|older adults?|aging|ageing|sign language|cognitive impair)/ },
  { n: "Visualization and data", c: 9, re: /(visuali[sz]|\bcharts?\b|dashboards?|\bdata\b|datasets?|sensemaking|infographic|\bmaps?\b|\bgraphs?\b|analytics)/ },
  { n: "Health and wellbeing", c: 14, re: /(health|mental|well-?being|clinic|patients?|medical|therap|\bcare\b|caregiv|stress|\bsleep|fitness|\bfood|\bdiet|\bpain\b|mindful|emotion)/ },
  { n: "Learning and education", c: 10, re: /(learn|educat|students?|teach|classroom|school|tutor|children|\bchild|\bkids?\b|youth|literacy)/ },
  { n: "Play, VR and AR", c: 13, re: /(\bgames?\b|gaming|\bplay|virtual reality|\bvr\b|\bar\b|augmented|mixed reality|\bxr\b|immersive|metaverse|avatars?)/ },
  { n: "Social and society", c: 15, re: /(social|communit|online|misinformation|privacy|security|ethic|justice|politic|labou?r|workers?|\bgig\b|platforms?|polic|gender|queer|lgbt|\brace\b|racial|activis|sustainab|climate|democra|civic|trust)/ },
  { n: "Design and creativity", c: 8, re: /(design|creativ|\bart\b|\barts\b|artist|music|craft|fabricat|maker|writing|stor(y|ies)|prototyp|inspiration)/ },
  { n: "Input, sensing and devices", c: 4, re: /(haptic|\btouch|gesture|\binput|text entry|keyboard|wearable|sensing|sensors?|smartwatch|eye[- ]tracking|\bgaze|robot|drones?|vehicle|driving|mobile|smartphone|interaction techniques?)/ },
  { n: "Other", c: 6, re: null },
];
const OTHER = TOPICS.length - 1;

function topicOf(name, paperTitles) {
  const score = new Array(TOPICS.length).fill(0);
  const test = (text, w) => {
    const t = (text || "").toLowerCase();
    TOPICS.forEach((tp, i) => { if (tp.re && tp.re.test(t)) score[i] += w; });
  };
  test(name, 3);
  paperTitles.forEach((t) => test(t, 1));
  let best = OTHER, bs = 0;
  score.forEach((s, i) => { if (s > bs) { bs = s; best = i; } });
  return best;
}

function personName(id) {
  const p = people.get(id);
  if (!p) return "";
  return [p.firstName, p.lastName].filter(Boolean).join(" ").trim();
}

function paperOf(c) {
  const names = arr(c.authors).map((a) => personName(a.personId)).filter(Boolean);
  const authors = names.length > 3 ? names.slice(0, 3).join(", ") + " et al." : names.join(", ");
  const ab = (c.abstract || "").replace(/\s+/g, " ").trim();
  const addons = c.addons || {};
  const doi = addons.doi && addons.doi.url ? addons.doi.url : "";
  const video = addons["Presentation Video"] && addons["Presentation Video"].url ? addons["Presentation Video"].url : "";
  const aw = arr(c.recognitionIds).map((r) => (recognitions.get(r) || {}).name).filter(Boolean);
  const o = { t: (c.title || "Untitled").trim(), a: authors };
  if (ab) o.ab = ab.length > 480 ? ab.slice(0, 470).replace(/\s+\S*$/, "") + "…" : ab;
  if (doi) o.d = doi;
  if (video) o.v = video;
  if (aw.length) o.aw = aw;
  return o;
}

// Session kinds we place in the sky. Others still appear in the list.
const KIND_LABEL = (typeName) => {
  const n = (typeName || "").toLowerCase();
  if (n.includes("keynote") || n.includes("plenary")) return "keynote";
  if (n.includes("break")) return "break";
  return "talk";
};

const papers = {};
const sessions = [];
const breaks = [];

for (const t of arr(feed.timeSlots)) {
  if (t.type && t.type !== "SESSION" && t.startDate && t.endDate) {
    breaks.push([t.startDate, t.endDate, t.type === "LUNCH" ? "Lunch" : "Coffee break"]);
  }
}

function addSession(s, start, end, isEvent) {
  if (!start || !end || end <= start) return;
  if (/invitation only/i.test(s.name || "")) return;
  const typeName = (types.get(s.typeId) || {}).name || (isEvent ? "Event" : "Session");
  const kind = KIND_LABEL(typeName);
  if (kind === "break") return;
  const ids = arr(s.contentIds).filter((id) => contents.has(id));
  const titles = [];
  const pids = [];
  let award = 0;
  for (const id of ids) {
    const c = contents.get(id);
    if (c.isBreak) continue;
    if (!papers[id]) papers[id] = paperOf(c);
    if (papers[id].aw) award = 1;
    titles.push(c.title || "");
    pids.push(id);
  }
  const room = rooms.get(s.roomId) || {};
  const o = {
    id: s.id,
    n: (s.name || "Untitled session").trim(),
    k: kind,
    ty: typeName,
    s: start,
    e: end,
    r: room.name || "",
    cap: room.capacity || 0,
    t: topicOf(s.name, titles),
    p: pids,
  };
  if (award) o.aw = 1;
  if (s.description) o.de = String(s.description).replace(/\s+/g, " ").trim().slice(0, 300);
  sessions.push(o);
}

for (const s of arr(feed.sessions)) {
  const ts = slots.get(s.timeSlotId);
  addSession(s, ts && ts.startDate, ts && ts.endDate, false);
}
for (const e of arr(feed.events)) addSession(e, e.startDate, e.endDate, true);

sessions.sort((a, b) => a.s - b.s || a.n.localeCompare(b.n));

// Comets: in each time block, the two talk sessions in the smallest rooms
// whose topic is least common in that block. The feed has no attendance data,
// so "rare" means small room and an unusual topic for that hour.
const blocks = new Map();
for (const s of sessions) {
  if (s.k !== "talk" || /workshop|meet-?up/i.test(s.ty) || /invite only/i.test(s.de || "")) continue;
  const key = s.s;
  if (!blocks.has(key)) blocks.set(key, []);
  blocks.get(key).push(s);
}
const maxCap = Math.max(1, ...sessions.map((s) => s.cap || 0));
for (const list of blocks.values()) {
  if (list.length < 4) continue;
  const topicCount = {};
  list.forEach((s) => (topicCount[s.t] = (topicCount[s.t] || 0) + 1));
  const scored = list.map((s) => ({
    s,
    v: (s.cap ? 1 - s.cap / maxCap : 0) + 1 / topicCount[s.t] + (s.p.length ? 0 : -1),
  }));
  scored.sort((a, b) => b.v - a.v);
  scored.slice(0, 2).forEach((x) => (x.s.rare = 1));
}

const conf = feed.conference || {};
const out = {
  v: 1,
  source: inPath.split("/").pop(),
  licence: feed.cc_licence || "Programme data © ACM CHI, licensed under CC BY-NC-SA 4.0.",
  conf: {
    name: conf.name || `CHI ${conf.year || ""}`.trim(),
    year: conf.year,
    tz: conf.timeZoneName || "UTC",
    start: conf.startDate,
    end: conf.endDate,
    location: conf.location || "",
  },
  topics: TOPICS.map((t) => ({ n: t.n, c: t.c })),
  breaks: breaks.sort((a, b) => a[0] - b[0]),
  sessions,
  papers,
};
fs.writeFileSync(outPath, JSON.stringify(out));
const kb = Math.round(fs.statSync(outPath).size / 1024);
const tc = {};
sessions.forEach((s) => (tc[TOPICS[s.t].n] = (tc[TOPICS[s.t].n] || 0) + 1));
console.log(`${outPath}: ${sessions.length} sessions, ${Object.keys(papers).length} papers, ${breaks.length} breaks, ${sessions.filter((s) => s.rare).length} comets, ${kb} KB`);
console.log("topics:", tc);

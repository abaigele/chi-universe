/* CHI Universe: interface. */
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let view = "sky";
let listFilter = "now";
let preview = null;
let toastTimer = 0;

function reduceMotion() {
  if (STATE.reduce === true || STATE.reduce === false) return STATE.reduce;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3800);
}
const topicColor = (s) => PALETTE_HEX[topicOf(s).c];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;

/* ---------- Tabs ---------- */
const TABS = ["sky", "list", "planet", "meet"];
function showView(v, focusTab) {
  view = v;
  TABS.forEach((t) => {
    const tab = $("tab-" + t), panel = $("view-" + t), on = t === v;
    tab.setAttribute("aria-selected", on ? "true" : "false");
    tab.tabIndex = on ? 0 : -1;
    panel.hidden = !on;
  });
  if (focusTab) $("tab-" + v).focus();
  if (v === "list") renderList();
  if (v === "planet") renderPlanetTab();
  if (v === "meet") renderMeet();
  if (v === "sky") { SKY.resize(); refreshSkyLists(true); }
  if (v !== "meet") stopScan();
}
function initTabs() {
  TABS.forEach((t, i) => {
    const tab = $("tab-" + t);
    tab.addEventListener("click", () => showView(t));
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const n = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
        showView(n, true);
      }
    });
  });
  document.querySelectorAll("[data-goto]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); showView(a.dataset.goto); $("search").focus(); }));
}

/* ---------- Clock bar ---------- */
function initClockUI() {
  const sel = $("daySel");
  sel.innerHTML = DATA.days.map((d, i) => `<option value="${i}">${esc(d.label)}</option>`).join("");
  sel.addEventListener("change", () => { CLOCK.jumpToDay(+sel.value); afterTimeJump(); });
  $("playBtn").addEventListener("click", () => { CLOCK.playing = !CLOCK.playing; updateClockUI(); });
  $("speedSel").addEventListener("change", (e) => { CLOCK.speed = +e.target.value; });
  $("timeRange").addEventListener("input", (e) => { CLOCK.setMinuteOfDay(+e.target.value); afterTimeJump(); });
  if (!CLOCK.replay) { $("clockCtl").hidden = true; $("replayBadge").hidden = true; }
  $("replayBadge").textContent = "Replay of " + DATA.conf.name;
}
function afterTimeJump() { updateClockUI(); refreshSkyLists(true); if (view === "list") renderList(); refreshCard(true); }
function updateClockUI() {
  const now = CLOCK.now();
  $("clockLabel").textContent = `${fmtDayLong(now)}, ${fmtTime(now)} venue time`;
  $("playBtn").textContent = CLOCK.playing ? "❚❚" : "▶";
  $("playBtn").setAttribute("aria-label", CLOCK.playing ? "Pause time" : "Play time");
  $("daySel").value = String(CLOCK.dayIndex());
  if (document.activeElement !== $("timeRange")) $("timeRange").value = String(CLOCK.minuteOfDay());
}

/* ---------- Session card (sky) and list rows share this markup ---------- */
function sessionBody(s, now, collapsePapers) {
  const live = isLive(s, now), ended = hasEnded(s, now), saved = isSaved(s.id), att = isAttended(s.id);
  const cls = live ? "live" : ended ? "ended" : "soon";
  let acts = "";
  if (att) acts += `<p class="hint">You attended this one. It is one of your moons.</p>`;
  else if (live) acts += `<button type="button" class="primary" data-act="checkin" data-id="${s.id}">I'm here: check in</button>`;
  else if (!ended) acts += `<p class="hint">Check-in opens when it starts at ${fmtTime(s.s)}.</p>`;
  if (!att && !ended) acts += saved
    ? `<button type="button" data-act="unsave" data-id="${s.id}">Remove from my day</button>`
    : `<button type="button" data-act="save" data-id="${s.id}">Save to my day</button>`;
  const papers = (s.p || []).map((id) => [id, DATA.papers[id]]).filter((x) => x[1]);
  const shown = papers.slice(0, 30);
  const plist = shown.map(([id, p]) => `<li>
      <div class="pt">${esc(p.t)}</div>
      ${p.a ? `<div class="pa">${esc(p.a)}</div>` : ""}
      ${p.ab ? `<details><summary>Abstract</summary><p>${esc(p.ab)}</p></details>` : ""}
      <div class="pa">${p.d ? `<a href="${esc(p.d)}" target="_blank" rel="noopener">Paper in ACM DL</a>` : `<a href="https://dl.acm.org/action/doSearch?AllField=${encodeURIComponent(p.t)}" target="_blank" rel="noopener">Search ACM DL</a>`}${p.v ? ` · <a href="${esc(p.v)}" target="_blank" rel="noopener">Video</a>` : ""}</div>
    </li>`).join("");
  return `
    <p class="status ${cls}" data-status="${s.id}">${esc(statusText(s, now))}</p>
    ${s.rare ? `<p class="hint">Comet: ${s.cap && s.cap <= 150 ? `a small ${s.cap}-seat room, on a topic few others cover this hour` : "a topic few other sessions cover this hour"}. Attend for an icy moon and a crater.</p>` : ""}
    ${s.de ? `<p class="hint">${esc(s.de)}</p>` : ""}
    <div class="actions">${acts}</div>
    ${papers.length ? (() => {
      const inner = `<ul class="papers" aria-label="Papers in this session">${plist}</ul>${papers.length > shown.length ? `<p class="hint">And ${papers.length - shown.length} more.</p>` : ""}`;
      return collapsePapers ? `<details class="paperbox"><summary>${plural(papers.length, "paper")} in this session</summary>${inner}</details>` : inner;
    })() : ""}`;
}
function tagsHTML(s, now) {
  const t = topicOf(s);
  const tags = [`<li class="tag topic" style="--tc:${PALETTE_HEX[t.c]}">${esc(t.n)}</li>`];
  if (isLive(s, now)) tags.push(`<li class="tag live">Live</li>`);
  if (s.rare) tags.push(`<li class="tag comet">Comet</li>`);
  if (s.k === "keynote") tags.push(`<li class="tag comet">Keynote</li>`);
  if (isAttended(s.id)) tags.push(`<li class="tag moon">Moon</li>`);
  else if (isSaved(s.id)) tags.push(`<li class="tag saved">${hasEnded(s, now) ? "Missed" : "Saved"}</li>`);
  return `<ul class="tags">${tags.join("")}</ul>`;
}
const metaLine = (s) => `${fmtTime(s.s)}–${fmtTime(s.e)} · ${esc(s.r || "Room to be announced")} · ${esc(s.ty)}`;

let cardKey = "";
function cardStateKey(o, now) {
  if (!o) return "none";
  if (o.type === "s") { const s = DATA.byId.get(o.id); if (!s) return "x"; return [o.id, isLive(s, now), hasEnded(s, now), isSaved(s.id), isAttended(s.id)].join(":"); }
  if (o.type === "bh") return "bh:" + missedSessions(now).length;
  if (o.type === "p") return "p:" + o.id + ":" + STATE.met.length;
  return o.type + ":" + attendedSessions().length;
}
function refreshCard(force) {
  const now = CLOCK.now(), o = SKY.selected, key = cardStateKey(o, now);
  if (!force && key === cardKey) {
    if (o && o.type === "s") { const el = document.querySelector(`#card [data-status="${o.id}"]`); const s = DATA.byId.get(o.id); if (el && s) el.textContent = statusText(s, now); }
    return;
  }
  cardKey = key;
  const card = $("card");
  if (!o) { card.innerHTML = ""; return; }
  const close = `<button type="button" class="closeX" data-act="close" aria-label="Close">✕</button>`;
  if (o.type === "s") {
    const s = DATA.byId.get(o.id);
    if (!s) { card.innerHTML = ""; return; }
    card.innerHTML = `${close}<h2>${esc(s.n)}</h2><p class="meta">${metaLine(s)}</p>${tagsHTML(s, now)}${sessionBody(s, now, true)}`;
  } else if (o.type === "bh") {
    const m = missedSessions(now);
    card.innerHTML = `${close}<h2>Black hole</h2><p class="meta">Saved talks that ended before you checked in.</p>` +
      (m.length ? `<ul class="plain">${m.map((s) => `<li><span class="grow">${esc(s.n)}<br><span class="pa">${fmtDay(s.s)} ${fmtTime(s.s)}</span></span><button type="button" data-act="open" data-id="${s.id}">Papers</button></li>`).join("")}</ul>` : `<p>Nothing here. Save talks and check in when they start.</p>`);
  } else if (o.type === "me") {
    const u = unlocks();
    card.innerHTML = `${close}<h2>${esc(STATE.nick || "Your planet")}</h2><p>${plural(attendedSessions().length, "moon")}, ${plural(u.craters, "comet crater")}, ${plural(STATE.met.length, "person", "people")} met. ${u.rings ? "Rings unlocked." : "Rings unlock at 3 moons."}</p><div class="actions"><button type="button" data-goto-tab="planet">Customise my planet</button></div>`;
  } else if (o.type === "p") {
    const m = STATE.met[o.id];
    if (!m) { card.innerHTML = ""; return; }
    const sh = (m.shared || []).map((id) => DATA.byId.get(id)).filter(Boolean);
    card.innerHTML = `${close}<h2>${esc(m.nick)}</h2><p class="meta">Met on ${new Date(m.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</p>` +
      (sh.length ? `<p>You both attended:</p><ul class="plain">${sh.map((s) => `<li><span class="grow">${esc(s.n)}</span><button type="button" data-act="open" data-id="${s.id}">Open</button></li>`).join("")}</ul><p class="hint">Ask what they made of “${esc(sh[0].n)}”.</p>` : `<p>No shared moons yet. Find a talk to go to together.</p>`);
  }
}

/* ---------- Actions ---------- */
function skyVisible() { return view === "sky"; }
function doSave(id) {
  const s = DATA.byId.get(id); if (!s) return;
  STATE.saved[id] = Date.now(); saveState();
  const ast = SKY.free.get(id);
  if (ast) {
    const g = SKY.geo();
    SKY.tAngle.set(id, Math.atan2((ast.y - g.pc.y) / g.ty, (ast.x - g.pc.x) / g.tx));
    SKY.free.delete(id);
    if (skyVisible()) SKY.play("save", { id, from: { x: ast.x, y: ast.y } });
  }
  toast(isLive(s, CLOCK.now()) ? `Saved “${s.n}”. It is on now: check in when you are in the room.` : `Saved “${s.n}”. It orbits your planet until it starts.`);
  afterChange();
}
function doUnsave(id) { delete STATE.saved[id]; saveState(); toast("Removed from your day."); afterChange(); }
function doCheckIn(id) {
  const s = DATA.byId.get(id), now = CLOCK.now();
  if (!s || !isLive(s, now)) { toast("You can check in only while the session is live."); return; }
  const g = SKY.geo();
  let from = { x: g.pc.x + g.R + 4, y: g.pc.y - g.R };
  const ast = SKY.free.get(id);
  if (ast) { from = { x: ast.x, y: ast.y }; SKY.free.delete(id); }
  else if (isSaved(id)) from = SKY.tetherPos(id, g);
  const before = attendedSessions().length;
  STATE.att[id] = Date.now(); saveState();
  if (skyVisible()) SKY.play(s.rare ? "comet" : "checkin", { id, from });
  else if (s.rare) SKY.craterBorn[id] = SKY.t;
  const n = before + 1;
  toast(s.rare ? `Comet caught: an icy moon and a glowing crater.` : `Checked in. New moon: ${topicOf(s).n}.${n === 3 ? " Rings unlocked!" : ""}`);
  afterChange();
}
function doRemoveMoon(id) { delete STATE.att[id]; saveState(); toast("Moon removed."); afterChange(); }
function afterChange() {
  refreshCard(true);
  refreshSkyLists(true);
  if (view === "list") renderList();
  if (view === "planet") renderPlanetTab();
  if (view === "meet") renderMeet();
}
function initActions() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b) {
      const id = Number(b.dataset.id);
      switch (b.dataset.act) {
        case "save": doSave(id); break;
        case "unsave": doUnsave(id); break;
        case "checkin": doCheckIn(id); break;
        case "removemoon": doRemoveMoon(id); break;
        case "close": SKY.selected = null; refreshCard(true); break;
        case "open": SKY.selected = { type: "s", id }; showView("sky"); refreshCard(true); $("card").scrollIntoView({ block: "nearest" }); break;
        case "pick":
          SKY.selected = { type: b.dataset.type, id: b.dataset.type === "s" || b.dataset.type === "p" ? id : undefined };
          if (b.dataset.gotoTab) showView(b.dataset.gotoTab);
          refreshCard(true);
          $("card").scrollIntoView({ block: "nearest" });
          break;
        case "forget": STATE.met.splice(id, 1); saveState(); renderMeet(); break;
      }
      return;
    }
    const g = e.target.closest("[data-goto-tab]");
    if (g) showView(g.dataset.gotoTab);
  });
}

/* ---------- Sky side panels ---------- */
let skyListKey = "";
function refreshSkyLists(force) {
  const now = CLOCK.now();
  const free = [...SKY.free.entries()].filter(([, a]) => !a.leaving).map(([id]) => DATA.byId.get(id)).filter(Boolean)
    .sort((a, b) => (isLive(b, now) - isLive(a, now)) || a.s - b.s);
  const teth = tetheredSessions(now), missed = missedSessions(now);
  const brkNow = currentBreak(now);
  const key = (brkNow ? brkNow[1] : "-") + "|" + free.map((s) => s.id + (isLive(s, now) ? "L" : "")).join(",") + "|" + teth.map((s) => s.id + (isLive(s, now) ? "L" : "")).join(",") + "|" + missed.length + "|" + STATE.met.length;
  if (!force && key === skyListKey) return;
  skyListKey = key;
  const chip = (s, extra) => {
    const tag = s.k === "keynote" ? "KEYNOTE" : isLive(s, now) ? "LIVE" : s.rare ? "COMET" : "SOON " + fmtTime(s.s);
    return `<li><button type="button" data-act="pick" data-type="s" data-id="${s.id}"><span class="chip-tag" style="color:${isLive(s, now) ? "var(--live)" : s.rare ? "var(--comet)" : "var(--muted)"}">${tag}${s.rare && isLive(s, now) ? " · COMET" : ""}${extra || ""}</span>${esc(s.n)}</button></li>`;
  };
  $("skyList").innerHTML = free.length ? free.map((s) => chip(s)).join("") : `<li class="empty">Nothing in the sky right now. Move the clock or check the List view.</li>`;
  const orbit = teth.map((s) => chip(s, " · SAVED"));
  orbit.push(`<li><button type="button" data-act="pick" data-type="bh"><span class="chip-tag" style="color:var(--comet)">BLACK HOLE</span>${missed.length} missed</button></li>`);
  STATE.met.slice(-6).forEach((m) => orbit.push(`<li><button type="button" data-act="pick" data-type="p" data-id="${STATE.met.indexOf(m)}"><span class="chip-tag" style="color:var(--pink)">MET</span>${esc(m.nick)}</button></li>`));
  $("orbitList").innerHTML = orbit.join("");
  // summary for everyone, read by screen readers as the canvas description
  const liveN = free.filter((s) => isLive(s, now)).length;
  const sum = `${plural(free.length, "session")} in your sky, ${liveN} live now. You have ${plural(attendedSessions().length, "moon")}, ${plural(teth.length, "saved talk")} waiting and ${missed.length} in the black hole.`;
  $("skySummary").textContent = sum;
  $("sky").setAttribute("aria-label", "The sky at " + fmtTime(now) + ". " + sum);
  const brk = currentBreak(now);
  const bb = $("breakBanner");
  if (brk) {
    bb.hidden = false;
    bb.innerHTML = `<p><b>${brk[2]} until ${fmtTime(brk[1])}.</b> Swap codes with people you meet.</p><button type="button" data-goto-tab="meet">Meet</button>`;
  } else bb.hidden = true;
}

/* ---------- List ---------- */
const openRows = new Set();
let lastListRender = 0;
function listSessions(now) {
  const q = $("search").value.trim().toLowerCase();
  if (q.length >= 2) {
    const hits = DATA.sessions.filter((s) => {
      if (s.n.toLowerCase().includes(q) || (s.r || "").toLowerCase().includes(q)) return true;
      return (s.p || []).some((id) => { const p = DATA.papers[id]; return p && (p.t.toLowerCase().includes(q) || (p.a || "").toLowerCase().includes(q)); });
    });
    return { mode: "search", list: hits.slice(0, 60), more: Math.max(0, hits.length - 60) };
  }
  const today = dayKey(now);
  if (listFilter === "now") return { mode: "now", list: DATA.sessions.filter((s) => now < s.e && s.s < now + 100 * 60000) };
  if (listFilter === "day") return { mode: "day", list: DATA.sessions.filter((s) => dayKey(s.s) === today) };
  return { mode: "mine", list: DATA.sessions.filter((s) => isSaved(s.id) || isAttended(s.id)) };
}
function renderList() {
  lastListRender = performance.now();
  const now = CLOCK.now(), { mode, list, more } = listSessions(now);
  const box = $("list");
  if (!list.length) {
    box.innerHTML = `<p class="empty-note">${mode === "search" ? "No sessions match." : mode === "mine" ? "You have not saved or attended anything yet." : "Nothing on right now. Try Whole day, or move the clock."}</p>`;
    return;
  }
  const groups = new Map();
  for (const s of list) {
    const k = mode === "search" || mode === "mine" ? `${fmtDay(s.s)}, ${fmtTime(s.s)}–${fmtTime(s.e)}` : `${fmtTime(s.s)}–${fmtTime(s.e)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  let html = "";
  for (const [k, arr] of groups) {
    const live = isLive(arr[0], now);
    html += `<h2>${esc(k)}${live ? " · live now" : hasEnded(arr[0], now) ? " · ended" : ""}</h2>`;
    arr.sort((a, b) => (b.rare || 0) - (a.rare || 0) || a.n.localeCompare(b.n));
    for (const s of arr) {
      const open = openRows.has(s.id);
      html += `<details class="sess" data-row="${s.id}"${open ? " open" : ""}><summary><span class="sn">${esc(s.n)}</span><span class="meta">${esc(s.r || "")} · ${esc(s.ty)}</span>${tagsHTML(s, now)}</summary><div class="body">${open ? sessionBody(s, now) : ""}</div></details>`;
    }
  }
  if (more) html += `<p class="hint">${more} more matches. Narrow your search.</p>`;
  box.innerHTML = html;
}
function initList() {
  $("list").addEventListener("toggle", (e) => {
    const d = e.target.closest("details.sess"); if (!d) return;
    const id = Number(d.dataset.row);
    if (d.open) { openRows.add(id); const b = d.querySelector(".body"); if (!b.innerHTML.trim()) b.innerHTML = sessionBody(DATA.byId.get(id), CLOCK.now()); }
    else openRows.delete(id);
  }, true);
  let t = 0;
  $("search").addEventListener("input", () => { clearTimeout(t); t = setTimeout(renderList, 200); });
  document.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    listFilter = b.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    renderList();
  }));
}

/* ---------- My planet ---------- */
function renderPlanetTab() {
  $("bodyBtns").innerHTML = BODIES.map((b) => `<button type="button" data-body="${b.id}" aria-pressed="${STATE.planet.body === b.id}">${esc(b.n)}</button>`).join("");
  $("colorBtns").innerHTML = COLORWAYS.map((c) => `<button type="button" data-color="${c.id}" aria-pressed="${STATE.planet.color === c.id}"><span class="dot" style="--c:${PALETTE_HEX[(c.ramp || [0, 0, 6])[2]]}"></span>${esc(c.n)}</button>`).join("");
  const now = CLOCK.now(), moons = attendedSessions(), u = unlocks(), missed = missedSessions(now);
  const body = BODIES.find((b) => b.id === STATE.planet.body) || BODIES[0];
  $("planetStats").textContent = `${body.n}. ${body.t} ${plural(moons.length, "moon")}, ${plural(u.craters, "crater")}, ${plural(STATE.met.length, "person", "people")} met.`;
  $("nick").value = STATE.nick || "";
  $("unlockList").innerHTML = [
    ["Rings", u.rings ? "Unlocked" : `Attend ${3 - moons.length} more talk${3 - moons.length === 1 ? "" : "s"}`],
    ["Comet craters", u.craters ? `${u.craters} so far` : "Attend a comet session"],
    ["City lights", u.lights ? `${u.lights} ${u.lights === 1 ? "person" : "people"} met` : "Meet someone in the Meet tab"],
  ].map(([a, b]) => `<li><span class="grow"><b>${a}</b></span><span>${b}</span></li>`).join("");
  const counts = {};
  moons.forEach((s) => (counts[s.t] = (counts[s.t] || 0) + 1));
  $("topicBreakdown").innerHTML = moons.length ? `<ul class="tags">${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<li class="tag topic" style="--tc:${PALETTE_HEX[DATA.topics[t].c]}">${esc(DATA.topics[t].n)}: ${n}</li>`).join("")}</ul>` : "";
  $("moonList").innerHTML = moons.length
    ? moons.map((s) => `<li><span class="grow"><span class="dot" style="--c:${topicColor(s)}"></span>${esc(s.n)}<br><span class="pa">${fmtDay(s.s)} ${fmtTime(s.s)}${s.rare ? " · comet" : ""}</span></span><button type="button" data-act="open" data-id="${s.id}">Papers</button><button type="button" data-act="removemoon" data-id="${s.id}" aria-label="Remove moon: ${esc(s.n)}">Remove</button></li>`).join("")
    : `<li>No moons yet. Check in to a live session to get your first.</li>`;
  $("missedList").innerHTML = missed.length
    ? missed.map((s) => `<li><span class="grow">${esc(s.n)}<br><span class="pa">${fmtDay(s.s)} ${fmtTime(s.s)}</span></span><button type="button" data-act="open" data-id="${s.id}">Papers</button></li>`).join("")
    : `<li>Empty. Nothing missed.</li>`;
  $("reduceMotion").checked = reduceMotion();
}
function initPlanet() {
  preview = new Surface($("planetPreview"), 50, 50);
  $("bodyBtns").addEventListener("click", (e) => { const b = e.target.closest("[data-body]"); if (!b) return; STATE.planet.body = b.dataset.body; saveState(); renderPlanetTab(); });
  $("colorBtns").addEventListener("click", (e) => { const b = e.target.closest("[data-color]"); if (!b) return; STATE.planet.color = b.dataset.color; saveState(); renderPlanetTab(); });
  $("nick").addEventListener("input", (e) => { STATE.nick = e.target.value.slice(0, 24); saveState(); });
  $("reduceMotion").addEventListener("change", (e) => { STATE.reduce = e.target.checked; saveState(); SKY.free.clear(); SKY.lastSet = -99; });
  $("resetBtn").addEventListener("click", () => {
    if (!confirm("Clear your planet, moons, saved talks and people met from this device?")) return;
    resetState(); SKY.free.clear(); SKY.craterBorn = {}; SKY.selected = null; afterChange(); toast("Cleared. A fresh planet.");
  });
  $("posterBtn").addEventListener("click", savePoster);
}
function drawPreview() {
  const S = preview, u = unlocks(), t = reduceMotion() ? 0 : SKY.t;
  S.clear();
  for (let i = 0; i < 18; i++) S.px(hashId("pv" + i) * 50, hashId("pw" + i) * 50, i % 3 ? 13 : 6);
  const body = BODIES.find((b) => b.id === STATE.planet.body) || BODIES[0];
  const R = Math.round(13 * body.R);
  if (u.rings) S.rings(25, 25, R, false, 1);
  S.planet(25, 25, { body: body.id, ramp: SKY.ramp(STATE.planet.body, STATE.planet.color), R, t, craters: SKY.craters(), lights: u.lights * 4 });
  if (u.rings) S.rings(25, 25, R, true, 1);
  S.flush();
}
function savePoster() {
  const c = document.createElement("canvas");
  const S = new Surface(c, 160, 200), u = unlocks(), moons = attendedSessions();
  S.clear();
  for (let i = 0; i < 90; i++) S.px(hashId("ps" + i) * 160, hashId("pt" + i) * 200, [1, 13, 6, 7][i % 4]);
  const body = BODIES.find((b) => b.id === STATE.planet.body) || BODIES[0];
  const R = Math.round(24 * body.R), cx = 80, cy = 92;
  moons.forEach((s, i) => { const ring = i % 4, r = R + 10 + ring * 7, a = hashId(s.id + "m") * 6.28; if (Math.sin(a) < 0) S.moon(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.82, 2.4, s.rare ? 7 : topicOf(s).c, s.rare ? 12 : DARKER[topicOf(s).c]); });
  if (u.rings) S.rings(cx, cy, R, false, 1);
  S.planet(cx, cy, { body: body.id, ramp: SKY.ramp(STATE.planet.body, STATE.planet.color), R, t: 1.3, craters: SKY.craters(), lights: u.lights * 4 });
  if (u.rings) S.rings(cx, cy, R, true, 1);
  moons.forEach((s, i) => { const ring = i % 4, r = R + 10 + ring * 7, a = hashId(s.id + "m") * 6.28; if (Math.sin(a) >= 0) S.moon(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.82, 2.4, s.rare ? 7 : topicOf(s).c, s.rare ? 12 : DARKER[topicOf(s).c]); });
  STATE.met.slice(-6).forEach((m, i, arr) => { const a = -Math.PI / 2 - 1.2 + (arr.length < 2 ? 1.2 : (2.4 * i) / (arr.length - 1)); const px = cx + Math.cos(a) * 62, py = cy + Math.sin(a) * 50; S.ball(px, py, 5, SKY.ramp(m.body, m.color)); if ((m.shared || []).length) S.sparkle((cx + px) / 2, (cy + py) / 2, 0.8); });
  S.text("CHI UNIVERSE", 80, 6, 7, "c");
  S.text((STATE.nick || "MY PLANET").replace(/[^A-Za-z0-9 ]/g, "").slice(0, 30), 80, 14, 12, "c");
  S.text(`MOONS ${moons.length}  COMETS ${u.craters}  MET ${STATE.met.length}`, 80, 172, 6, "c");
  S.text((DATA.conf.name || "CHI") + (CLOCK.replay ? " REPLAY" : ""), 80, 182, 13, "c");
  S.flush();
  const big = document.createElement("canvas");
  big.width = 640; big.height = 800;
  const bx = big.getContext("2d");
  bx.imageSmoothingEnabled = false;
  bx.drawImage(c, 0, 0, 640, 800);
  big.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "chi-universe.png";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Picture saved.");
  });
}

/* ---------- Meet ---------- */
let scanStream = null, scanRaf = 0;
function renderMeet() {
  const code = myMeetCode();
  $("codeText").value = code;
  try {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"]; // names in any script
    const qr = qrcode(0, "M");
    qr.addData(code);
    qr.make();
    $("qrImg").src = qr.createDataURL(4, 2);
  } catch (e) { $("qrImg").alt = "Could not draw the code. Use the text version."; }
  const n = attendedSessions().length;
  $("qrNote").textContent = (STATE.nick ? `Shows as “${STATE.nick}”. ` : "No name set: add one in My planet. ") + `Carries your ${n} moon${n === 1 ? "" : "s"}.`;
  $("metList").innerHTML = STATE.met.length
    ? STATE.met.map((m, i) => {
      const sh = (m.shared || []).map((id) => DATA.byId.get(id)).filter(Boolean);
      return `<li><span class="grow"><b>${esc(m.nick)}</b><br><span class="pa">${sh.length ? "You share: " + sh.map((s) => esc(s.n)).join("; ") : "No shared moons yet"}</span></span><button type="button" data-act="pick" data-type="p" data-id="${i}" data-goto-tab="sky">Show</button><button type="button" data-act="forget" data-id="${i}">Forget</button></li>`;
    }).join("")
    : `<li>No one yet. Swap codes at the next coffee break.</li>`;
}
function handleCode(text) {
  const p = parseMeetCode(text);
  if (!p) { $("pasteErr").textContent = "That is not a CHI Universe code. It should start with CHIU1|"; return false; }
  if (p.ids.join(",") === Object.keys(STATE.att).map(Number).join(",") && (p.nick || "") === (STATE.nick || "") && p.nick) {
    $("pasteErr").textContent = "That is your own code."; return false;
  }
  $("pasteErr").textContent = "";
  const entry = recordMeeting(p);
  const sh = entry.shared.map((id) => DATA.byId.get(id)).filter(Boolean);
  showView("sky");
  SKY.play("meet", {});
  SKY.selected = { type: "p", id: STATE.met.length - 1 };
  refreshCard(true);
  refreshSkyLists(true);
  toast(sh.length ? `You met ${entry.nick}. You share ${sh.length} moon${sh.length === 1 ? "" : "s"}.` : `You met ${entry.nick}. No shared moons yet.`);
  return true;
}
async function startScan() {
  $("pasteErr").textContent = "";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("pasteErr").textContent = "This browser cannot open the camera. Paste the code instead."; return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  } catch (e) { $("pasteErr").textContent = "Camera not available or permission denied. Paste the code instead."; return; }
  const v = $("scanVideo");
  v.srcObject = scanStream;
  $("scanBox").hidden = false;
  await v.play().catch(() => {});
  const c = document.createElement("canvas"), cx = c.getContext("2d", { willReadFrequently: true });
  const loop = () => {
    if (!scanStream) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const k = Math.min(1, 640 / v.videoWidth);
      c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
      cx.drawImage(v, 0, 0, c.width, c.height);
      const img = cx.getImageData(0, 0, c.width, c.height);
      const hit = jsQR(img.data, c.width, c.height, { inversionAttempts: "dontInvert" });
      if (hit && hit.data && hit.data.startsWith("CHIU1|")) { stopScan(); handleCode(hit.data); return; }
    }
    scanRaf = requestAnimationFrame(loop);
  };
  loop();
}
function stopScan() {
  cancelAnimationFrame(scanRaf);
  if (scanStream) { scanStream.getTracks().forEach((t) => t.stop()); scanStream = null; }
  const box = $("scanBox"); if (box) box.hidden = true;
}
function demoMeeting() {
  const mine = Object.keys(STATE.att).map(Number);
  const now = CLOCK.now();
  const pool = DATA.sessions.filter((s) => s.s < now && !isAttended(s.id));
  const others = [];
  for (let i = 0; i < 4 && pool.length; i++) others.push(pool[Math.floor(Math.random() * pool.length)].id);
  const ids = mine.slice(0, 2).concat(others);
  const b = BODIES[Math.floor(Math.random() * BODIES.length)].id;
  const names = ["Demo Nova", "Demo Vega", "Demo Lyra", "Demo Orion"];
  const code = ["CHIU1", names[STATE.met.length % names.length], b, COLORWAYS[1 + Math.floor(Math.random() * 6)].id, ids.map((x) => x.toString(36)).join(",")].join("|");
  handleCode(code);
}
function initMeet() {
  $("scanBtn").addEventListener("click", startScan);
  $("scanStop").addEventListener("click", stopScan);
  $("demoMeet").addEventListener("click", demoMeeting);
  $("pasteAdd").addEventListener("click", () => { if (handleCode($("pasteCode").value)) $("pasteCode").value = ""; });
  $("pasteCode").addEventListener("input", () => { $("pasteErr").textContent = ""; });
  $("copyCode").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("codeText").value); toast("Code copied."); }
    catch (e) { $("codeText").select(); toast("Select the text and copy it."); }
  });
}

/* ---------- Boot ---------- */
async function boot() {
  loadState();
  try { await loadData(); }
  catch (e) {
    $("clockLabel").textContent = "Could not load the programme. If you opened this file directly, run it from a web server (see README).";
    return;
  }
  initClock();
  initTabs();
  initClockUI();
  initActions();
  initList();
  initPlanet();
  initMeet();
  $("aboutBtn").addEventListener("click", () => $("about").showModal());
  SKY.reduce = reduceMotion();
  SKY.init($("sky"));
  SKY.onPick = () => { refreshCard(true); };
  updateClockUI();
  refreshSkyLists(true);
  if (!STATE.seenIntro) { STATE.seenIntro = true; saveState(); setTimeout(() => $("about").showModal(), 400); }
  let last = performance.now(), acc = 0, lastDay = CLOCK.dayIndex();
  const end = DATA.days.length ? DATA.sessions.reduce((m, s) => Math.max(m, s.e), 0) : 0;
  const frame = (nowMs) => {
    const dt = Math.min(0.05, (nowMs - last) / 1000);
    last = nowMs;
    CLOCK.tick(dt * 1000);
    if (CLOCK.replay && CLOCK.sim > end + 30 * 60000) { CLOCK.sim = end + 30 * 60000; CLOCK.playing = false; }
    SKY.reduce = reduceMotion();
    SKY.update(dt);
    if (view === "sky") SKY.render();
    if (view === "planet") drawPreview();
    acc += dt;
    if (acc > 0.5) {
      acc = 0;
      updateClockUI();
      if (view === "sky") { refreshSkyLists(false); refreshCard(false); }
      if (view === "list" && performance.now() - lastListRender > 30000 && !document.activeElement.closest("#list")) renderList();
      const d = CLOCK.dayIndex();
      if (d !== lastDay) { lastDay = d; if (view === "list") renderList(); }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
boot();

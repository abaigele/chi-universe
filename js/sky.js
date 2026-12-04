/* CHI Universe: the sky. Sessions are asteroids, saved ones are tethered,
   attended ones are moons, missed ones fall into the black hole, people you
   meet orbit with you around the talk you share. */
"use strict";

const SKY = {
  surf: null, canvas: null, scale: 2, W: 190, H: 230,
  t: 0, // real seconds since start (drives motion)
  free: new Map(), // id -> asteroid
  tAngle: new Map(), // id -> tether angle
  hidden: new Set(), // ids hidden while an animation carries them
  craterBorn: {}, // sessionId -> t when the crater appeared
  anims: [], anim: null,
  selected: null, hover: null,
  lastSet: -99, lastSim: 0, prevTeth: new Set(), prevMoons: 0,
  reduce: false,
  onPick: null,

  init(canvas) {
    this.canvas = canvas;
    this.surf = new Surface(canvas, 10, 10);
    this.resize();
    this.prevTeth = new Set(tetheredSessions(CLOCK.now()).map((s) => s.id));
    this.prevMoons = attendedSessions().length;
    this.lastSim = CLOCK.now();
    canvas.addEventListener("pointerdown", (e) => this.onPointer(e, true));
    canvas.addEventListener("pointermove", (e) => this.onPointer(e, false));
    canvas.addEventListener("pointerleave", () => { this.hover = null; });
    window.addEventListener("resize", () => this.resize());
  },
  resize() {
    const cw = this.canvas.clientWidth || 360;
    this.scale = cw >= 640 ? 3 : 2;
    const ch = Math.min(Math.max(window.innerHeight * 0.56, 300), 560);
    this.W = Math.floor(cw / this.scale);
    this.H = Math.floor(ch / this.scale);
    this.surf.resize(this.W, this.H);
    this.canvas.style.height = this.H * this.scale + "px";
    // re-place asteroids that are now off screen
    for (const a of this.free.values()) { a.x = Math.min(a.x, this.W - 4); a.y = Math.min(a.y, this.H - 4); }
  },
  geo() {
    const W = this.W, H = this.H, m = Math.min(W, H);
    const body = BODIES.find((b) => b.id === STATE.planet.body) || BODIES[0];
    const R = Math.round(Math.max(11, Math.min(18, m * 0.075)) * body.R);
    return {
      pc: { x: Math.round(W / 2), y: Math.round(H * 0.52) },
      R,
      tx: m * 0.36, ty: m * 0.3, // tether orbit
      moonBase: R + 9, moonStep: 6,
      bh: { x: W - 16, y: H - 12 },
      partR: m * 0.43,
    };
  },

  /* ---------- which sessions are in the sky ---------- */
  cap() { return this.W * this.H < 42000 ? 14 : 20; },
  computeSet(now) {
    const interest = {};
    attendedSessions().forEach((s) => (interest[s.t] = (interest[s.t] || 0) + 1));
    const epoch = Math.floor(this.t / 40);
    const cands = [];
    for (const s of DATA.sessions) {
      if (now < s.s - 45 * 60000 || now >= s.e) continue;
      if (isSaved(s.id) || isAttended(s.id)) continue;
      let v = 0;
      if (isLive(s, now)) v += 3;
      if (s.rare) v += 2;
      if (s.k === "keynote") v += 6;
      if (interest[s.t]) v += 1.5;
      v += hashId(s.id + ":" + epoch) * 2.2;
      if (this.selected && this.selected.type === "s" && this.selected.id === s.id) v += 100;
      cands.push({ s, v });
    }
    cands.sort((a, b) => b.v - a.v);
    return cands.slice(0, this.cap()).map((c) => c.s);
  },
  syncFree(now, scatter) {
    const want = this.computeSet(now);
    const ids = new Set(want.map((s) => s.id));
    for (const [id, a] of this.free) if (!ids.has(id)) a.leaving = true;
    for (const s of want) {
      const a = this.free.get(s.id);
      if (a) { a.leaving = false; continue; }
      this.free.set(s.id, this.spawn(s, scatter));
    }
  },
  spawn(s, scatter) {
    const W = this.W, H = this.H, h = hashId(s.id);
    const j = Array.from({ length: 8 }, (_, i) => (hashId(s.id + "j" + i) - 0.5) * 3);
    if (this.reduce) { // still positions, spread around the planet
      const g = this.geo();
      const a = h * Math.PI * 2, r = g.tx * 0.8 + hashId(s.id + "r") * Math.min(W, H) * 0.12;
      return { id: s.id, x: Math.max(8, Math.min(W - 8, g.pc.x + Math.cos(a) * r * 1.15)), y: Math.max(12, Math.min(H - 20, g.pc.y + Math.sin(a) * r)), vx: 0, vy: 0, rot: h * 6, j };
    }
    if (scatter) { // place across the sky, clear of the planet
      const g = this.geo();
      let x = 0, y = 0;
      for (let k = 0; k < 20; k++) {
        x = 8 + Math.random() * (W - 16); y = 12 + Math.random() * (H - 34);
        if (Math.hypot(x - g.pc.x, y - g.pc.y) > g.R + 24) break;
      }
      const an = Math.random() * Math.PI * 2, sp0 = 0.08 + Math.random() * 0.08;
      return { id: s.id, x, y, vx: Math.cos(an) * sp0, vy: Math.sin(an) * sp0, rot: h * 6, j };
    }
    const side = Math.floor(h * 4), sp = 0.12 + hashId(s.id + "v") * 0.1, ang = (hashId(s.id + "a") - 0.5) * 1.2;
    let x, y, vx, vy;
    if (side === 0) { x = -6; y = h * H; vx = sp * Math.cos(ang); vy = sp * Math.sin(ang); }
    else if (side === 1) { x = W + 6; y = hashId(s.id + "y") * H; vx = -sp * Math.cos(ang); vy = sp * Math.sin(ang); }
    else if (side === 2) { y = -6; x = hashId(s.id + "x") * W; vy = sp * Math.cos(ang); vx = sp * Math.sin(ang); }
    else { y = H + 6; x = hashId(s.id + "x") * W; vy = -sp * Math.cos(ang); vx = sp * Math.sin(ang); }
    return { id: s.id, x, y, vx, vy, rot: h * 6, j };
  },

  /* ---------- positions ---------- */
  tetherPos(id, g) {
    if (!this.tAngle.has(id)) this.tAngle.set(id, hashId(id + "t") * Math.PI * 2);
    const a = this.tAngle.get(id);
    return { x: g.pc.x + Math.cos(a) * g.tx, y: g.pc.y + Math.sin(a) * g.ty, a };
  },
  moonPos(i, s, g, me) {
    const ring = i % 4, r = g.moonBase + ring * g.moonStep;
    const spd = this.reduce ? 0 : 0.35 * (1 - ring * 0.18);
    const a = hashId(s.id + "m") * Math.PI * 2 + this.t * spd;
    return { x: me.x + Math.cos(a) * r, y: me.y + Math.sin(a) * r * 0.82, a };
  },
  partnerPos(i, g) {
    const n = Math.min(6, STATE.met.length);
    const span = Math.PI * 0.9;
    const a = -Math.PI / 2 - span / 2 + (n <= 1 ? span / 2 : (span * i) / (n - 1));
    return { x: g.pc.x + Math.cos(a) * g.partR * 1.1, y: g.pc.y + Math.sin(a) * g.partR * 0.95 };
  },
  ramp(body, color) {
    const cw = COLORWAYS.find((c) => c.id === color);
    return cw && cw.ramp ? cw.ramp : (BODIES.find((b) => b.id === body) || BODIES[0]).ramp;
  },
  craters() {
    return attendedSessions().filter((s) => s.rare).map((s) => ({
      lon: (hashId(s.id + "lon") - 0.5) * 2.6, lat: (hashId(s.id + "lat") - 0.5) * 1.1,
      born: this.craterBorn[s.id] != null ? this.craterBorn[s.id] : -99,
    }));
  },

  /* ---------- animations ---------- */
  play(type, data) {
    const D = { save: 0.9, checkin: 1.0, comet: 1.8, miss: 1.4, meet: 2.1, rings: 1.3 };
    const a = Object.assign({ type, dur: D[type] * (this.reduce ? 0.35 : 1) }, data);
    if (a.id != null) this.hidden.add(a.id);
    this.anims.push(a);
  },
  stepAnims() {
    if (!this.anim && this.anims.length) { this.anim = this.anims.shift(); this.anim.t0 = this.t; }
    const a = this.anim;
    if (a && this.t - a.t0 >= a.dur) {
      if (a.id != null) this.hidden.delete(a.id);
      if (a.type === "comet") this.craterBorn[a.id] = this.t;
      this.anim = null;
      if (a.done) a.done();
    }
  },

  /* ---------- per frame ---------- */
  update(dt) {
    const now = CLOCK.now();
    this.t += dt;
    const jumped = Math.abs(now - this.lastSim) > 20 * 60000 || now < this.lastSim;
    if (this.t - this.lastSet > 1.2 || jumped) { this.syncFree(now, jumped || this.free.size === 0); this.lastSet = this.t; }
    // saved talks that just ended without a check-in fall into the black hole
    const teth = new Set(tetheredSessions(now).map((s) => s.id));
    if (!jumped) {
      for (const id of this.prevTeth) {
        if (!teth.has(id) && isSaved(id) && !isAttended(id)) {
          const g = this.geo();
          this.play("miss", { id, from: this.tetherPos(id, g) });
        }
      }
    }
    this.prevTeth = teth;
    const moons = attendedSessions().length;
    if (moons >= 3 && this.prevMoons < 3) this.play("rings", {});
    this.prevMoons = moons;
    this.lastSim = now;
    this.stepAnims();
    if (this.reduce) { for (const [id, a] of this.free) if (a.leaving) this.free.delete(id); return; }
    const g = this.geo(), W = this.W, H = this.H, f = dt * 60;
    for (const [id, a] of this.free) {
      if (a.leaving) {
        a.vx *= 1.02; a.vy *= 1.02;
        if (Math.abs(a.vx) + Math.abs(a.vy) < 0.3) { const d = Math.hypot(a.x - g.pc.x, a.y - g.pc.y) || 1; a.vx += ((a.x - g.pc.x) / d) * 0.05; a.vy += ((a.y - g.pc.y) / d) * 0.05; }
        a.x += a.vx * f; a.y += a.vy * f;
        if (a.x < -10 || a.y < -10 || a.x > W + 10 || a.y > H + 10) this.free.delete(id);
        continue;
      }
      const sel = this.selected && this.selected.type === "s" && this.selected.id === id;
      if (sel) { a.vx *= 0.9; a.vy *= 0.9; }
      else {
        a.vx += (Math.random() - 0.5) * 0.012; a.vy += (Math.random() - 0.5) * 0.012;
        const dx = a.x - g.pc.x, dy = a.y - g.pc.y, d = Math.hypot(dx, dy) || 1;
        if (d < g.R + 26) { a.vx += (dx / d) * 0.02; a.vy += (dy / d) * 0.02; }
        const s = Math.hypot(a.vx, a.vy) || 1, lo = 0.06, hi = 0.22;
        if (s > hi) { a.vx *= hi / s; a.vy *= hi / s; }
        if (s < lo) { a.vx *= lo / s; a.vy *= lo / s; }
      }
      a.x += a.vx * f; a.y += a.vy * f; a.rot += 0.01 * f;
      if (a.x < 6 && a.vx < 0) a.vx = Math.abs(a.vx);
      if (a.x > W - 6 && a.vx > 0) a.vx = -Math.abs(a.vx);
      if (a.y < 10 && a.vy < 0) a.vy = Math.abs(a.vy);
      if (a.y > H - 22 && a.vy > 0) a.vy = -Math.abs(a.vy);
    }
    for (const [id, ang] of this.tAngle) this.tAngle.set(id, ang + dt * 0.04);
  },

  render() {
    const S = this.surf, now = CLOCK.now(), g = this.geo(), t = this.reduce ? 0 : this.t;
    const a = this.anim, p = a ? clamp01((this.t - a.t0) / a.dur) : 0, ty = a ? a.type : null;
    S.clear();
    // stars
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(hashId("sx" + i) * this.W), y = Math.floor(hashId("sy" + i) * this.H);
      const c = [1, 13, 13, 6, 7][Math.floor(hashId("sc" + i) * 5)];
      if (!this.reduce && hashId("st" + i) < 0.25 && Math.sin(t * 3 + i) < -0.4) continue;
      S.px(x, y, c);
    }
    // coffee break meteor streaks
    const brk = currentBreak(now);
    if (brk && !this.reduce) {
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.35 + i / 3) % 1, x0 = hashId("m" + i + Math.floor(t * 0.35 + i / 3)) * this.W;
        const x = x0 + ph * 40, y = ph * this.H * 0.8;
        S.line(x, y, x - 5, y - 5, 6); S.px(x, y, 7);
      }
    }
    // black hole
    const missed = missedSessions(now);
    S.blackHole(g.bh.x, g.bh.y, ty === "miss" && p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) : 0, missed.length);
    if (this.selected && this.selected.type === "bh") S.ring(g.bh.x, g.bh.y, 14, 12, 0.6);
    if (ty === "comet" && !this.reduce) { const k = p > 0.2 && p < 0.8 ? Math.sin(((p - 0.2) / 0.6) * Math.PI) : 0; if (k > 0) S.dim(k * 0.7); }

    // partners and shared-talk stars
    const metShown = STATE.met.slice(-6);
    metShown.forEach((m, i) => {
      if (ty === "meet" && i === metShown.length - 1) return;
      const pp = this.partnerPos(i, g);
      this.drawPartner(S, m, pp, g, t, i);
    });

    // asteroids
    for (const [id, ast] of this.free) {
      const s = DATA.byId.get(id);
      if (!s || this.hidden.has(id)) continue;
      this.drawAsteroid(S, s, ast.x, ast.y, ast.rot, ast.j, now, t);
    }

    // tethered talks
    for (const s of tetheredSessions(now)) {
      if (this.hidden.has(s.id)) continue;
      const tp = this.tetherPos(s.id, g);
      S.line(g.pc.x, g.pc.y, tp.x, tp.y, isLive(s, now) ? 3 : 5, [3, 1]);
      if (isLive(s, now)) {
        S.ring(tp.x, tp.y, 6 + (this.reduce ? 0 : Math.sin(t * 4)), 11, 0.7);
        S.text("LIVE", tp.x, tp.y + 7, 11, "c");
      }
      S.rock(tp.x, tp.y, 3.6, this.jit(s.id), 0, hashId(s.id) * 6, 6, 5, 0.75);
    }

    // planet, rings, moons
    const un = unlocks();
    const me = { x: g.pc.x, y: g.pc.y };
    const ringOp = un.rings ? (ty === "rings" ? clamp01((p - 0.6) / 0.4) : 1) : 0;
    const moonsList = attendedSessions();
    for (let i = 0; i < Math.min(4, moonsList.length); i++) { const r = g.moonBase + i * g.moonStep; S.oval(me.x, me.y, r, r * 0.82, 1, 5); }
    const ramp = this.ramp(STATE.planet.body, STATE.planet.color);
    // moons behind the planet first
    const moonDraw = (front) => moonsList.forEach((s, i) => {
      if (this.hidden.has(s.id)) return;
      const q = this.moonPos(i, s, g, me);
      if ((Math.sin(q.a) >= 0) !== front) return;
      this.drawMoon(S, s, q);
    });
    moonDraw(false);
    if (ringOp > 0) S.rings(me.x, me.y, g.R, false, ringOp);
    S.planet(me.x, me.y, { body: STATE.planet.body, ramp, R: g.R, t, craters: this.craters(), lights: un.lights * 4 });
    if (ringOp > 0) S.rings(me.x, me.y, g.R, true, ringOp);
    moonDraw(true);
    if (this.selected && this.selected.type === "me") S.ring(me.x, me.y, g.R + 4, 12, 0.6);
    S.text(STATE.nick ? STATE.nick.slice(0, 12) : "YOU", me.x, me.y + g.R + 5, 6, "c");

    // animations
    if (a) this.drawAnim(S, a, p, g, me, now, t);
    if (ty === "rings") {
      const rx = g.R * 1.9, ry = g.R * 0.42, e = ease(p), fade = clamp01((p - 0.75) / 0.25) * 0.85;
      for (let i = 0; i < 45; i++) {
        const a0 = hashId("ra" + i) * 6.28, r0 = g.R + hashId("rr" + i) * 30, k = 0.65 + hashId("rk" + i) * 0.35, af = a0 + 1.5 * e;
        const x = lerp(me.x + Math.cos(a0) * r0, me.x + Math.cos(af) * rx * k, e), y = lerp(me.y + Math.sin(a0) * r0 * 0.82, me.y + Math.sin(af) * ry * k, e);
        if (thr(Math.floor(x), Math.floor(y)) >= fade) S.px(x, y, 15);
      }
    }

    // selection and hover labels
    const lab = (o, c) => {
      const pos = this.posOf(o, g, me, now);
      if (!pos) return;
      const s = o.type === "s" ? DATA.byId.get(o.id) : null;
      const name = s ? s.n : o.type === "bh" ? "Missed talks" : o.type === "me" ? "Your planet" : o.type === "p" ? (STATE.met[o.id] || {}).nick || "" : "";
      const max = Math.floor((this.W - 8) / 4);
      S.label(name.length > max ? name.slice(0, max - 1) + "." : name, pos.x, pos.y - 13, c);
    };
    if (this.hover && !(this.selected && this.hover.type === this.selected.type && this.hover.id === this.selected.id)) lab(this.hover, 6);
    if (this.selected) {
      const pos = this.posOf(this.selected, g, me, now);
      if (pos && this.selected.type === "s") S.ring(pos.x, pos.y, 7.5, 12, 1);
      lab(this.selected, 7);
    }

    // HUD
    S.text("MOONS " + moonsList.length, 3, 3, 6);
    S.text(fmtTime(now), this.W - 3, 3, 6, "r");
    if (brk) S.text(brk[2] === "Lunch" ? "LUNCH" : "COFFEE BREAK", this.W / 2, 3, (Math.floor(this.t * 2) % 2 && !this.reduce) ? 10 : 9, "c");
    if (CLOCK.replay) S.text("REPLAY", 3, this.H - 7, 5);
    S.flush();
  },
  jit(id) { return Array.from({ length: 8 }, (_, i) => (hashId(id + "j" + i) - 0.5) * 3); },
  drawAsteroid(S, s, x, y, rot, j, now, t) {
    const live = isLive(s, now);
    if (s.k === "keynote") {
      S.disc(x, y, 3.5, 10); S.sparkle(x, y, 0.8 + (this.reduce ? 0 : 0.2 * Math.sin(t * 3)));
      return;
    }
    if (s.rare) { // comet tail points away from the planet
      const g = this.geo(), dx = x - g.pc.x, dy = y - g.pc.y, d = Math.hypot(dx, dy) || 1;
      for (let k = 1; k <= 7; k++) S.px(x + (dx / d) * k * 1.3, y + (dy / d) * k * 1.3, k < 3 ? 10 : k < 5 ? 9 : 4);
    }
    if (live) S.ring(x, y, 5.5 + (this.reduce ? 0 : 0.6 * Math.sin(t * 3 + s.id)), 11, 0.55);
    const cl = s.rare ? 10 : live ? 6 : 13, cd = s.rare ? 9 : live ? 5 : 1;
    S.rock(x, y, 3.6, j, 0, rot, cl, cd);
  },
  drawMoon(S, s, q) {
    const c = topicOf(s).c;
    if (s.rare) {
      for (let k = 1; k <= 3; k++) S.px(q.x + Math.sin(q.a) * k * 1.2, q.y - Math.cos(q.a) * k, k < 2 ? 12 : 1);
      S.moon(q.x, q.y, 2.6, 7, 12);
    } else S.moon(q.x, q.y, 2.3, c, DARKER[c]);
    if (this.selected && this.selected.type === "s" && this.selected.id === s.id) S.ring(q.x, q.y, 5, 12, 1);
  },
  drawPartner(S, m, pp, g, t, i) {
    const shared = (m.shared || []).length;
    if (shared) {
      const mx = (g.pc.x + pp.x) / 2, my = (g.pc.y + pp.y) / 2;
      S.ring(mx, my, Math.hypot(pp.x - g.pc.x, pp.y - g.pc.y) / 2, 1, 0.35);
      S.sparkle(mx, my, 0.7 + (this.reduce ? 0 : 0.25 * Math.sin(t * 4 + i)));
    } else S.line(g.pc.x, g.pc.y, pp.x, pp.y, 1, [2, 3]);
    S.ball(pp.x, pp.y, 6, this.ramp(m.body, m.color));
    const nm = (m.nick || "").replace(/[^A-Za-z0-9 ]/g, "").slice(0, 8);
    if (nm) S.text(nm, pp.x, pp.y + 8, 6, "c");
    if (this.selected && this.selected.type === "p" && this.selected.id === STATE.met.indexOf(m)) S.ring(pp.x, pp.y, 9, 12, 1);
  },
  drawAnim(S, a, p, g, me, now, t) {
    if (a.type === "save") {
      const T = this.tetherPos(a.id, g), F = a.from;
      if (p < 0.35) {
        const q = ease(p / 0.35), tx = lerp(me.x, F.x, q), tyy = lerp(me.y, F.y, q);
        S.line(me.x, me.y, tx, tyy, 12); S.px(tx, tyy, 7);
        S.rock(F.x, F.y, 3.6, this.jit(a.id), 0, 0, 6, 5);
      } else {
        const q = (p - 0.35) / 0.65, b = backOut(q), x = lerp(F.x, T.x, b), y = lerp(F.y, T.y, b);
        S.line(me.x, me.y, x, y, q > 0.5 ? 5 : 12, q > 0.6 ? [3, 1] : null);
        S.rock(x, y, 3.6, this.jit(a.id), 0, q * 1.5, 6, 5);
      }
    } else if (a.type === "checkin" || a.type === "comet") {
      const s = DATA.byId.get(a.id); if (!s) return;
      const list = attendedSessions(), i = list.findIndex((x) => x.id === a.id);
      const target = i >= 0 ? this.moonPos(i, s, g, me) : me;
      const F = a.from, e = ease(p);
      if (a.type === "comet") {
        // spiral in from where it was, shatter into an icy moon
        const pp = Math.min(p, 0.82) / 0.82, ee = 1 - Math.pow(1 - pp, 2.2);
        const a0 = Math.atan2(F.y - me.y, F.x - me.x), r0 = Math.hypot(F.x - me.x, F.y - me.y);
        const ang = a0 + Math.PI * 2 * ee, rr = lerp(r0, Math.hypot(target.x - me.x, target.y - me.y), ee);
        const hx = me.x + Math.cos(ang) * rr, hy = me.y + Math.sin(ang) * rr * 0.9;
        if (p < 0.82) {
          for (let k = 1; k <= 10; k++) { const a2 = ang - k * 0.09; const r2 = rr + k * 0.6; S.px(me.x + Math.cos(a2) * r2, me.y + Math.sin(a2) * r2 * 0.9, k < 3 ? 10 : k < 6 ? 9 : k < 8 ? 8 : 2); }
          S.disc(hx, hy, 2.2, 10); S.px(hx, hy, 7);
        } else {
          const q = (p - 0.82) / 0.18;
          for (let k = 0; k < 10; k++) { const an = k * 0.628, d = 3 + 12 * q; for (let s2 = d * 0.5; s2 <= d; s2 += 1.5) S.px(target.x + Math.cos(an) * s2, target.y + Math.sin(an) * s2, k % 2 ? 12 : 7); }
          S.moon(target.x, target.y, 2.6 * ease(q), 7, 12);
          S.ring(target.x, target.y, 3 + 12 * q, 10, 1 - q);
        }
        return;
      }
      const x = lerp(F.x, target.x, e), y = lerp(F.y, target.y, e);
      if (p < 0.7) S.line(me.x, me.y, x, y, 11, [3, 1]);
      const hk = p > 0.15 && p < 0.65 ? Math.sin(((p - 0.15) / 0.5) * Math.PI) : 0;
      if (hk > 0) { S.ring(x, y, 5 + hk * 2, 9, hk * 0.8); S.ring(x, y, 4 + hk * 2, 8, hk * 0.5); }
      const c = topicOf(s).c;
      const st = p < 0.3 ? [6, 5] : p < 0.48 ? [10, 9] : p < 0.62 ? [9, 8] : [c, DARKER[c]];
      S.rock(x, y, lerp(3.6, 2.3, e), this.jit(a.id), e, 0, st[0], st[1]);
      if (p > 0.75) { const q = (p - 0.75) / 0.25; S.ring(x, y, lerp(3, 11, q), c, 1 - q); }
    } else if (a.type === "miss") {
      const P0 = a.from, bh = g.bh, dx = bh.x - P0.x, dy = bh.y - P0.y, P1 = { x: P0.x + dx * 0.22, y: P0.y + dy * 0.22 };
      if (p < 0.35) {
        const q = ease(p / 0.35), sh = this.reduce ? 0 : Math.round(Math.sin(p * 90) * q * 1.2), x = P0.x + dx * 0.22 * q + sh, y = P0.y + dy * 0.22 * q;
        S.line(me.x, me.y, x, y, q > 0.5 ? 8 : 5);
        S.rock(x, y, 3.6, this.jit(a.id), 0, 0, 6, 5);
      } else {
        const q = (p - 0.35) / 0.65, e = easeInOut(q), ang = -3 * Math.PI * e, rx = P1.x - bh.x, ry = P1.y - bh.y, sc = 1 - e;
        const x = bh.x + (rx * Math.cos(ang) - ry * Math.sin(ang)) * sc, y = bh.y + (rx * Math.sin(ang) + ry * Math.cos(ang)) * sc;
        if (p < 0.6) { const r = (p - 0.35) / 0.25, mx = (me.x + P1.x) / 2, my = (me.y + P1.y) / 2; S.line(me.x, me.y, lerp(mx, me.x, r), lerp(my, me.y, r), 8, [2, 1]); }
        const st = e < 0.4 ? [6, 5] : e < 0.7 ? [14, 8] : [8, 2];
        S.rock(x, y, Math.max(0.8, 3.6 * (1 - 0.8 * e)), this.jit(a.id), 0, 12 * e, st[0], st[1], 1 - clamp01((q - 0.85) / 0.15));
      }
    } else if (a.type === "meet") {
      const idx = STATE.met.slice(-6).length - 1, m = STATE.met[STATE.met.length - 1];
      if (!m) return;
      const T = this.partnerPos(idx, g), mx = (me.x + T.x) / 2, my = (me.y + T.y) / 2;
      let pos;
      if (p < 0.3) { const q = ease(p / 0.3); pos = { x: lerp(T.x + (T.x - me.x) * 2, T.x, q), y: lerp(T.y + (T.y - me.y) * 2, T.y, q) }; }
      else if (p < 0.85) {
        const q = easeInOut((p - 0.3) / 0.55), th = q * Math.PI * 2, c = Math.cos(th), n = Math.sin(th), vx = (T.x - mx), vy = (T.y - my);
        pos = { x: mx + vx * c - vy * n, y: my + vx * n + vy * c };
      } else pos = T;
      S.ball(pos.x, pos.y, 6, this.ramp(m.body, m.color));
      if (p >= 0.85) { const q = (p - 0.85) / 0.15; S.sparkle(mx, my, ease(q)); S.ring(mx, my, 3 + 16 * q, 10, 1 - q); }
    }
  },
  posOf(o, g, me, now) {
    if (o.type === "s") {
      const ast = this.free.get(o.id);
      if (ast && !ast.leaving) return ast;
      const s = DATA.byId.get(o.id); if (!s) return null;
      if (isAttended(o.id)) { const i = attendedSessions().findIndex((x) => x.id === o.id); return this.moonPos(i, s, g, me); }
      if (isSaved(o.id) && !hasEnded(s, now)) return this.tetherPos(o.id, g);
      return null;
    }
    if (o.type === "bh") return g.bh;
    if (o.type === "me") return { x: me.x, y: me.y - g.R + 6 };
    if (o.type === "p") { const shown = STATE.met.slice(-6); const i = shown.indexOf(STATE.met[o.id]); return i >= 0 ? this.partnerPos(i, g) : null; }
    return null;
  },
  hit(x, y) {
    const g = this.geo(), me = g.pc, now = CLOCK.now();
    let best = null, bd = 1e9;
    const consider = (o, px, py, r) => { const d = Math.hypot(px - x, py - y); if (d < r && d < bd) { bd = d; best = o; } };
    for (const [id, a] of this.free) if (!a.leaving) consider({ type: "s", id }, a.x, a.y, 10);
    for (const s of tetheredSessions(now)) { const tp = this.tetherPos(s.id, g); consider({ type: "s", id: s.id }, tp.x, tp.y, 10); }
    attendedSessions().forEach((s, i) => { const q = this.moonPos(i, s, g, me); consider({ type: "s", id: s.id }, q.x, q.y, 7); });
    STATE.met.slice(-6).forEach((m, i) => { const pp = this.partnerPos(i, g); consider({ type: "p", id: STATE.met.indexOf(m) }, pp.x, pp.y, 10); });
    consider({ type: "bh" }, g.bh.x, g.bh.y, 15);
    if (!best) consider({ type: "me" }, me.x, me.y, g.R + 3);
    return best;
  },
  onPointer(e, isDown) {
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * this.W, y = ((e.clientY - r.top) / r.height) * this.H;
    const h = this.hit(x, y);
    if (isDown) { this.selected = h; if (this.onPick) this.onPick(h); }
    else { this.hover = e.pointerType === "mouse" ? h : null; this.canvas.style.cursor = h ? "pointer" : "default"; }
  },
};

const ease = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const backOut = (p) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

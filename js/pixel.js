/* CHI Universe: pixel renderer.
   Draws into a small indexed-colour buffer (PICO-8 palette) that is scaled up with
   crisp pixels. Shading uses ordered (Bayer) dithering. */
"use strict";

const PALETTE_HEX = ["#000000","#1D2B53","#7E2553","#008751","#AB5236","#5F574F","#C2C3C7","#FFF1E8","#FF004D","#FFA300","#FFEC27","#00E436","#29ADFF","#83769C","#FF77A8","#FFCCAA","#0B0B1E"];
const PALETTE_RGB = PALETTE_HEX.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const DARKER = [0, 0, 1, 1, 2, 1, 13, 6, 2, 4, 9, 3, 13, 1, 13, 4, 0];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const BG = 16;
const thr = (x, y) => (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

// 3x5 pixel font
const FONT = {
  " ": "000000000000000", A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110",
  E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111",
  J: "001001001101010", K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101",
  O: "010101101101010", P: "110101110100100", Q: "010101101110011", R: "110101110101101", S: "011100010001110",
  T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001",
  "5": "111100111001111", "6": "111100111101111", "7": "111001001001001", "8": "111101111101111", "9": "111101111001111",
  "-": "000000111000000", ":": "000010000010000", ".": "000000000000010", ",": "000000000010100", "'": "010010000000000",
  "/": "001001010100100", "+": "000010111010000", "&": "010101010101011", "?": "111001010000010", "!": "010010010000010",
  "(": "010100100100010", ")": "010001001001010", "×": "000101010101000",
};

const BODIES = [
  { id: "rocky", n: "Rocky", R: 1.0, ramp: [1, 5, 13, 6], spin: 0.25, t: "Cratered and slow." },
  { id: "gas", n: "Gas giant", R: 1.2, ramp: [2, 4, 9, 15], spin: 0.5, t: "Big, with drifting bands and a storm." },
  { id: "ice", n: "Ice", R: 1.0, ramp: [13, 6, 7, 7], spin: 0.2, t: "Pale shell with blue cracks and a polar cap." },
  { id: "lava", n: "Lava", R: 1.0, ramp: [0, 0, 5, 13], spin: 0.2, t: "Dark crust with glowing cracks and heat haze." },
  { id: "oblate", n: "Oblate", R: 1.2, ramp: [1, 3, 11, 7], spin: 1.4, t: "Spins so fast it flattens at the poles." },
  { id: "binary", n: "Contact binary", R: 1.15, ramp: [1, 2, 14, 15], spin: 0.35, t: "Two lobes fused into one body." },
  { id: "dwarf", n: "Dwarf", R: 1.0, ramp: [2, 4, 15, 7], spin: 0.3, t: "Lumpy, too small to pull itself round." },
  { id: "locked", n: "Tidally locked", R: 1.0, ramp: [1, 12, 12, 6], spin: 0, t: "One side always in daylight. People you meet light up the night side." },
];
const COLORWAYS = [
  { id: "default", n: "Natural", ramp: null },
  { id: "stone", n: "Stone", ramp: [1, 5, 13, 6] },
  { id: "ember", n: "Ember", ramp: [2, 4, 9, 15] },
  { id: "frost", n: "Frost", ramp: [1, 13, 12, 7] },
  { id: "moss", n: "Moss", ramp: [1, 3, 11, 7] },
  { id: "rose", n: "Rose", ramp: [2, 8, 14, 15] },
  { id: "dusk", n: "Dusk", ramp: [1, 2, 13, 14] },
];

const CRATERS = [[0.3, -0.3, 0.32], [1.5, 0.2, 0.4], [2.6, -0.5, 0.28], [3.8, 0.4, 0.36], [5, -0.1, 0.3], [4.4, -0.7, 0.22], [0.9, 0.6, 0.25]].map((a) => [a[0], a[1], Math.cos(a[2])]);
const DWARF_SPOTS = [[0.5, -0.2, 0.35], [2.2, 0.3, 0.3], [4, -0.4, 0.3], [5.2, 0.4, 0.25]].map((a) => [a[0], a[1], Math.cos(a[2])]);
const BIN_SPOTS = [[0.4, -0.4, 0.35], [2.5, 0.3, 0.3], [4.2, 0, 0.35]].map((a) => [a[0], a[1], Math.cos(a[2])]);
const OBLATE_SPOTS = [[0, -0.3], [1.6, 0.4], [3.2, 0], [4.6, -0.5]];
const CITY_LIGHTS = (() => { const r = []; let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); while (r.length < 60) { const u = rnd() * 2 - 1, v = rnd() * 2 - 1; if (u > 0.38 && u * u + v * v < 0.8) r.push([u, v]); } return r; })();

const clamp01 = (p) => Math.max(0, Math.min(1, p));
const lerp = (a, b, p) => a + (b - a) * p;
const wrapAngle = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const cosd = (lo1, la1, lo2, la2) => Math.sin(la1) * Math.sin(la2) + Math.cos(la1) * Math.cos(la2) * Math.cos(lo1 - lo2);

class Surface {
  constructor(canvas, w, h) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize(w, h);
  }
  resize(w, h) {
    this.W = w; this.H = h;
    this.canvas.width = w; this.canvas.height = h;
    this.buf = new Uint8Array(w * h);
    this.img = this.ctx.createImageData(w, h);
  }
  clear(c = BG) { this.buf.fill(c); }
  px(x, y, c) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    this.buf[y * this.W + x] = c;
  }
  get(x, y) { return this.buf[y * this.W + x]; }
  flush() {
    const d = this.img.data, b = this.buf;
    for (let i = 0; i < b.length; i++) { const c = PALETTE_RGB[b[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    this.ctx.putImageData(this.img, 0, 0);
  }
  dim(k) { // darken the whole buffer with a dither pattern
    const { W, H, buf } = this;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thr(x, y) < k) buf[y * W + x] = DARKER[buf[y * W + x]];
  }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); }
  line(x0, y0, x1, y1, c, dash) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy, i = 0;
    for (let g = 0; g < 2000; g++) {
      if (!dash || (i % dash[0]) < dash[1]) this.px(x0, y0, c);
      i++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  disc(cx, cy, r, c) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) this.px(x, y, c);
    }
  }
  ring(cx, cy, r, c, dens = 1) {
    const n = Math.max(8, Math.round(r * 6.3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (dens >= 1 || thr(Math.floor(x), Math.floor(y)) < dens) this.px(x, y, c);
    }
  }
  oval(cx, cy, rx, ry, c, step) {
    const n = Math.round((rx + ry) * 3.2);
    for (let i = 0; i < n; i += step) this.px(cx + Math.cos((i / n) * 6.283) * rx, cy + Math.sin((i / n) * 6.283) * ry, c);
  }
  textWidth(s) { return String(s).length * 4 - 1; }
  text(s, x, y, c, align) {
    s = String(s).toUpperCase();
    const w = this.textWidth(s);
    x = Math.round(align === "c" ? x - w / 2 : align === "r" ? x - w : x);
    y = Math.round(y);
    for (let k = 0; k < s.length; k++) {
      const g = FONT[s[k]] || FONT[" "];
      for (let i = 0; i < 15; i++) if (g[i] === "1") this.px(x + k * 4 + (i % 3), y + Math.floor(i / 3), c);
    }
  }
  label(s, x, y, c, bg = 0) { // text on a dark plate, kept on screen
    s = String(s).toUpperCase();
    const w = this.textWidth(s);
    let lx = Math.round(x - w / 2);
    lx = Math.max(2, Math.min(this.W - w - 2, lx));
    const ly = Math.max(1, Math.min(this.H - 7, Math.round(y)));
    this.rect(lx - 1, ly - 1, w + 2, 7, bg);
    this.text(s, lx, ly, c);
  }
  rock(x, y, r, j, round, rot, cl, cd, op) {
    const ext = r + 3;
    for (let yy = Math.floor(y - ext); yy <= y + ext; yy++) for (let xx = Math.floor(x - ext); xx <= x + ext; xx++) {
      const ax = xx + 0.5 - x, ay = yy + 0.5 - y;
      let th = Math.atan2(ay, ax) - rot;
      th = ((th % 6.283) + 6.283) % 6.283;
      const k = (th / 6.283) * 8, i0 = Math.floor(k) % 8, i1 = (i0 + 1) % 8, f = k - Math.floor(k);
      const rr = r + (j[i0] * (1 - f) + j[i1] * f) * (1 - round), d = Math.hypot(ax, ay);
      if (d > rr) continue;
      if (op != null && thr(xx, yy) >= op) continue;
      this.px(xx, yy, ax + ay < -d * 0.2 ? cl : cd);
    }
  }
  moon(x, y, r, a, b) {
    for (let yy = Math.floor(y - r - 1); yy <= y + r + 1; yy++) for (let xx = Math.floor(x - r - 1); xx <= x + r + 1; xx++) {
      const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
      if (dx * dx + dy * dy <= r * r) this.px(xx, yy, dx + dy > r * 0.35 ? b : a);
    }
  }
  ball(cx, cy, R, ramp) {
    for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const dx = (x + 0.5 - cx) / R, dy = (y + 0.5 - cy) / R, d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      this.px(x, y, ramp[lev(dx, dy, Math.sqrt(1 - d2), x, y, ramp.length, 0)]);
    }
  }
  sparkle(x, y, k) {
    x = Math.round(x); y = Math.round(y);
    const a = Math.round(1 + 3 * k);
    for (let i = 1; i <= a; i++) { const c = i === a ? 9 : 10; this.px(x + i, y, c); this.px(x - i, y, c); this.px(x, y + i, c); this.px(x, y - i, c); }
    if (k > 0.5) { this.px(x + 1, y + 1, 9); this.px(x - 1, y - 1, 9); this.px(x + 1, y - 1, 9); this.px(x - 1, y + 1, 9); }
    this.px(x, y, 7);
  }
  blackHole(x, y, flare, count) {
    const rx = 11 + flare * 3, ry = 3.6 + flare;
    const disk = (front) => {
      for (let yy = Math.floor(y - ry - 1); yy <= y + ry + 1; yy++) {
        if (front ? yy + 0.5 < y : yy + 0.5 >= y) continue;
        for (let xx = Math.floor(x - rx - 1); xx <= x + rx + 1; xx++) {
          const ex = (xx + 0.5 - x) / rx, ey = (yy + 0.5 - y) / ry, d = Math.sqrt(ex * ex + ey * ey);
          if (d > 1 || d < 0.45) continue;
          const t2 = thr(xx, yy);
          this.px(xx, yy, d < 0.7 ? (t2 < 0.6 + flare * 0.4 ? 10 : 9) : (t2 < 0.5 + flare * 0.5 ? 9 : 4));
        }
      }
    };
    disk(false); this.disc(x, y, 4.2, 0); this.ring(x, y, 5, 9, 0.5 + flare * 0.5); disk(true);
    if (count != null) this.text("MISSED " + count, this.W - 2, y - 12, 6, "r");
  }
  rings(cx, cy, R, front, op) {
    const rx = R * 1.9, ry = R * 0.42;
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) {
      if (front ? y + 0.5 < cy : y + 0.5 >= cy) continue;
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const ex = (x + 0.5 - cx) / rx, ey = (y + 0.5 - cy) / ry, d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1) continue;
        const t2 = thr(x, y);
        if (t2 >= op) continue;
        if (d > 0.6 && d < 0.76) this.px(x, y, front ? 15 : 4);
        else if (d > 0.8) this.px(x, y, front ? (t2 < 0.5 ? 6 : 15) : 5);
      }
    }
  }
  // Draw a planet. o: {body, ramp, R, t (seconds), craters:[{lon,lat,born}], lights:n}
  planet(cx, cy, o) {
    const bi = Math.max(0, BODIES.findIndex((b) => b.id === o.body));
    const b = BODIES[bi], R = o.R, t = o.t || 0;
    const sp = t * b.spin * 2, ph = t * b.spin, r = o.ramp || b.ramp;
    const craters = o.craters || [];
    if (b.id === "lava") {
      const k = 0.22 + 0.1 * Math.sin(t * 3);
      for (let y = Math.floor(cy - R - 3); y <= cy + R + 3; y++) for (let x = Math.floor(cx - R - 3); x <= cx + R + 3; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > R && d < R + 2.6 && thr(x, y) < k * (1 - (d - R) / 2.6)) this.px(x, y, d < R + 1.2 ? 8 : 2);
      }
    }
    let lobes = null;
    if (b.id === "binary") { const c = Math.cos(ph), s = Math.sin(ph); lobes = [{ x: cx + c * R * 0.34, y: cy + s * R * 0.34, r: R * 0.56 }, { x: cx - c * R * 0.44, y: cy - s * R * 0.44, r: R * 0.44 }]; }
    const ext = R + 2;
    for (let y = Math.floor(cy - ext); y <= cy + ext; y++) for (let x = Math.floor(cx - ext); x <= cx + ext; x++) {
      let dx, dy, nz, ok = false;
      const fx = x + 0.5, fy = y + 0.5;
      if (lobes) {
        let best = -1;
        for (const L of lobes) {
          const ux = (fx - L.x) / L.r, uy = (fy - L.y) / L.r, d2 = ux * ux + uy * uy;
          if (d2 <= 1) { const z = Math.sqrt(1 - d2) * L.r; if (z > best) { best = z; dx = ux; dy = uy; nz = Math.sqrt(1 - d2); } }
        }
        ok = best >= 0;
      } else if (b.id === "oblate") {
        dx = (fx - cx) / R; dy = (fy - cy) / (R * 0.68);
        const d2 = dx * dx + dy * dy; if (d2 <= 1) { nz = Math.sqrt(1 - d2); ok = true; }
      } else if (b.id === "dwarf") {
        const ax = fx - cx, ay = fy - cy, th = Math.atan2(ay, ax);
        const rr = R * (1 + 0.14 * Math.sin(3 * th - ph * 2) + 0.08 * Math.sin(5 * th + 1.3 - ph * 2)), d = Math.hypot(ax, ay) / rr;
        if (d <= 1) { dx = ax / rr; dy = ay / rr; nz = Math.sqrt(1 - d * d); ok = true; }
      } else {
        dx = (fx - cx) / R; dy = (fy - cy) / R;
        const d2 = dx * dx + dy * dy; if (d2 <= 1) { nz = Math.sqrt(1 - d2); ok = true; }
      }
      if (!ok) continue;
      const lon = Math.atan2(dx, nz) + sp, lat = Math.asin(Math.max(-1, Math.min(1, dy)));
      let l = lev(dx, dy, nz, x, y, 4, 0), c;
      switch (b.id) {
        case "rocky": for (const k of CRATERS) if (cosd(lon, lat, k[0], k[1]) > k[2]) { l = Math.max(0, l - 1); break; } c = r[l]; break;
        case "gas": {
          const bd = Math.floor((lat + 0.1 * Math.sin(lon * 2 + t * 0.9)) * 4.5);
          if (bd & 1) l = Math.max(0, l - 1);
          c = r[l];
          const dl = wrapAngle(lon);
          if ((dl / 0.5) ** 2 + ((lat - 0.42) / 0.2) ** 2 < 1 && nz > 0.15) c = l > 1 ? 8 : 2;
          break;
        }
        case "ice": c = r[l]; if (dy < -0.82) c = 7; else if (Math.abs(Math.sin(lon * 4 + lat * 3) * Math.cos(lat * 5 - lon)) < 0.08) c = 12; break;
        case "lava": {
          c = r[l];
          const v = Math.abs(Math.sin(lon * 3 + lat * 4) + 0.6 * Math.sin(lat * 7 - lon * 2));
          if (v < 0.18) { const q = 0.5 + 0.5 * Math.sin(t * 3 + lon * 2); c = q > 0.66 ? 10 : q > 0.33 ? 9 : 8; }
          break;
        }
        case "oblate": if (Math.floor(lat * 6) & 1) l = Math.max(0, l - 1); c = r[l]; for (const k of OBLATE_SPOTS) if (cosd(lon, lat, k[0], k[1]) > 0.98) { c = 7; break; } break;
        case "binary": for (const k of BIN_SPOTS) if (cosd(lon, lat, k[0], k[1]) > k[2]) { l = Math.max(0, l - 1); break; } c = r[l]; break;
        case "dwarf": for (const k of DWARF_SPOTS) if (cosd(lon, lat, k[0], k[1]) > k[2]) { l = Math.max(0, l - 1); break; } c = r[l]; break;
        default: { // tidally locked
          const bl = -dx * 0.95 + nz * 0.3;
          if (bl + (thr(x, y) - 0.5) * 0.14 < 0) c = nz < 0.25 && thr(x, y) < 0.5 ? 0 : 1;
          else {
            const land = Math.sin(lon * 3 + 1) + Math.sin(lat * 4 + lon * 2) > 0.7, v = bl + thr(x, y) * 0.35;
            const oc = o.ramp ? [o.ramp[1], o.ramp[2]] : [13, 12];
            c = land ? (v > 0.55 ? 11 : 3) : (v > 0.5 ? oc[1] : oc[0]);
          }
        }
      }
      for (const cr of craters) {
        const cd = cosd(lon, lat, cr.lon, cr.lat), fr = clamp01(1 - (t - (cr.born || -99)) / 1.5), s = 0.2 + fr * 0.2;
        if (cd > Math.cos(s)) { c = cd > Math.cos(0.08) ? 7 : cd > Math.cos(0.14) ? 10 : 9; break; }
      }
      this.px(x, y, c);
    }
    const n = Math.min(CITY_LIGHTS.length, o.lights || 0);
    if (n) {
      for (let i = 0; i < n; i++) {
        const q = CITY_LIGHTS[i];
        const lx = cx + q[0] * R, ly = cy + q[1] * R;
        if (b.id === "locked") this.px(lx, ly, Math.sin(t * 4 + i) > -0.3 ? 10 : 9);
        else if (thr(Math.floor(lx), Math.floor(ly)) < 0.9) this.px(lx, ly, Math.sin(t * 4 + i) > 0 ? 10 : 9);
      }
    }
  }
}

function lev(nx, ny, nz, x, y, n, o) {
  const b = Math.max(0, nx * -0.55 + ny * -0.5 + nz * 0.67), v = 0.12 + 0.88 * b;
  return Math.max(0, Math.min(n - 1, Math.floor(v * (n - 1) + thr(x, y) * 0.999) + o));
}

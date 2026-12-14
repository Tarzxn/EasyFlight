// ===== FS core utilities =====
'use strict';
var FS = (typeof window !== 'undefined' ? (window.FS = window.FS || {}) : (globalThis.FS = globalThis.FS || {}));

FS.U = (function () {
  const U = {};
  U.DEG = Math.PI / 180; U.RAD = 180 / Math.PI;
  U.KT = 0.514444;          // m/s per knot
  U.FT = 0.3048;            // m per ft
  U.NM = 1852;              // m per nm
  U.FPM = 0.3048 / 60;      // m/s per ft/min
  U.G = 9.80665;
  U.clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smooth = (e0, e1, x) => { const t = U.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  U.wrap360 = (a) => ((a % 360) + 360) % 360;
  U.wrap180 = (a) => { a = U.wrap360(a); return a > 180 ? a - 360 : a; };
  U.wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  U.approach = (v, target, rate, dt) => { const d = target - v, s = rate * dt; return Math.abs(d) <= s ? target : v + Math.sign(d) * s; };
  U.expApproach = (v, target, k, dt) => v + (target - v) * (1 - Math.exp(-k * dt));
  U.pad = (n, w, ch) => { let s = String(n); while (s.length < w) s = (ch || '0') + s; return s; };
  U.fmtHdg = (h) => U.pad(Math.round(U.wrap360(h)) % 360 === 0 && Math.round(h) !== 0 ? 360 : Math.round(U.wrap360(h)), 3);
  // heading from world vector (x east, z south)  -> degrees true, 0 = north (-z)
  U.hdgOf = (dx, dz) => U.wrap360(Math.atan2(dx, -dz) * U.RAD);
  U.dirOf = (hdgDeg) => { const r = hdgDeg * U.DEG; return { x: Math.sin(r), z: -Math.cos(r) }; };
  U.dist2 = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);
  // seeded RNG (mulberry32)
  U.rng = function (seed) { let a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  U.hash2 = function (x, z) { let h = (x * 374761393 + z * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  return U;
})();

// ---- 2D simplex noise (public-domain algorithm by S. Gustavson, reimplemented) ----
FS.Noise = (function () {
  const grad = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
  function make(seed) {
    const rnd = FS.U.rng(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    const perm = new Uint8Array(512), pm8 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm8[i] = perm[i] & 7; }
    const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
    function n2(xin, yin) {
      const s = (xin + yin) * F2; const i = Math.floor(xin + s), j = Math.floor(yin + s);
      const t = (i + j) * G2; const x0 = xin - (i - t), y0 = yin - (j - t);
      let i1, j1; if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
      const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
      const ii = i & 255, jj = j & 255; let n0 = 0, n1 = 0, nn2 = 0;
      let t0 = 0.5 - x0 * x0 - y0 * y0; if (t0 > 0) { const g = grad[pm8[ii + perm[jj]]]; t0 *= t0; n0 = t0 * t0 * (g[0] * x0 + g[1] * y0); }
      let t1 = 0.5 - x1 * x1 - y1 * y1; if (t1 > 0) { const g = grad[pm8[ii + i1 + perm[jj + j1]]]; t1 *= t1; n1 = t1 * t1 * (g[0] * x1 + g[1] * y1); }
      let t2 = 0.5 - x2 * x2 - y2 * y2; if (t2 > 0) { const g = grad[pm8[ii + 1 + perm[jj + 1]]]; t2 *= t2; nn2 = t2 * t2 * (g[0] * x2 + g[1] * y2); }
      return 70 * (n0 + n1 + nn2);
    }
    function fbm(x, y, oct, lac, gain) {
      let a = 1, f = 1, s = 0, n = 0; lac = lac || 2.0; gain = gain || 0.5;
      for (let o = 0; o < oct; o++) { s += a * n2(x * f, y * f); n += a; a *= gain; f *= lac; }
      return s / n;
    }
    function ridged(x, y, oct) {
      let a = 0.5, f = 1, s = 0, w = 1;
      for (let o = 0; o < oct; o++) { let v = 1 - Math.abs(n2(x * f, y * f)); v *= v; v *= w; w = FS.U.clamp(v * 2, 0, 1); s += v * a; a *= 0.5; f *= 2.05; }
      return s;
    }
    return { n2, fbm, ridged };
  }
  return { make };
})();

if (typeof module !== 'undefined') module.exports = FS;

// ===== World map / flight planner (canvas) =====
FS.MapView = (function () {
  const U = FS.U;
  let baseImg = null, baseBuilding = false, baseRow = 0, baseData = null;
  const RES = 360, HALF = 80000;
  function buildBase(budgetMs) {
    if (baseImg) return true;
    if (!baseData) { baseData = new ImageData(RES, RES); baseRow = 0; }
    const t0 = performance.now(); const c = [0, 0, 0];
    while (baseRow < RES && performance.now() - t0 < budgetMs) {
      const z = -HALF + (baseRow + 0.5) / RES * HALF * 2;
      for (let i = 0; i < RES; i++) {
        const x = -HALF + (i + 0.5) / RES * HALF * 2; const h = FS.Terrain.height(x, z);
        const hx = FS.Terrain.height(x + 400, z); const sl = U.clamp(Math.abs(hx - h) / 300, 0, 1);
        FS.Terrain.colorAt(x, z, h, sl, c);
        let k = 1 + (hx - h) / 900; if (h < 0) { c[0] = 0.12; c[1] = 0.27; c[2] = 0.38 + h / 2000; k = 1; }
        const p = (baseRow * RES + i) * 4; baseData.data[p] = U.clamp(c[0] * k * 255 * 1.1, 0, 255); baseData.data[p + 1] = U.clamp(c[1] * k * 255 * 1.1, 0, 255); baseData.data[p + 2] = U.clamp(c[2] * k * 255 * 1.1, 0, 255); baseData.data[p + 3] = 255;
      }
      baseRow++;
    }
    if (baseRow >= RES) { const cv = document.createElement('canvas'); cv.width = cv.height = RES; cv.getContext('2d').putImageData(baseData, 0, 0); baseImg = cv; return true; }
    return false;
  }
  function MapView(canvas, opts) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.opts = opts || {};
    this.cx = 0; this.cz = -10000; this.scale = 1 / 260; // px per m
    this.hover = null; this.drag = null;
    const me = this;
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; const before = me.toWorld(mx, my); me.scale = U.clamp(me.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1 / 1200, 1 / 15); const after = me.toWorld(mx, my); me.cx += before.x - after.x; me.cz += before.z - after.z; me.draw(); }, { passive: false });
    canvas.addEventListener('mousedown', (e) => { me.drag = { x: e.clientX, y: e.clientY, cx: me.cx, cz: me.cz, moved: false }; });
    window.addEventListener('mousemove', (e) => { if (!me.drag) { const r = canvas.getBoundingClientRect(); me.hoverAt(e.clientX - r.left, e.clientY - r.top); return; } const dx = e.clientX - me.drag.x, dy = e.clientY - me.drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) me.drag.moved = true; me.cx = me.drag.cx - dx / me.scale; me.cz = me.drag.cz - dy / me.scale; me.draw(); });
    window.addEventListener('mouseup', (e) => { if (!me.drag) return; const d = me.drag; me.drag = null; if (!d.moved && e.target === canvas) { const r = canvas.getBoundingClientRect(); me.click(e.clientX - r.left, e.clientY - r.top, e.button); } });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); });
  }
  MapView.prototype.toScr = function (x, z) { return [this.c.width / 2 + (x - this.cx) * this.scale, this.c.height / 2 + (z - this.cz) * this.scale]; };
  MapView.prototype.toWorld = function (sx, sy) { return { x: this.cx + (sx - this.c.width / 2) / this.scale, z: this.cz + (sy - this.c.height / 2) / this.scale }; };
  MapView.prototype.pickAt = function (sx, sy) {
    let best = null, bd = 14;
    for (const n of FS.Nav.all) { const [x, y] = this.toScr(n.x, n.z); const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  MapView.prototype.hoverAt = function (sx, sy) { const h = this.pickAt(sx, sy); if (h !== this.hover) { this.hover = h; this.draw(); } };
  MapView.prototype.click = function (sx, sy, btn) { const n = this.pickAt(sx, sy); const w = this.toWorld(sx, sy); if (this.opts.onClick) this.opts.onClick(n, w, btn); this.draw(); };
  MapView.prototype.fit = function () { this.cx = 0; this.cz = -6000; this.scale = Math.min(this.c.width, this.c.height) / 170000; };
  MapView.prototype.draw = function () {
    const g = this.g, W = this.c.width, H = this.c.height;
    g.fillStyle = '#1f3d4f'; g.fillRect(0, 0, W, H);
    if (!baseImg) { buildBase(30); if (!baseImg) { const me = this; requestAnimationFrame(() => me.draw()); } }
    const src = baseImg || (() => { const cv = document.createElement('canvas'); cv.width = cv.height = RES; cv.getContext('2d').putImageData(baseData, 0, 0); return cv; })();
    const [x0, y0] = this.toScr(-HALF, -HALF), [x1, y1] = this.toScr(HALF, HALF);
    g.imageSmoothingEnabled = true; g.drawImage(src, x0, y0, x1 - x0, y1 - y0);
    if (!baseImg) { g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText('Generating map… ' + Math.round(baseRow / RES * 100) + '%', 12, 22); }
    // grid (10 NM)
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1; for (let v = -HALF; v <= HALF; v += 10 * U.NM) { const [a] = this.toScr(v, 0), [, b] = this.toScr(0, v); g.beginPath(); g.moveTo(a, 0); g.lineTo(a, H); g.stroke(); g.beginPath(); g.moveTo(0, b); g.lineTo(W, b); g.stroke(); }
    // towns
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = '11px sans-serif'; g.textAlign = 'center'; for (const t of FS.Terrain.towns) { const [x, y] = this.toScr(t.x, t.z); if (this.scale > 1 / 500) g.fillText(t.name, x, y); }
    // navaids
    const fs = this.scale > 1 / 400;
    for (const v of FS.Nav.vors) { const [x, y] = this.toScr(v.x, v.z); g.strokeStyle = '#4fd8ff'; g.lineWidth = 1.6; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); } g.closePath(); g.stroke(); g.beginPath(); g.arc(x, y, 2, 0, 7); g.stroke(); if (fs) { g.fillStyle = '#9feaff'; g.fillText(v.id + ' ' + v.freq.toFixed(2), x, y - 11); } }
    for (const v of FS.Nav.ndbs) { const [x, y] = this.toScr(v.x, v.z); g.fillStyle = '#c47ad9'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); if (fs) g.fillText(v.id, x, y - 9); }
    for (const v of FS.Nav.fixes) { const [x, y] = this.toScr(v.x, v.z); g.strokeStyle = '#e7e7e7'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y + 4); g.lineTo(x - 5, y + 4); g.closePath(); g.stroke(); if (fs) { g.fillStyle = '#eee'; g.fillText(v.id, x, y + 15); } }
    // airports
    for (const ap of FS.Airports.list) {
      const [x, y] = this.toScr(ap.x, ap.z);
      for (const r of ap.runways) { const d = U.dirOf(r.hdg); const [a, b] = this.toScr(r.cx - d.x * r.len / 2, r.cz - d.z * r.len / 2), [c, e] = this.toScr(r.cx + d.x * r.len / 2, r.cz + d.z * r.len / 2); g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, r.wid * this.scale); g.beginPath(); g.moveTo(a, b); g.lineTo(c, e); g.stroke(); }
      g.strokeStyle = '#ff5ad0'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, Math.max(10, 1800 * this.scale), 0, 7); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(ap.icao, x, y - Math.max(14, 1800 * this.scale) - 4); g.font = '11px sans-serif'; if (fs) g.fillText(ap.name, x, y + Math.max(22, 1800 * this.scale) + 8);
    }
    // route
    const fp = this.opts.fp ? this.opts.fp() : null;
    if (fp && fp.legs.length > 1) {
      g.strokeStyle = '#ff3df0'; g.lineWidth = 3; g.beginPath(); fp.legs.forEach((l, i) => { const [x, y] = this.toScr(l.x, l.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
      fp.legs.forEach((l, i) => { const [x, y] = this.toScr(l.x, l.z); g.fillStyle = i === fp.active ? '#fff' : '#ff3df0'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); if (fs && l.type !== 'RWY') { g.fillStyle = '#ffd6fb'; g.fillText(l.id, x + 18, y - 6); } });
    }
    // aircraft
    if (this.opts.aircraft) { const a = this.opts.aircraft(); if (a) { const [x, y] = this.toScr(a.x, a.z); g.save(); g.translate(x, y); g.rotate(a.hdg * U.DEG); g.fillStyle = '#ffe14d'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -12); g.lineTo(3, -2); g.lineTo(12, 3); g.lineTo(3, 3); g.lineTo(2, 9); g.lineTo(5, 12); g.lineTo(-5, 12); g.lineTo(-2, 9); g.lineTo(-3, 3); g.lineTo(-12, 3); g.lineTo(-3, -2); g.closePath(); g.fill(); g.stroke(); g.restore(); } }
    for (const t of (this.opts.traffic ? this.opts.traffic() : [])) { const [x, y] = this.toScr(t.x, t.z); g.fillStyle = '#9cf'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    if (this.hover) { const [x, y] = this.toScr(this.hover.x, this.hover.z); g.fillStyle = 'rgba(0,0,0,0.75)'; const s = this.hover.type + ' ' + this.hover.id + (this.hover.name ? ' — ' + this.hover.name : '') + (this.hover.freq ? ' ' + this.hover.freq : ''); g.font = '12px sans-serif'; const w = g.measureText(s).width + 12; g.fillRect(x + 10, y + 8, w, 20); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(s, x + 16, y + 22); g.textAlign = 'center'; }
    // scale bar
    g.fillStyle = '#fff'; g.fillRect(12, H - 18, 10 * U.NM * this.scale, 3); g.textAlign = 'left'; g.fillText('10 NM', 14, H - 24);
  };
  MapView.buildBase = buildBase;
  return MapView;
})();

// ===== Glass cockpit displays: PFD, ND, E/WD, SD (canvas 2D) =====
FS.Displays = (function () {
  const U = FS.U;
  const D = { efis: { mode: 'ARC', range: 40, ls: false, baroStd: false, qnh: 1013, inHg: false, fd: true, cstr: true, wpt: true, vord: true, ndb: false, arpt: true }, sdPage: 'AUTO', sdManual: null, regions: {} };
  const COL = { g: '#38f048', c: '#2ee6ff', m: '#ff4dff', a: '#ffab1f', w: '#ffffff', r: '#ff3030', y: '#ffee22', bg: '#000', gr: '#6d7480', sky: '#2c8be0', gnd: '#8a5a2a' };
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d'), w, h }; }
  D.pfd = mk(512, 512); D.nd = mk(512, 512); D.ewd = mk(512, 512); D.sd = mk(512, 512);
  const F = (sz, b) => `${b ? 'bold ' : ''}${sz}px "Arial Narrow", Arial, sans-serif`;
  function txt(g, s, x, y, col, sz, align, b) { g.fillStyle = col; g.font = F(sz || 18, b); g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
  function boxT(g, s, x, y, col, sz) { g.font = F(sz); const w = g.measureText(s).width + 8; g.strokeStyle = col; g.lineWidth = 1.5; g.strokeRect(x - w / 2, y - sz * 0.65, w, sz * 1.3); }
  function off(o) { o.g.fillStyle = '#000'; o.g.fillRect(0, 0, o.w, o.h); txt(o.g, '', 0, 0, '#000'); }
  // =================== PFD ===================
  D.drawPFD = function (st) {
    const o = D.pfd, g = o.g; const f = st.fdm, A = st.ap, s = st.sys, oo = f.o;
    g.save(); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
    if (!st.powered) { g.restore(); return; }
    const cx = 250, cy = 240, ppd = 6.2; // px per degree pitch
    const pitch = oo.pitch * U.RAD, bank = oo.bank * U.RAD;
    const att = s.attValid;
    // ---- attitude ----
    g.save(); g.beginPath(); g.rect(130, 92, 240, 300); g.clip();
    if (att) {
      g.translate(cx, cy); g.rotate(-bank * U.DEG); g.translate(0, pitch * ppd);
      g.fillStyle = COL.sky; g.fillRect(-400, -800, 800, 800); g.fillStyle = COL.gnd; g.fillRect(-400, 0, 800, 800);
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-400, 0); g.lineTo(400, 0); g.stroke();
      g.lineWidth = 1.6; g.fillStyle = '#fff'; g.font = F(15); g.textBaseline = 'middle';
      for (let p = -30; p <= 30; p += 2.5) { if (p === 0) continue; const y = -p * ppd; if (Math.abs(p - pitch) > 22) continue; const w = p % 10 === 0 ? 50 : (p % 5 === 0 ? 30 : 12); g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.stroke(); if (p % 10 === 0) { g.textAlign = 'right'; g.fillText(Math.abs(p), -w - 4, y); g.textAlign = 'left'; g.fillText(Math.abs(p), w + 4, y); } }
      // heading marks on horizon
      g.restore(); g.save();
      // bank scale
      g.translate(cx, cy); g.strokeStyle = '#fff'; g.lineWidth = 2; const R = 132;
      for (const b of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { const a = (b - 90) * U.DEG; const l = Math.abs(b) % 30 === 0 || b === 0 ? 14 : 8; if (b === 0) continue; g.beginPath(); g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a) * (R + l), Math.sin(a) * (R + l)); g.stroke(); }
      g.fillStyle = COL.y; g.beginPath(); g.moveTo(0, -R + 1); g.lineTo(-8, -R - 12); g.lineTo(8, -R - 12); g.closePath(); g.fill();
      g.rotate(-bank * U.DEG); g.fillStyle = COL.y; g.beginPath(); g.moveTo(0, -R + 2); g.lineTo(-9, -R + 16); g.lineTo(9, -R + 16); g.closePath(); g.fill();
      // slip index
      const sl = U.clamp(-oo.ny * 300, -25, 25); g.fillRect(-10 + sl, -R + 19, 20, 6);
      if (Math.abs(bank) > 33.5) { g.strokeStyle = COL.g; g.lineWidth = 2; for (const b of [-67, 67]) { const a = (b - 90) * U.DEG; g.beginPath(); g.moveTo(Math.cos(a) * (R - 4), Math.sin(a) * (R - 4)); g.lineTo(Math.cos(a) * (R + 10), Math.sin(a) * (R + 10)); g.stroke(); } }
    } else { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); }
    g.restore();
    if (!att) { txt(g, 'ATT', cx, cy, COL.r, 30, 'center', true); }
    else {
      // flight director
      if (A.fd && A.fdValid) { g.strokeStyle = COL.g; g.lineWidth = 3; const fy = cy + U.clamp(-A.fdPitch * U.RAD * ppd * 1.2, -80, 80), fx = cx + U.clamp((A.fdRoll - oo.bank) * U.RAD * 3.2, -80, 80); g.beginPath(); g.moveTo(cx - 70, fy); g.lineTo(cx + 70, fy); g.moveTo(fx, cy - 70); g.lineTo(fx, cy + 70); g.stroke(); }
      // aircraft symbol
      g.fillStyle = '#000'; g.strokeStyle = COL.y; g.lineWidth = 3;
      const wing = (x0, x1) => { g.fillRect(x0, cy - 3, x1 - x0, 7); g.strokeRect(x0, cy - 3, x1 - x0, 7); };
      wing(cx - 92, cx - 40); g.fillRect(cx - 44, cy - 3, 7, 22); g.strokeRect(cx - 44, cy - 3, 7, 22);
      wing(cx + 40, cx + 92); g.fillRect(cx + 37, cy - 3, 7, 22); g.strokeRect(cx + 37, cy - 3, 7, 22);
      g.fillRect(cx - 4, cy - 4, 8, 8); g.strokeRect(cx - 4, cy - 4, 8, 8);
      // radio altitude
      const ra = Math.max(0, oo.ra / U.FT); if (ra < 2500) txt(g, ra < 50 ? Math.round(ra) + '' : Math.round(ra / 10) * 10 + '', cx, cy + 128, ra < (s.dh || 200) ? COL.a : COL.g, 24, 'center', true);
      // GPWS / alerts
      if (s.gpwsAlert === 'PULL UP' || s.gpwsAlert === 'TERRAIN') txt(g, 'PULL UP', cx, cy + 40, COL.r, 26, 'center', true);
      if (f.protAlpha) txt(g, '', 0, 0, COL.a);
    }
    // ILS deviations
    const ie = st.ilsEnd;
    if (D.efis.ls && ie && ie.ils && att) {
      const d = FS.Nav.ils(ie, f.pos.x, f.pos.y, f.pos.z);
      g.strokeStyle = '#fff'; g.lineWidth = 1.5;
      for (let k = -2; k <= 2; k++) if (k) { g.beginPath(); g.arc(cx + k * 30, 395, 3, 0, 7); g.stroke(); g.beginPath(); g.arc(378, cy + k * 30, 3, 0, 7); g.stroke(); }
      if (d.inRange) { const lx = cx + U.clamp(-d.locDev, -2.3, 2.3) * 30; g.fillStyle = COL.m; diamond(g, lx, 395, 8, 6); }
      if (d.gsValid) { const gy = cy + U.clamp(-d.gsDev, -2.3, 2.3) * 30; g.fillStyle = COL.m; diamond(g, 378, gy, 6, 8); }
      txt(g, ie.ils.ident, 8, 470, COL.m, 16); txt(g, ie.ils.freq.toFixed(2), 8, 488, COL.m, 16); txt(g, d.dme.toFixed(1) + 'NM', 8, 506, COL.m, 16);
    }
    // ---- speed tape ----
    const spdValid = s.adrValid;
    const ias = Math.max(30, oo.ias), x0 = 30, x1 = 104, ty = cy; const kpx = 4.0;
    g.save(); g.beginPath(); g.rect(x0, 92, x1 - x0 + 20, 300); g.clip();
    g.fillStyle = '#2a2d33'; g.fillRect(x0, 92, x1 - x0, 300);
    if (spdValid) {
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillStyle = '#fff'; g.font = F(19); g.textAlign = 'right'; g.textBaseline = 'middle';
      for (let v = Math.floor((ias - 40) / 10) * 10; v <= ias + 40; v += 10) { if (v < 30) continue; const y = ty - (v - ias) * kpx; g.beginPath(); g.moveTo(x1 - 12, y); g.lineTo(x1, y); g.stroke(); if (v % 20 === 0) g.fillText(String(v), x1 - 16, y); }
      // VLS / alpha prot / vmax
      const vls = st.vls, vmax = st.vmax;
      if (!oo.onGround && vls > 0) { const yA = ty - (vls - ias) * kpx; barber(g, x1 + 1, yA, 7, 600, COL.a); }
      if (!oo.onGround) { const vaprot = vls / 1.23 * 1.1, vamax = vls / 1.23 * 1.03; barber(g, x1 + 1, ty - (vaprot - ias) * kpx, 7, 400, COL.a, true); g.fillStyle = COL.r; g.fillRect(x1 + 1, ty - (vamax - ias) * kpx, 7, 400); }
      { const y = ty - (vmax - ias) * kpx; barber(g, x1 + 1, y - 600, 7, 600, COL.r, true); }
      // speed trend
      const tr = oo.iasTrend; if (Math.abs(tr) > 2) { const y2 = ty - tr * kpx; g.strokeStyle = COL.y; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x1 - 4, ty); g.lineTo(x1 - 4, y2); g.stroke(); g.beginPath(); g.moveTo(x1 - 10, y2 + Math.sign(tr) * 8); g.lineTo(x1 - 4, y2); g.lineTo(x1 + 2, y2 + Math.sign(tr) * 8); g.stroke(); }
      // target speed
      const tgt = A.tgtSpd; const managed = A.fcu.spdManaged;
      if (tgt) { const y = U.clamp(ty - (tgt - ias) * kpx, 96, 388); g.fillStyle = managed ? COL.m : COL.c; g.beginPath(); g.moveTo(x1, y); g.lineTo(x1 + 14, y - 8); g.lineTo(x1 + 14, y + 8); g.closePath(); g.fill(); if (Math.abs(tgt - ias) > 38) txt(g, Math.round(tgt) + '', x1 - 20, tgt > ias ? 104 : 380, managed ? COL.m : COL.c, 17, 'center'); }
      // characteristic speeds
      const sp = st.speeds;
      if (oo.onGround || A.phase === 'takeoff') { if (sp) { mark(g, x1, ty - (sp.v1 - ias) * kpx, '1', COL.c); mark(g, x1, ty - (sp.vr - ias) * kpx, 'R', COL.c); } }
      else if (sp) {
        if (f.confIdx === 0) { const y = ty - (sp.greenDot - ias) * kpx; g.strokeStyle = COL.g; g.lineWidth = 2.5; g.beginPath(); g.arc(x1 + 8, y, 5, 0, 7); g.stroke(); }
        if (f.confIdx === 1 || f.confIdx === 2) mark(g, x1, ty - (sp.S - ias) * kpx, 'S', COL.g);
        if (f.confIdx === 3 || f.confIdx === 4) mark(g, x1, ty - (sp.F - ias) * kpx, 'F', COL.g);
      }
    }
    g.restore();
    if (spdValid) { g.strokeStyle = COL.y; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 - 4, ty); g.lineTo(x1 + 18, ty); g.stroke(); g.fillStyle = COL.y; g.beginPath(); g.moveTo(x1 + 2, ty); g.lineTo(x1 + 16, ty - 7); g.lineTo(x1 + 16, ty + 7); g.closePath(); g.fill(); }
    else { txt(g, 'SPD', 70, ty, COL.r, 24, 'center', true); }
    if (oo.mach > 0.5 && spdValid) txt(g, '.' + Math.round(oo.mach * 1000).toString().slice(-3, -0).padStart(3, '0').slice(0, 2), 64, 420, COL.g, 22, 'center');
    // ---- altitude tape ----
    const alt = st.dispAlt, ax0 = 400, ax1 = 462, fpx = 0.27;
    g.save(); g.beginPath(); g.rect(ax0, 92, ax1 - ax0 + 2, 300); g.clip();
    g.fillStyle = '#2a2d33'; g.fillRect(ax0, 92, ax1 - ax0, 300);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillStyle = '#fff'; g.font = F(18); g.textAlign = 'left'; g.textBaseline = 'middle';
    for (let a = Math.floor((alt - 600) / 100) * 100; a <= alt + 600; a += 100) { const y = ty - (a - alt) * fpx; g.beginPath(); g.moveTo(ax0, y); g.lineTo(ax0 + (a % 500 === 0 ? 12 : 7), y); g.stroke(); if (a % 500 === 0) g.fillText(U.pad(Math.round(Math.abs(a) / 100), 3), ax0 + 16, y); }
    // ground reference
    const gndAlt = alt - oo.ra / U.FT; { const y = ty - (gndAlt - alt) * fpx; if (y < 392) { g.fillStyle = COL.r; g.fillRect(ax0, y, 8, 392 - y); } }
    // target altitude
    const ta = A.fcu.alt; { const y = U.clamp(ty - (ta - alt) * fpx, 98, 386); g.strokeStyle = COL.c; g.lineWidth = 2.5; g.strokeRect(ax0 - 2, y - 10, 20, 20); }
    g.restore();
    g.fillStyle = '#000'; g.fillRect(ax0 - 4, ty - 16, 76, 32); g.strokeStyle = COL.y; g.lineWidth = 2.5; g.strokeRect(ax0 - 4, ty - 16, 76, 32);
    txt(g, U.pad(Math.floor(Math.abs(alt) / 100), 3), ax0 + 32, ty, COL.g, 24, 'right', true); txt(g, U.pad(Math.round((Math.abs(alt) % 100) / 20) * 20 % 100, 2), ax0 + 34, ty, COL.g, 18, 'left');
    if (Math.abs(ta - alt) > 550) txt(g, String(ta), ax0 + 30, ta > alt ? 82 : 404, COL.c, 18, 'center');
    // baro
    if (D.efis.baroStd) boxT(g, 'STD', 440, 432, COL.c, 20), txt(g, 'STD', 440, 432, COL.c, 20, 'center');
    else { txt(g, 'QNH', 400, 432, COL.w, 16); txt(g, D.efis.inHg ? (D.efis.qnh * 0.02953).toFixed(2) : String(Math.round(D.efis.qnh)), 470, 432, COL.c, 19, 'right'); }
    // ---- vertical speed ----
    const vs = oo.vs / U.FPM; const vx = 478;
    g.fillStyle = '#2a2d33'; g.beginPath(); g.moveTo(468, 110); g.lineTo(500, 140); g.lineTo(500, 340); g.lineTo(468, 370); g.closePath(); g.fill();
    const vsY = (v) => ty - Math.sign(v) * (Math.abs(v) < 1000 ? Math.abs(v) / 1000 * 60 : Math.abs(v) < 2000 ? 60 + (Math.abs(v) - 1000) / 1000 * 40 : 100 + Math.min(Math.abs(v) - 2000, 4000) / 4000 * 30);
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; for (const v of [-6000, -2000, -1000, -500, 500, 1000, 2000, 6000]) { const y = vsY(v); g.beginPath(); g.moveTo(468, y); g.lineTo(474, y); g.stroke(); }
    const vcol = Math.abs(vs) > 6000 || (oo.ra / U.FT < 2500 && vs < -2000) ? COL.a : COL.g;
    g.strokeStyle = vcol; g.lineWidth = 3; g.beginPath(); g.moveTo(510, ty); g.lineTo(474, vsY(vs)); g.stroke();
    if (Math.abs(vs) > 200) { txt(g, U.pad(Math.round(Math.abs(vs) / 100), 2), 486, vs > 0 ? vsY(vs) - 12 : vsY(vs) + 12, vcol, 15, 'center'); }
    // ---- heading tape ----
    const hdg = oo.hdg, hy = 438;
    g.save(); g.beginPath(); g.rect(130, hy - 18, 240, 36); g.clip(); g.fillStyle = '#2a2d33'; g.fillRect(130, hy - 18, 240, 36);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillStyle = '#fff'; g.font = F(17); g.textAlign = 'center'; g.textBaseline = 'middle';
    const hpx = 7;
    for (let h = Math.floor(hdg - 20); h <= hdg + 20; h++) { if (h % 5) continue; const x = cx + (U.wrap180(h - hdg)) * hpx; g.beginPath(); g.moveTo(x, hy - 18); g.lineTo(x, hy - 18 + (h % 10 === 0 ? 10 : 5)); g.stroke(); if (h % 10 === 0) g.fillText(String(Math.round(U.wrap360(h) / 10) % 36 || 36).padStart(2, '0').replace(/^0/, '0'), x, hy + 6); }
    // selected heading
    if (!A.fcu.hdgDashed) { const x = cx + U.clamp(U.wrap180(A.fcu.hdg - hdg), -18, 18) * hpx; g.fillStyle = COL.c; g.beginPath(); g.moveTo(x, hy - 18); g.lineTo(x - 7, hy - 30 + 12); g.lineTo(x + 7, hy - 30 + 12); g.closePath(); g.fill(); }
    // track diamond
    { const x = cx + U.wrap180(oo.trk - hdg) * hpx; g.strokeStyle = COL.g; g.lineWidth = 2; diamondS(g, x, hy - 10, 5, 7); }
    g.restore();
    g.strokeStyle = COL.y; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, hy - 22); g.lineTo(cx, hy - 4); g.stroke();
    // ---- FMA ----
    drawFMA(g, st);
    // law/flags
    if (f.law !== 'normal') { txt(g, f.law === 'direct' ? 'USE MAN PITCH TRIM' : '', cx, 480, COL.a, 16, 'center'); }
    if (f.protAlpha) txt(g, 'A.FLOOR', 0, 0, '#000');
    if (s.masterWarn) { g.fillStyle = (Date.now() % 1000 < 500) ? COL.r : '#600'; }
    g.restore();
  };
  function barber(g, x, y, w, h, col, up) { g.save(); g.beginPath(); g.rect(x, up ? y : y, w, h); g.clip(); g.fillStyle = col; g.fillRect(x, y, w, h); g.fillStyle = '#000'; for (let k = -10; k < h / 10 + 2; k++) g.fillRect(x, y + k * 10, w, 5); g.restore(); }
  function mark(g, x, y, s, col) { if (y < 96 || y > 388) return; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8, y); g.stroke(); txt(g, s, x + 14, y, col, 17, 'center', true); }
  function diamond(g, x, y, w, h) { g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w, y); g.lineTo(x, y + h); g.lineTo(x - w, y); g.closePath(); g.fill(); }
  function diamondS(g, x, y, w, h) { g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w, y); g.lineTo(x, y + h); g.lineTo(x - w, y); g.closePath(); g.stroke(); }
  function drawFMA(g, st) {
    const A = st.ap; const cw = 102; g.strokeStyle = '#6d7480'; g.lineWidth = 1.5;
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(i * cw, 4); g.lineTo(i * cw, 78); g.stroke(); }
    const flash = (Date.now() % 800) < 500;
    const at = A.athrMode; const atCol = at.startsWith('MAN') || at === 'LVR CLB' || at === 'A.FLOOR' || at === 'TOGA LK' ? COL.w : COL.g;
    if (at) { if (at.startsWith('MAN')) { txt(g, 'MAN', cw / 2, 18, COL.w, 17, 'center'); txt(g, at.slice(4), cw / 2, 38, COL.w, 17, 'center'); boxT(g, 'MAN TOGA', cw / 2, 28, COL.w, 22); } else if (at !== 'LVR CLB' || flash) txt(g, at, cw / 2, 20, atCol, 17, 'center'); }
    if (at === 'LVR CLB' && flash) txt(g, 'LVR CLB', cw / 2, 20, COL.w, 17, 'center');
    if (A.vert) txt(g, A.vert, cw * 1.5, 20, COL.g, 17, 'center'); if (A.vertArmed) txt(g, A.vertArmed, cw * 1.5, 42, COL.c, 16, 'center');
    if (A.lat) txt(g, A.lat, cw * 2.5, 20, COL.g, 17, 'center'); if (A.latArmed) txt(g, A.latArmed.trim(), cw * 2.5, 42, COL.c, 16, 'center');
    if (A.landCapable) { const p = A.landCapable.split(' '); txt(g, p[0] + ' ' + p[1], cw * 3.5, 18, COL.w, 16, 'center'); if (p[2]) txt(g, p[2], cw * 3.5, 38, COL.w, 16, 'center'); }
    if (st.sys.dh && (A.vert === 'G/S' || A.vert === 'LAND')) txt(g, 'DH ' + st.sys.dh, cw * 3.5, 62, COL.c, 15, 'center');
    const apStr = A.ap1 && A.ap2 ? 'AP1+2' : A.ap1 ? 'AP1' : A.ap2 ? 'AP2' : '';
    if (apStr) txt(g, apStr, cw * 4.5, 18, COL.w, 17, 'center');
    if (A.fd) txt(g, '1 FD 2', cw * 4.5, 40, COL.w, 16, 'center');
    if (A.athr) txt(g, 'A/THR', cw * 4.5, 62, A.athrActive ? COL.w : COL.c, 16, 'center');
    if (A.apDiscT > 0 && flash) txt(g, 'AP OFF', cw * 2.5, 64, COL.r, 16, 'center');
  }
  // =================== ND ===================
  let terrGrid = null, terrT = 0;
  D.drawND = function (st) {
    const o = D.nd, g = o.g, f = st.fdm, oo = f.o, A = st.ap, fp = st.fp;
    g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
    if (!st.powered) return;
    if (!st.sys.attValid) { txt(g, 'MAP NOT AVAIL', 256, 256, COL.r, 22, 'center'); return; }
    const mode = D.efis.mode, range = D.efis.range; const hdg = oo.hdg;
    let cx = 256, cy = 420, R = 340;
    if (mode === 'ROSE ILS' || mode === 'ROSE VOR' || mode === 'ROSE NAV' || mode === 'PLAN') { cy = 270; R = 190; }
    const scale = R / (range * U.NM);
    const plan = mode === 'PLAN';
    const toScr = (x, z) => {
      let dx = x - f.pos.x, dz = z - f.pos.z;
      if (plan) { const c = st.planCenter || f.pos; dx = x - c.x; dz = z - c.z; return [cx + dx * scale, cy + dz * scale]; }
      const a = -hdg * U.DEG; const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
      return [cx + rx * scale, cy + rz * scale];
    };
    g.save();
    if (mode === 'ARC') { g.beginPath(); g.rect(0, 40, 512, 440); g.clip(); }
    else { g.beginPath(); g.arc(cx, cy, R + 4, 0, 7); g.clip(); }
    // terrain on ND
    if (st.terrOnNd && !plan) {
      if (!terrGrid || performance.now() - terrT > 2000 || terrGrid.range !== range || terrGrid.mode !== mode) { terrT = performance.now(); terrGrid = { range, mode, pts: [], at: { x: f.pos.x, z: f.pos.z, hdg, alt: f.pos.y } }; const N = 46; for (let i = -N; i <= N; i++) for (let j = -N; j <= N * 0.2; j++) { const rx = i / N * R, rz = j / N * R; if (Math.hypot(rx, rz) > R) continue; const a = hdg * U.DEG; const wx = f.pos.x + (rx * Math.cos(a) - rz * Math.sin(a)) / scale, wz = f.pos.z + (rx * Math.sin(a) + rz * Math.cos(a)) / scale; const h = FS.Terrain.height(wx, wz); if (h < 1) continue; const rel = (h - f.pos.y) / U.FT; let c = null; if (rel > 2000) c = '#c02020'; else if (rel > -500) c = '#b8a000'; else if (rel > -1000) c = '#008a00'; else if (rel > -2000) c = '#004a00'; if (c) terrGrid.pts.push([wx, wz, c]); } }
      for (const [x, z, c] of terrGrid.pts) { const [sx, sy] = toScr(x, z); g.fillStyle = c; g.fillRect(sx - 2.5, sy - 2.5, 5, 5); }
    }
    // compass
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillStyle = '#fff'; g.font = F(18); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!plan) {
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
      for (let h = 0; h < 360; h += 5) { const a = (h - hdg - 90) * U.DEG; const l = h % 10 === 0 ? 14 : 7; g.beginPath(); g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx + Math.cos(a) * (R - l), cy + Math.sin(a) * (R - l)); g.stroke(); if (h % 30 === 0) g.fillText(String(h / 10), cx + Math.cos(a) * (R - 28), cy + Math.sin(a) * (R - 28)); }
      g.setLineDash([6, 8]); g.beginPath(); g.arc(cx, cy, R / 2, 0, 7); g.stroke(); g.setLineDash([]);
      txt(g, String(range / 2), cx - R / 2 * 0.72, cy - R / 2 * 0.72, COL.c, 15, 'center');
    } else {
      g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.setLineDash([6, 8]); g.beginPath(); g.arc(cx, cy, R / 2, 0, 7); g.stroke(); g.setLineDash([]);
      txt(g, 'N', cx, cy - R + 16, '#fff', 18, 'center'); txt(g, 'S', cx, cy + R - 16, '#fff', 18, 'center'); txt(g, 'E', cx + R - 16, cy, '#fff', 18, 'center'); txt(g, 'W', cx - R + 16, cy, '#fff', 18, 'center');
    }
    // navaids & airports
    const showIds = range <= 160;
    if (D.efis.arpt) for (const ap of FS.Airports.list) { const [x, y] = toScr(ap.x, ap.z); g.strokeStyle = COL.m; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke(); if (showIds) txt(g, ap.icao, x + 10, y + 12, COL.m, 15); }
    if (D.efis.vord) for (const v of FS.Nav.vors) { const [x, y] = toScr(v.x, v.z); g.strokeStyle = COL.m; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, 6, 0, 7); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke(); if (showIds) txt(g, v.id, x + 10, y - 10, COL.m, 15); }
    if (D.efis.ndb) for (const v of FS.Nav.ndbs) { const [x, y] = toScr(v.x, v.z); g.fillStyle = COL.m; g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.closePath(); g.fill(); if (showIds) txt(g, v.id, x + 9, y - 9, COL.m, 14); }
    if (D.efis.wpt && range <= 80) for (const v of FS.Nav.fixes) { const [x, y] = toScr(v.x, v.z); g.strokeStyle = COL.m; g.lineWidth = 1.5; diamondS(g, x, y, 5, 5); txt(g, v.id, x + 8, y - 8, COL.m, 13); }
    // flight plan
    if (fp && fp.legs.length > 1) {
      g.lineWidth = 2.5;
      for (let i = 1; i < fp.legs.length; i++) {
        const a = fp.legs[i - 1], b = fp.legs[i]; const [x1, y1] = toScr(a.x, a.z), [x2, y2] = toScr(b.x, b.z);
        g.strokeStyle = i === fp.active ? COL.g : (i < fp.active ? 'rgba(0,0,0,0)' : COL.g); g.setLineDash(i > fp.active && A.lat !== 'NAV' ? [10, 8] : []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
      g.setLineDash([]);
      for (let i = fp.active; i < fp.legs.length; i++) { const l = fp.legs[i]; const [x, y] = toScr(l.x, l.z); g.strokeStyle = i === fp.active ? '#fff' : COL.g; g.lineWidth = 2; diamondS(g, x, y, 6, 6); txt(g, l.id, x + 10, y - 10, i === fp.active ? '#fff' : COL.g, 15); if (l.altCst && D.efis.cstr) txt(g, String(l.altCst), x + 10, y + 8, COL.m, 13); }
    }
    // ILS course line
    const ie = st.ilsEnd;
    if (ie && (D.efis.ls || mode === 'ROSE ILS' || A.locArmed || A.lat === 'LOC' || A.lat === 'LOC*')) { const d = U.dirOf(ie.hdg); const [x1, y1] = toScr(ie.thrX - d.x * 15 * U.NM, ie.thrZ - d.z * 15 * U.NM), [x2, y2] = toScr(ie.thrX, ie.thrZ); g.strokeStyle = COL.m; g.lineWidth = 2; g.setLineDash([12, 6]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); }
    // traffic (TCAS)
    for (const tr of st.traffic || []) {
      const [x, y] = toScr(tr.x, tr.z); const rel = Math.round((tr.y - f.pos.y) / U.FT / 100); const dist = Math.hypot(tr.x - f.pos.x, tr.z - f.pos.z) / U.NM;
      const col = Math.abs(rel) < 9 && dist < 3 ? COL.a : '#fff';
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 2; if (Math.abs(rel) < 12 && dist < 6) diamond(g, x, y, 6, 8); else diamondS(g, x, y, 6, 8);
      txt(g, (rel >= 0 ? '+' : '-') + U.pad(Math.abs(rel), 2), x, rel >= 0 ? y - 16 : y + 16, col, 14, 'center');
      if (Math.abs(tr.vs) > 2.5) txt(g, tr.vs > 0 ? '↑' : '↓', x + 12, y, col, 15, 'center');
    }
    g.restore();
    // aircraft symbol
    if (plan) { const [x, y] = toScr(f.pos.x, f.pos.z); g.save(); g.translate(x, y); g.rotate(hdg * U.DEG); acSym(g); g.restore(); }
    else { g.save(); g.translate(cx, cy); acSym(g); g.restore(); }
    if (!plan) {
      // lubber line / heading box
      g.fillStyle = '#000'; g.fillRect(cx - 28, 4, 56, 28); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(cx - 28, 4, 56, 28); txt(g, U.pad(Math.round(hdg) % 360, 3), cx, 18, '#fff', 20, 'center', true);
      g.strokeStyle = COL.y; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - R - 2); g.lineTo(cx, cy - R + 18); g.stroke();
      // selected heading
      if (!A.fcu.hdgDashed) { const a = (A.fcu.hdg - hdg - 90) * U.DEG; g.fillStyle = COL.c; g.save(); g.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.rotate(a + Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(-7, -14); g.lineTo(7, -14); g.closePath(); g.fill(); g.restore(); }
      // track diamond
      const ta = (oo.trk - hdg - 90) * U.DEG; g.strokeStyle = COL.g; g.lineWidth = 2; diamondS(g, cx + Math.cos(ta) * (R - 6), cy + Math.sin(ta) * (R - 6), 5, 7);
    }
    // header info
    txt(g, 'GS', 8, 16, '#fff', 15); txt(g, Math.round(oo.gsKt) + '', 34, 16, COL.g, 18); txt(g, 'TAS', 80, 16, '#fff', 15); txt(g, Math.round(oo.tas) + '', 112, 16, COL.g, 18);
    const wd = Math.round(oo.windDirDeg), ws = Math.round(oo.windSpdKt); txt(g, U.pad(wd % 360, 3) + '/' + ws, 8, 38, COL.g, 17);
    if (ws > 2) { const a = (wd - hdg + 90) * U.DEG; g.save(); g.translate(30, 66); g.rotate(a); g.strokeStyle = COL.g; g.lineWidth = 2; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.moveTo(14, 0); g.lineTo(8, -5); g.moveTo(14, 0); g.lineTo(8, 5); g.stroke(); g.restore(); }
    if (fp && fp.legs.length > 1 && fp.active < fp.legs.length) {
      const w = fp.legs[fp.active]; const dnm = Math.hypot(w.x - f.pos.x, w.z - f.pos.z) / U.NM; const brg = U.hdgOf(w.x - f.pos.x, w.z - f.pos.z);
      txt(g, w.id, 380, 16, '#fff', 17); txt(g, U.pad(Math.round(brg) % 360, 3) + '°', 470, 16, COL.g, 17);
      txt(g, dnm.toFixed(dnm < 20 ? 1 : 0), 410, 38, COL.g, 18, 'right'); txt(g, 'NM', 414, 38, COL.c, 14);
      const eta = st.utc + (dnm / Math.max(60, oo.gsKt)) * 3600; txt(g, fmtTime(eta), 500, 60, COL.g, 17, 'right');
    }
    txt(g, mode, 8, 494, COL.g, 14);
    if (st.sys.gpwsAlert && st.sys.gpwsAlert !== 'GLIDESLOPE') txt(g, st.sys.gpwsAlert, 256, 470, COL.r, 22, 'center', true);
    if (mode === 'ROSE ILS' && ie) { const d = FS.Nav.ils(ie, f.pos.x, f.pos.y, f.pos.z); g.strokeStyle = '#fff'; for (let k = -2; k <= 2; k++) if (k) { g.beginPath(); g.arc(cx + k * 40, cy, 4, 0, 7); g.stroke(); } if (d.inRange) { g.strokeStyle = COL.m; g.lineWidth = 4; const lx = cx + U.clamp(-d.locDev, -2.5, 2.5) * 40; g.beginPath(); g.moveTo(lx, cy - 70); g.lineTo(lx, cy + 70); g.stroke(); } txt(g, ie.ils.ident + ' ' + ie.ils.freq.toFixed(2), 380, 494, COL.m, 15); }
  };
  function acSym(g) { g.strokeStyle = COL.y; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -18); g.lineTo(0, 26); g.moveTo(-22, 0); g.lineTo(22, 0); g.moveTo(-9, 20); g.lineTo(9, 20); g.stroke(); }
  function fmtTime(sec) { sec = ((sec % 86400) + 86400) % 86400; const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return U.pad(h, 2) + U.pad(m, 2); }
  D.fmtTime = fmtTime;
  // =================== E/WD ===================
  D.drawEWD = function (st) {
    const o = D.ewd, g = o.g, f = st.fdm, s = st.sys, A = st.ap;
    g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); if (!st.powered) return;
    // N1 gauges
    f.engines.forEach((e, i) => {
      const cx = 120 + i * 190, cy = 92, R = 58;
      gauge(g, cx, cy, R, e.n1, 0, 110, -200, 20, e.n1 > 100.5 ? COL.r : COL.g, e.state === 'off' && e.n1 < 2);
      // thrust lever position (cyan circle) and limit
      const lv = st.levers[i]; const lvN1 = lv * 100; const la = (-200 + (220) * (lvN1 / 110)) * U.DEG; g.strokeStyle = COL.c; g.lineWidth = 2; g.beginPath(); g.arc(cx + Math.cos(la) * (R + 6), cy + Math.sin(la) * (R + 6), 4, 0, 7); g.stroke();
      txt(g, e.n1.toFixed(1), cx + 48, cy + 32, e.state === 'off' && e.n1 < 2 ? COL.a : COL.g, 24, 'right', true);
      // EGT
      gauge(g, cx, cy + 128, 40, e.egt, 0, 1100, -200, 20, e.egt > 1060 ? COL.r : COL.g, e.state === 'off' && e.n2 < 5, true);
      txt(g, Math.round(e.egt) + '', cx + 30, cy + 155, COL.g, 20, 'right');
      txt(g, e.n2.toFixed(1), cx + 10, cy + 196, COL.g, 20, 'center'); txt(g, Math.round(e.ff / 10) * 10 + '', cx + 10, cy + 222, COL.g, 20, 'center');
      if (e.state === 'starting') txt(g, 'AVAIL', 0, 0, '#000');
      if (e.revFrac > 0.1) txt(g, 'REV', cx - 20, cy - 10, e.revFrac > 0.95 ? COL.g : COL.a, 20, 'center', true);
      if (e.fire) txt(g, 'FIRE', cx, cy - 60, COL.r, 18, 'center', true);
    });
    txt(g, 'N1', 215, 92, '#fff', 17, 'center'); txt(g, '%', 215, 112, COL.c, 15, 'center');
    txt(g, 'EGT', 215, 210, '#fff', 17, 'center'); txt(g, '°C', 215, 228, COL.c, 15, 'center');
    txt(g, 'N2', 215, 288, '#fff', 17, 'center'); txt(g, 'FF', 215, 314, '#fff', 17, 'center'); txt(g, 'KG/H', 215, 332, COL.c, 13, 'center');
    // thrust rating
    const det = FS.AP.leverDetent(Math.max(st.levers[0], st.levers[1]));
    const rating = det === 'TOGA' ? 'TOGA' : det === 'FLX' ? (A.phase === 'takeoff' ? 'FLX' : 'MCT') : 'CLB';
    const rN1 = f.engines[0].ratingN1(rating === 'FLX' ? 'FLX' : rating);
    txt(g, rating, 420, 18, COL.c, 18); txt(g, rN1.toFixed(1) + '%', 500, 18, COL.g, 18, 'right');
    // FOB
    txt(g, 'FOB :', 360, 200, '#fff', 18); txt(g, Math.round(f.fuel / 10) * 10 + '', 495, 200, COL.g, 22, 'right', true); txt(g, 'KG', 500, 220, COL.c, 13, 'right');
    // flaps
    const fx = 370, fy = 270; txt(g, 'S', fx, fy - 20, '#fff', 16, 'center'); txt(g, 'F', fx + 110, fy - 20, '#fff', 16, 'center');
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(fx + 30, fy - 8); g.lineTo(fx + 80, fy - 8); g.lineTo(fx + 84, fy); g.lineTo(fx + 26, fy); g.closePath(); g.fill();
    const fp = f.flapPos; const sl = Math.min(1, fp), fl = U.clamp((fp - 1) / 4, 0, 1);
    g.fillStyle = COL.g; g.beginPath(); g.arc(fx + 26 - sl * 26, fy + sl * 12, 5, 0, 7); g.fill(); g.beginPath(); g.arc(fx + 84 + fl * 26, fy + fl * 14, 5, 0, 7); g.fill();
    const cl = f.t.confLabels[f.confIdx]; txt(g, f.confIdx ? cl : '', fx + 55, fy + 22, Math.abs(fp - f.confIdx) < 0.02 ? COL.g : COL.c, 18, 'center');
    // separation line
    g.strokeStyle = '#6d7480'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 352); g.lineTo(502, 352); g.moveTo(330, 352); g.lineTo(330, 506); g.stroke();
    // warnings / memo
    let y = 372;
    for (const w of s.warnings.slice(0, 6)) { txt(g, w.title, 14, y, w.lvl === 3 ? COL.r : COL.a, 17); y += 20; for (const l of w.lines.slice(0, 3)) { if (y > 500) break; txt(g, '-' + l, 24, y, COL.c, 15); y += 18; } if (y > 500) break; }
    if (!s.warnings.length) for (const m of (s.memo || []).slice(0, 7)) { const done = !m.includes('....'); txt(g, m, 14, y, done ? COL.g : COL.c, 16); y += 19; }
    let y2 = 372; if (FS.S.fdm.o.onGround === false && s.warnings.length === 0) { }
    if (s.memo && s.warnings.length) for (const m of s.memo.slice(0, 5)) { txt(g, m, 338, y2, COL.g, 14); y2 += 18; }
  };
  function gauge(g, cx, cy, R, v, vmin, vmax, a0, a1, col, xx, small) {
    g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, R, a0 * U.DEG, a1 * U.DEG); g.stroke();
    const redA = (a0 + (a1 - a0) * ((small ? 1060 : 101) - vmin) / (vmax - vmin)) * U.DEG; g.strokeStyle = COL.r; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R, redA, a1 * U.DEG); g.stroke();
    if (xx) { txt(g, 'XX', cx, cy, COL.a, 20, 'center'); return; }
    for (let k = 0; k <= 10; k += (small ? 5 : 2)) { const a = (a0 + (a1 - a0) * k / 10) * U.DEG; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
    const a = (a0 + (a1 - a0) * U.clamp((v - vmin) / (vmax - vmin), 0, 1)) * U.DEG;
    g.strokeStyle = col; g.lineWidth = 3.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R + 3), cy + Math.sin(a) * (R + 3)); g.stroke();
    g.fillStyle = 'rgba(56,240,72,0.15)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R - 2, a0 * U.DEG, a); g.closePath(); g.fill();
  }
  // =================== SD ===================
  D.autoPage = function (st) {
    const f = st.fdm, s = st.sys;
    if (D.sdManual) return D.sdManual;
    if (s.apuMaster && !s.apuAvail || (s.apuAvail && f.engines.every(e => e.state === 'off'))) return 'APU';
    if (f.engines.some(e => e.state === 'starting') || s.modeSel === 'IGN') return 'ENG';
    if (f.o.onGround) return 'WHEEL';
    if (f.o.ra / U.FT < 16000 && f.gearLever && !f.o.onGround) return 'WHEEL';
    if (f.o.ra / U.FT > 1500 && !f.o.onGround) return 'CRUISE';
    return 'WHEEL';
  };
  D.drawSD = function (st) {
    const o = D.sd, g = o.g, f = st.fdm, s = st.sys, oo = f.o;
    g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); if (!st.powered) return;
    const page = D.autoPage(st); D.sdPage = page;
    txt(g, page, 14, 20, '#fff', 20, 'left', true); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(14, 32); g.lineTo(14 + page.length * 12, 32); g.stroke();
    const on = (b) => b ? COL.g : COL.a;
    if (page === 'WHEEL') {
      // gear
      const gp = f.gearPos; const gc = gp > 0.99 ? COL.g : gp < 0.01 ? '#444' : COL.r;
      for (const [x, y, lbl] of [[256, 110, 'NOSE'], [140, 190, 'L'], [372, 190, 'R']]) { g.fillStyle = gc; g.beginPath(); g.moveTo(x - 18, y - 14); g.lineTo(x + 18, y - 14); g.lineTo(x, y + 10); g.closePath(); g.fill(); }
      txt(g, 'LDG GEAR', 256, 60, '#fff', 16, 'center'); txt(g, gp > 0.99 ? 'DOWN & LOCKED' : gp < 0.01 ? 'UP & LOCKED' : 'IN TRANSIT', 256, 80, gc === '#444' ? '#aaa' : gc, 15, 'center');
      // brakes
      txt(g, 'BRAKES', 256, 250, '#fff', 16, 'center');
      s.brakeTemp.forEach((t, k) => { const x = [90, 170, 342, 422][k]; g.strokeStyle = '#fff'; g.strokeRect(x - 30, 270, 60, 40); txt(g, Math.round(t / 5) * 5 + '', x, 290, t > 300 ? COL.a : COL.g, 20, 'center'); });
      txt(g, '°C', 256, 290, COL.c, 14, 'center');
      txt(g, 'AUTO BRK', 256, 350, '#fff', 16, 'center'); txt(g, ['OFF', 'LO', 'MED', 'MAX'][f.autobrake] + (f.abActive ? ' (DECEL)' : ''), 256, 372, f.autobrake ? COL.g : '#aaa', 18, 'center');
      txt(g, 'PARK BRK', 256, 410, '#fff', 15, 'center'); txt(g, f.parkBrake ? 'ON' : 'OFF', 256, 430, f.parkBrake ? COL.a : COL.g, 17, 'center');
      txt(g, 'SPLRS', 60, 410, '#fff', 15, 'center'); txt(g, f.spoilersArmed ? 'ARMED' : (f.spoilers > 0.1 ? 'EXT' : 'RET'), 60, 430, COL.g, 16, 'center');
      txt(g, 'NWS ' + Math.round((f.nwsAngle || 0) * U.RAD) + '°', 440, 420, COL.g, 16, 'center');
    } else if (page === 'ENG') {
      f.engines.forEach((e, i) => { const x = 140 + i * 230; txt(g, 'ENG ' + (i + 1), x, 60, '#fff', 18, 'center'); txt(g, 'OIL PSI', x, 100, '#fff', 14, 'center'); txt(g, Math.round(e.oilP) + '', x, 122, e.oilP > 13 || e.n2 < 10 ? COL.g : COL.r, 22, 'center'); txt(g, 'OIL TEMP', x, 160, '#fff', 14, 'center'); txt(g, Math.round(30 + e.n2 * 0.9) + '', x, 182, COL.g, 20, 'center'); txt(g, 'VIB N1  ' + (e.n1 * 0.008).toFixed(1), x, 220, COL.g, 16, 'center'); txt(g, 'VIB N2  ' + (e.n2 * 0.009).toFixed(1), x, 244, COL.g, 16, 'center'); txt(g, 'START', x, 290, '#fff', 15, 'center'); txt(g, e.starterValve ? 'OPEN' : 'CLOSED', x, 312, e.starterValve ? COL.g : '#aaa', 16, 'center'); txt(g, 'IGN', x, 350, '#fff', 15, 'center'); txt(g, e.state === 'starting' && e.n2 > 16 ? 'A' : '-', x, 372, COL.g, 16, 'center'); txt(g, 'BLEED ' + Math.round(s.bleedPsi(i)) + ' PSI', x, 410, s.bleedPsi(i) > 25 ? COL.g : COL.a, 16, 'center'); txt(g, 'F.USED ' + Math.round(((s._fu || {})[i]) || 0), x, 440, COL.g, 15, 'center'); });
    } else if (page === 'APU') {
      txt(g, 'APU ' + (s.apuAvail ? 'AVAIL' : ''), 256, 60, COL.g, 20, 'center'); gauge(g, 160, 170, 60, s.apuN, 0, 110, -200, 20, COL.g, s.apuN < 0.5); txt(g, 'N %', 160, 250, '#fff', 15, 'center'); txt(g, Math.round(s.apuN) + '', 160, 272, COL.g, 22, 'center');
      const apuEgt = s.apuN > 5 ? 300 + Math.min(s.apuN, 60) * 6 - Math.max(0, s.apuN - 60) * 4 : 20; gauge(g, 360, 170, 60, apuEgt, 0, 1100, -200, 20, COL.g, s.apuN < 0.5, true); txt(g, 'EGT °C', 360, 250, '#fff', 15, 'center'); txt(g, Math.round(apuEgt) + '', 360, 272, COL.g, 22, 'center');
      txt(g, 'FLAP ' + (s.apuFlap > 0.99 ? 'OPEN' : s.apuFlap > 0 ? 'MOVING' : 'CLOSED'), 256, 330, COL.g, 17, 'center'); txt(g, 'BLEED ' + (s.apuBleed && s.apuAvail ? '42 PSI' : 'XX'), 256, 360, s.apuBleed ? COL.g : '#aaa', 17, 'center'); txt(g, 'GEN ' + (s.apuAvail ? '115V 400HZ' : 'XX'), 256, 390, s.apuAvail ? COL.g : '#aaa', 17, 'center');
    } else if (page === 'HYD') {
      [['GREEN', s.hyd.g, 110], ['BLUE', s.hyd.b, 256], ['YELLOW', s.hyd.y, 402]].forEach(([n, p, x]) => { txt(g, n, x, 70, p > 1500 ? '#fff' : COL.a, 18, 'center'); txt(g, Math.round(p / 50) * 50 + '', x, 100, p > 1500 ? COL.g : COL.a, 24, 'center'); g.strokeStyle = p > 1500 ? COL.g : COL.a; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 300); g.stroke(); g.strokeRect(x - 30, 300, 60, 80); });
      txt(g, 'PTU', 256, 200, s.hydPumps.ptu ? COL.g : COL.a, 16, 'center');
    } else if (page === 'ELEC') {
      const box = (x, y, n, ok, val) => { g.strokeStyle = ok ? '#fff' : COL.a; g.strokeRect(x - 45, y - 26, 90, 52); txt(g, n, x, y - 12, ok ? '#fff' : COL.a, 15, 'center'); txt(g, val, x, y + 12, ok ? COL.g : COL.a, 15, 'center'); };
      box(110, 80, 'BAT 1', s.bat1, s.bat1 ? '28V' : 'OFF'); box(400, 80, 'BAT 2', s.bat2, s.bat2 ? '28V' : 'OFF');
      box(90, 330, 'GEN 1', f.engines[0].state === 'running' && s.gen1, f.engines[0].state === 'running' ? '115V' : 'XX'); box(420, 330, 'GEN 2', f.engines[1].state === 'running' && s.gen2, f.engines[1].state === 'running' ? '115V' : 'XX');
      box(256, 330, 'APU GEN', s.apuAvail, s.apuAvail ? '115V' : 'XX'); box(256, 430, 'EXT PWR', s.extPwr && s.extAvail, s.extAvail ? '115V' : 'XX');
      txt(g, 'AC BUS ' + (s.acPowered() ? 'NORM' : 'OFF'), 256, 200, s.acPowered() ? COL.g : COL.a, 18, 'center'); txt(g, 'DC BUS ' + (s.dcPowered() ? 'NORM' : 'OFF'), 256, 160, s.dcPowered() ? COL.g : COL.a, 18, 'center');
    } else if (page === 'FUEL') {
      const tk = s.tanks; txt(g, 'F.USED', 256, 60, '#fff', 16, 'center');
      [['L', tk.L, 120], ['CTR', tk.C, 256], ['R', tk.R, 392]].forEach(([n, q, x]) => { g.strokeStyle = '#fff'; g.strokeRect(x - 60, 180, 120, 60); txt(g, Math.round(q / 10) * 10 + '', x, 210, COL.g, 22, 'center'); txt(g, n, x, 255, '#fff', 15, 'center'); });
      const pp = s.pumps; [['L1', 90], ['L2', 150], ['C1', 226], ['C2', 286], ['R1', 362], ['R2', 422]].forEach(([k, x]) => { g.strokeStyle = pp[k] ? COL.g : COL.a; g.strokeRect(x - 14, 280, 28, 28); txt(g, pp[k] ? '|' : '—', x, 294, pp[k] ? COL.g : COL.a, 18, 'center'); });
      txt(g, 'FOB ' + Math.round(f.fuel) + ' KG', 256, 360, COL.g, 20, 'center'); txt(g, 'X FEED ' + (s.xfeed ? 'OPEN' : 'SHUT'), 256, 400, COL.g, 16, 'center');
    } else if (page === 'DOOR') {
      txt(g, 'CABIN', 256, 60, '#fff', 16, 'center'); g.strokeStyle = '#fff'; g.beginPath(); g.ellipse(256, 270, 60, 190, 0, 0, 7); g.stroke();
      for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) { const y = 140 + k * 85; g.fillStyle = s.doorsOpen > 0.5 && sd < 0 && (k === 0 || k === 3) ? COL.a : COL.g; g.fillRect(256 + sd * 62 - (sd < 0 ? 14 : 0), y, 14, 22); }
      txt(g, s.doorsOpen > 0.5 ? 'CABIN DOORS OPEN' : 'ALL DOORS CLOSED', 256, 480, s.doorsOpen > 0.5 ? COL.a : COL.g, 16, 'center');
    } else if (page === 'CRUISE') {
      txt(g, 'ENG', 256, 60, '#fff', 17, 'center'); f.engines.forEach((e, i) => { const x = 160 + i * 190; txt(g, 'F.USED ' + Math.round(((s._fu || {})[i]) || 0), x, 90, COL.g, 16, 'center'); txt(g, 'OIL ' + Math.round(e.oilP), x, 115, COL.g, 16, 'center'); txt(g, 'VIB ' + (e.n1 * 0.008).toFixed(1), x, 140, COL.g, 16, 'center'); });
      txt(g, 'AIR', 256, 190, '#fff', 17, 'center'); txt(g, 'CAB ALT ' + Math.round(s.cabinAlt / 50) * 50 + ' FT', 256, 220, COL.g, 17, 'center'); txt(g, 'CAB V/S ' + Math.round(s.cabinVs / 50) * 50 + ' FT/MIN', 256, 246, COL.g, 17, 'center'); txt(g, 'ΔP ' + Math.max(0, (FS.Atmo.state(0).P - FS.Atmo.state(f.pos.y).P) / 6895 * (1 - s.cabinAlt / Math.max(1, f.pos.y / U.FT))).toFixed(1) + ' PSI', 256, 272, COL.g, 17, 'center');
      txt(g, 'CKPT 22°  FWD 23°  AFT 22°', 256, 320, COL.g, 16, 'center');
    } else if (page === 'STS') {
      let y = 70; const list = s.warnings.filter(w => w.lvl >= 2); if (!list.length) txt(g, 'NORMAL', 256, 120, COL.g, 22, 'center'); for (const w of list) { txt(g, w.title, 20, y, COL.a, 16); y += 24; }
    }
    // bottom strip
    g.strokeStyle = '#6d7480'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 470); g.lineTo(512, 470); g.moveTo(170, 470); g.lineTo(170, 512); g.moveTo(340, 470); g.lineTo(340, 512); g.stroke();
    txt(g, 'TAT ' + Math.round(oo.oat + (oo.tas * U.KT) ** 2 / 2010) + '°C', 10, 482, '#fff', 14); txt(g, 'SAT ' + Math.round(oo.oat) + '°C', 10, 500, '#fff', 14);
    txt(g, fmtTime(st.utc).slice(0, 2) + 'H' + fmtTime(st.utc).slice(2), 255, 491, COL.g, 18, 'center');
    txt(g, 'GW', 350, 491, '#fff', 14); txt(g, Math.round(f.mass / 100) * 100 + '', 500, 491, COL.g, 18, 'right');
  };
  D.sdPages = ['ENG', 'APU', 'HYD', 'ELEC', 'FUEL', 'DOOR', 'WHEEL', 'CRUISE', 'STS'];
  return D;
})();

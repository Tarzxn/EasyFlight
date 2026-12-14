// ===== Interactive cockpit panels: FCU/EFIS, MCDU, overhead, pedestal, centre panel =====
FS.Panels = (function () {
  const U = FS.U, D = FS.Displays;
  const COL = { g: '#38f048', c: '#2ee6ff', m: '#ff4dff', a: '#ffab1f', w: '#ffffff', r: '#ff3030', y: '#ffee22', panel: '#3e4a54', panelD: '#2e3842', btn: '#1c2228', lcd: '#0b0f0c' };
  const P = {};
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d'), w, h, regions: [] }; }
  P.fcu = mk(1280, 200); P.mcdu = mk(512, 680); P.ovh = mk(1024, 1024); P.ped = mk(1024, 640); P.ctr = mk(512, 400);
  const F = (sz, b) => `${b ? 'bold ' : ''}${sz}px "Arial Narrow", Arial, sans-serif`;
  function txt(g, s, x, y, col, sz, align, b) { g.fillStyle = col; g.font = F(sz || 16, b); g.textAlign = align || 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
  function region(p, x, y, w, h, opts) { p.regions.push(Object.assign({ x, y, w, h }, opts)); }
  // Airbus-style lit pushbutton
  function pb(p, x, y, w, h, top, bottom, topOn, botOn, topCol, botCol, onClick) {
    const g = p.g; g.fillStyle = '#11161b'; g.fillRect(x, y, w, h); g.strokeStyle = '#59636d'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    if (top) txt(g, top, x + w / 2, y + h * 0.3, topOn ? (topCol || COL.a) : '#333a40', Math.min(15, h * 0.32), 'center', true);
    if (bottom) txt(g, bottom, x + w / 2, y + h * 0.72, botOn ? (botCol || '#fff') : '#333a40', Math.min(15, h * 0.32), 'center', true);
    if (botOn && bottom === '') { g.fillStyle = COL.g; g.fillRect(x + w * 0.3, y + h * 0.62, w * 0.4, 5); }
    region(p, x, y, w, h, { click: onClick });
  }
  function label(g, s, x, y, sz) { txt(g, s, x, y, '#e8edf2', sz || 13, 'center', true); }
  function knob(p, x, y, r, lbl, opts) { const g = p.g; g.fillStyle = '#20262c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#7a848e'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#3a434c'; g.beginPath(); g.arc(x, y, r * 0.6, 0, 7); g.fill(); if (lbl) label(g, lbl, x, y + r + 12, 12); region(p, x - r, y - r, r * 2, r * 2, opts); }
  function lcd(g, x, y, w, h) { g.fillStyle = COL.lcd; g.fillRect(x, y, w, h); g.strokeStyle = '#222'; g.strokeRect(x, y, w, h); }
  function sw(p, x, y, lbl, positions, idx, onClick) { // vertical toggle switch
    const g = p.g; label(g, lbl, x, y - 30, 12); g.fillStyle = '#20262c'; g.fillRect(x - 10, y - 18, 20, 46);
    const n = positions.length; const py = y - 14 + (idx / Math.max(1, n - 1)) * 36; g.fillStyle = '#c9ced4'; g.fillRect(x - 7, py, 14, 10);
    positions.forEach((s, i) => txt(g, s, x + 30, y - 12 + (i / Math.max(1, n - 1)) * 40, '#e8edf2', 11, 'left'));
    region(p, x - 16, y - 24, 60, 56, { click: onClick });
  }
  const S = () => FS.S; const A = () => FS.AP; const Y = () => FS.Sys;
  // ================= FCU + EFIS + MASTER lights =================
  P.drawFCU = function () {
    const p = P.fcu, g = p.g; p.regions = []; const ap = A(), fcu = ap.fcu, sys = Y(), pw = S().powered;
    g.fillStyle = COL.panel; g.fillRect(0, 0, p.w, p.h);
    // master warning / caution
    const fl = Date.now() % 800 < 450;
    pb(p, 8, 20, 84, 60, 'MASTER', 'WARN', sys.masterWarn && fl, sys.masterWarn && fl, COL.r, COL.r, () => sys.clearMaster());
    pb(p, 8, 100, 84, 60, 'MASTER', 'CAUT', sys.masterCaut, sys.masterCaut, COL.a, COL.a, () => sys.clearMaster());
    // EFIS
    const E = D.efis; const ex = 110;
    g.fillStyle = COL.panelD; g.fillRect(ex, 6, 300, 188);
    knob(p, ex + 50, 60, 30, 'BARO', { wheel: (d) => { E.qnh = U.clamp(E.qnh + d, 945, 1050); FS.Atmo._pilotQnh = E.qnh; }, click: (b) => { if (b === 2) E.inHg = !E.inHg; else E.baroStd = !E.baroStd; } });
    lcd(g, ex + 10, 110, 90, 28); txt(g, E.baroStd ? 'Std' : (E.inHg ? (E.qnh * 0.02953).toFixed(2) : String(Math.round(E.qnh))), ex + 55, 124, pw ? '#ffd27a' : '#222', 20, 'center', true);
    pb(p, ex + 120, 26, 54, 40, '', 'FD', false, E.fd && ap.fd, null, COL.g, () => { ap.fd = !ap.fd; E.fd = ap.fd; });
    pb(p, ex + 180, 26, 54, 40, '', 'LS', false, E.ls, null, COL.g, () => { E.ls = !E.ls; });
    const modes = ['ROSE ILS', 'ROSE VOR', 'ROSE NAV', 'ARC', 'PLAN'];
    knob(p, ex + 150, 120, 26, 'ND MODE', { click: (b) => { const i = modes.indexOf(E.mode); E.mode = modes[(i + (b === 2 ? modes.length - 1 : 1)) % modes.length]; }, wheel: (d) => { const i = modes.indexOf(E.mode); E.mode = modes[U.clamp(i + d, 0, modes.length - 1)]; } });
    txt(g, E.mode, ex + 150, 170, '#e8edf2', 11);
    const ranges = [10, 20, 40, 80, 160, 320];
    knob(p, ex + 225, 120, 26, 'RANGE', { click: (b) => { const i = ranges.indexOf(E.range); E.range = ranges[U.clamp(i + (b === 2 ? -1 : 1), 0, 5)]; }, wheel: (d) => { const i = ranges.indexOf(E.range); E.range = ranges[U.clamp(i + d, 0, 5)]; } });
    txt(g, String(E.range), ex + 225, 170, '#e8edf2', 11);
    ['CSTR', 'WPT', 'VOR.D', 'NDB', 'ARPT'].forEach((n, i) => { const k = ({ CSTR: 'cstr', WPT: 'wpt', 'VOR.D': 'vord', NDB: 'ndb', ARPT: 'arpt' })[n]; pb(p, ex + 248 + 0, 6 + i * 37, 48, 32, '', n, false, E[k], null, COL.g, () => { E[k] = !E[k]; }); });
    // FCU proper
    const fx = 430;
    g.fillStyle = COL.panelD; g.fillRect(fx, 6, 840, 188);
    // SPD
    lcd(g, fx + 20, 20, 130, 50);
    label(g, fcu.machMode ? 'MACH' : 'SPD', fx + 85, 12, 11);
    txt(g, pw ? (fcu.spdManaged ? '---' : (fcu.machMode ? '.' + Math.round(fcu.mach * 100) : U.pad(Math.round(fcu.spd), 3))) : '', fx + 80, 46, '#ffb54a', 36, 'center', true);
    if (fcu.spdManaged && pw) { g.fillStyle = '#ffb54a'; g.beginPath(); g.arc(fx + 135, 46, 6, 0, 7); g.fill(); }
    knob(p, fx + 85, 125, 34, '', { wheel: (d) => ap.knob('spd', 'turn', d), click: (b) => ap.knob('spd', b === 2 ? 'pull' : 'push') });
    pb(p, fx + 20, 165, 60, 26, '', 'SPD MACH', false, false, null, null, () => ap.knob('spd', 'machToggle'));
    pb(p, fx + 160, 120, 64, 40, '', 'LOC', false, ap.locArmed || ap.lat === 'LOC' || ap.lat === 'LOC*', null, COL.g, () => ap.pressLOC());
    // HDG
    lcd(g, fx + 240, 20, 150, 50); label(g, fcu.trkMode ? 'TRK' : 'HDG', fx + 285, 12, 11); label(g, 'LAT', fx + 360, 12, 11);
    txt(g, pw ? (fcu.hdgDashed ? '---' : U.pad(Math.round(fcu.hdg) % 360 === 0 ? 360 : Math.round(fcu.hdg), 3)) : '', fx + 305, 46, '#ffb54a', 36, 'center', true);
    if (fcu.hdgDashed && pw && (ap.lat === 'NAV' || ap.navArmed)) { g.fillStyle = '#ffb54a'; g.beginPath(); g.arc(fx + 372, 46, 6, 0, 7); g.fill(); }
    knob(p, fx + 315, 125, 34, '', { wheel: (d) => ap.knob('hdg', 'turn', d), click: (b) => ap.knob('hdg', b === 2 ? 'pull' : 'push') });
    pb(p, fx + 400, 30, 70, 40, 'HDG V/S', 'TRK FPA', true, true, '#ddd', '#ddd', () => ap.toggleTrkFpa());
    // AP buttons
    pb(p, fx + 400, 90, 64, 40, '', 'AP1', false, ap.ap1, null, COL.g, () => ap.toggleAP(1));
    pb(p, fx + 470, 90, 64, 40, '', 'AP2', false, ap.ap2, null, COL.g, () => ap.toggleAP(2));
    pb(p, fx + 435, 140, 64, 40, '', 'A/THR', false, ap.athr, null, COL.g, () => ap.toggleATHR());
    // ALT
    lcd(g, fx + 540, 20, 170, 50); label(g, 'ALT', fx + 600, 12, 11); label(g, 'LVL/CH', fx + 680, 12, 11);
    txt(g, pw ? U.pad(fcu.alt, 5) : '', fx + 610, 46, '#ffb54a', 36, 'center', true);
    if (pw && (ap.vert === 'CLB' || ap.vert === 'DES' || ap.clbArmed && ap.vert === 'SRS')) { g.fillStyle = '#ffb54a'; g.beginPath(); g.arc(fx + 698, 46, 6, 0, 7); g.fill(); }
    knob(p, fx + 600, 125, 34, '', { wheel: (d) => ap.knob('alt', 'turn', d), click: (b) => ap.knob('alt', b === 2 ? 'pull' : 'push') });
    pb(p, fx + 645, 150, 56, 30, '', fcu.altInc === 100 ? '100' : '1000', false, true, null, '#fff', () => ap.knob('alt', 'inc'));
    pb(p, fx + 710, 110, 64, 40, '', 'APPR', false, ap.apprArmed || ap.vert === 'G/S' || ap.vert === 'G/S*' || ap.vert === 'LAND', null, COL.g, () => ap.pressAPPR());
    // V/S
    lcd(g, fx + 720, 20, 110, 50); label(g, fcu.fpaMode ? 'FPA' : 'V/S', fx + 775, 12, 11);
    let vsTxt = '-----'; if (!fcu.vsDashed && (ap.vert === 'V/S' || ap.vert === 'FPA')) vsTxt = fcu.fpaMode ? (fcu.vs >= 0 ? '+' : '-') + Math.abs(fcu.vs).toFixed(1) : (fcu.vs >= 0 ? '+' : '-') + U.pad(Math.abs(Math.round(fcu.vs / 100)), 2) + 'oo';
    txt(g, pw ? vsTxt : '', fx + 775, 46, '#ffb54a', 30, 'center', true);
    knob(p, fx + 785, 150, 28, '', { wheel: (d) => ap.knob('vs', 'turn', d), click: (b) => ap.knob('vs', b === 2 ? 'pull' : 'push') });
    label(g, 'scroll = turn · L-click = push · R-click = pull', fx + 300, 190, 10);
  };
  // ================= MCDU =================
  const M = { page: 'F-PLN', scroll: 0, sp: '', msg: '', perfPhase: 'TO', focus: false };
  P.mcduState = M;
  function mcduLines() {
    const fp = FS.Nav.fp, f = S().fdm, ap = A(), L = []; // array of 13 rows: [leftText,leftCol, rightText,rightCol, center]
    const blank = () => ({ l: '', r: '', c: '', lc: '#fff', rc: '#fff', cc: '#fff', small: false });
    for (let i = 0; i < 13; i++) L.push(blank());
    const set = (row, k, s, col, small) => { L[row][k] = s; L[row][k[0] + 'c'] = col || '#fff'; if (small) L[row].small = true; };
    if (M.page === 'INIT') {
      set(0, 'c', 'INIT', '#fff');
      set(1, 'l', 'CO RTE', '#fff', 1); set(1, 'r', 'FROM/TO', '#fff', 1);
      set(2, 'l', '[         ]', COL.c); set(2, 'r', (fp.origin ? fp.origin.icao : '____') + '/' + (fp.dest ? fp.dest.icao : '____'), fp.origin ? COL.c : COL.a);
      set(3, 'l', 'ALTN/CO RTE', '#fff', 1); set(4, 'l', 'NONE', COL.c);
      set(5, 'l', 'FLT NBR', '#fff', 1); set(6, 'l', fp.flightNo, COL.c);
      set(7, 'l', 'COST INDEX', '#fff', 1); set(8, 'l', String(fp.costIndex), COL.c);
      set(9, 'l', 'CRZ FL/TEMP', '#fff', 1); set(10, 'l', 'FL' + fp.crzFL + '/' + Math.round(FS.Atmo.oatC(fp.crzFL * 100 * U.FT)) + '°', COL.c);
      set(9, 'r', 'GW / FOB', '#fff', 1); set(10, 'r', (f.mass / 1000).toFixed(1) + '/' + (f.fuel / 1000).toFixed(1), COL.g);
    } else if (M.page === 'F-PLN') {
      set(0, 'l', ' FROM', '#fff', 1); set(0, 'r', fp.flightNo + '  ', '#fff', 1);
      const start = Math.max(0, fp.active - 1) + M.scroll;
      for (let k = 0; k < 5; k++) {
        const i = start + k; const row = 1 + k * 2; if (i >= fp.legs.length) { if (i === fp.legs.length) set(row + 1, 'c', '----- END OF F-PLN -----', '#fff'); break; }
        const l = fp.legs[i], prev = fp.legs[i - 1];
        const col = i === fp.active ? '#fff' : COL.g;
        if (prev) { const trk = U.hdgOf(l.x - prev.x, l.z - prev.z); const d = Math.hypot(l.x - prev.x, l.z - prev.z) / U.NM; set(row, 'l', ' C' + U.pad(Math.round(trk) % 360, 3) + '°', col, 1); set(row, 'r', Math.round(d) + 'NM    ', col, 1); }
        set(row + 1, 'l', l.id, col); set(row + 1, 'r', l.altCst ? '/' + (l.altCst >= 10000 ? 'FL' + Math.round(l.altCst / 100) : l.altCst) : (l.type === 'RWY' ? '/' + Math.round(l.alt / U.FT) : '/ ----'), l.altCst ? COL.m : col);
      }
      const dn = fp.legs.length ? fp.totalNm(f.pos.x, f.pos.z) : 0;
      set(11, 'l', ' DEST', '#fff', 1); set(11, 'r', 'DIST  EFOB', '#fff', 1);
      set(12, 'l', fp.arrEnd ? fp.dest.icao + fp.arrEnd.id : '----', '#fff'); set(12, 'r', Math.round(dn) + '   ' + estFuel(dn).toFixed(1), COL.g);
    } else if (M.page === 'PERF') {
      const sp = FS.AP.speeds || FS.Types.speeds(f.t, f.mass); const perf = P.perf;
      if (M.perfPhase === 'TO') {
        set(0, 'c', 'TAKE OFF', COL.g);
        set(1, 'l', 'V1', '#fff', 1); set(2, 'l', String(perf.v1 || sp.v1), COL.c); set(1, 'r', 'FLP RETR', '#fff', 1); set(2, 'r', 'F=' + Math.round(sp.F), COL.g);
        set(3, 'l', 'VR', '#fff', 1); set(4, 'l', String(perf.vr || sp.vr), COL.c); set(3, 'r', 'SLT RETR', '#fff', 1); set(4, 'r', 'S=' + Math.round(sp.S), COL.g);
        set(5, 'l', 'V2', '#fff', 1); set(6, 'l', String(perf.v2 || sp.v2), COL.c); set(5, 'r', 'CLEAN', '#fff', 1); set(6, 'r', 'O=' + Math.round(sp.greenDot), COL.g);
        set(7, 'l', 'TRANS ALT', '#fff', 1); set(8, 'l', '6000', COL.c); set(7, 'r', 'FLAPS/THS', '#fff', 1); set(8, 'r', (f.flapLever || 1) + '/UP0.5', COL.c);
        set(9, 'l', 'THR RED/ACC', '#fff', 1); set(10, 'l', Math.round(A().thrRedAlt) + '/' + Math.round(A().accAlt), COL.c); set(9, 'r', 'FLEX TO TEMP', '#fff', 1); set(10, 'r', A().flexTemp ? A().flexTemp + '°' : '[ ]°', COL.c);
        set(12, 'r', 'NEXT PHASE>', '#fff');
      } else {
        set(0, 'c', 'APPR', COL.g);
        set(1, 'l', 'QNH', '#fff', 1); set(2, 'l', String(Math.round(FS.Atmo.wx.qnh)), COL.c); set(1, 'r', 'FINAL', '#fff', 1); set(2, 'r', fp.arrEnd ? 'ILS' + fp.arrEnd.id : '----', COL.g);
        set(3, 'l', 'TEMP', '#fff', 1); set(4, 'l', Math.round(FS.Atmo.wx.tempC) + '°', COL.c); set(3, 'r', 'BARO/RADIO', '#fff', 1); set(4, 'r', '----/' + (Y().dh || 'NO'), COL.c);
        set(5, 'l', 'MAG WIND', '#fff', 1); set(6, 'l', U.pad(Math.round(FS.Atmo.wx.windDir), 3) + '°/' + Math.round(FS.Atmo.wx.windKt), COL.c);
        set(7, 'l', 'TRANS FL', '#fff', 1); set(8, 'l', 'FL070', COL.c); set(7, 'r', 'LDG CONF', '#fff', 1); set(8, 'r', 'FULL*', COL.c);
        set(9, 'l', 'VAPP', '#fff', 1); set(10, 'l', String(sp.vapp), COL.c); set(9, 'r', 'VLS', '#fff', 1); set(10, 'r', String(Math.round(sp.vls[5])), COL.g);
        set(12, 'l', '<PREV PHASE', '#fff');
      }
    } else if (M.page === 'RAD NAV') {
      set(0, 'c', 'RADIO NAV', '#fff');
      const n1 = ap.navTuned.nav1, n2 = ap.navTuned.nav2, ie = ap.ilsEnd();
      set(1, 'l', 'VOR1/FREQ', '#fff', 1); set(2, 'l', n1 ? n1.id + '/' + n1.freq.toFixed(2) : '[ ]/[  .  ]', COL.c);
      set(1, 'r', 'FREQ/VOR2', '#fff', 1); set(2, 'r', n2 ? n2.freq.toFixed(2) + '/' + n2.id : '[  .  ]/[ ]', COL.c);
      set(5, 'l', 'LS /FREQ', '#fff', 1); set(6, 'l', ie && ie.ils ? ie.ils.ident + '/' + ie.ils.freq.toFixed(2) : '[  ]/[  .  ]', COL.m);
      set(7, 'l', 'CRS', '#fff', 1); set(8, 'l', ie ? U.pad(Math.round(ie.hdg), 3) : '---', COL.c);
      set(9, 'l', 'ADF1/FREQ', '#fff', 1); set(10, 'l', ap.navTuned.adf ? ap.navTuned.adf.id + '/' + ap.navTuned.adf.freq : '[ ]/[   .]', COL.c);
    } else if (M.page === 'PROG') {
      set(0, 'c', (FS.AP.phase || '').toUpperCase() + '  ' + fp.flightNo, COL.g);
      set(1, 'l', 'CRZ', '#fff', 1); set(2, 'l', 'FL' + fp.crzFL, COL.c); set(1, 'r', 'REC MAX', '#fff', 1); set(2, 'r', 'FL' + Math.round(f.t.ceilingFL - (f.mass - f.t.oew - 10000) / f.t.mtow * 60), COL.m);
      const dn = fp.legs.length ? fp.totalNm(f.pos.x, f.pos.z) : 0;
      set(5, 'l', 'DIST TO DEST', '#fff', 1); set(6, 'l', Math.round(dn) + ' NM', COL.g);
      set(7, 'l', 'ETA', '#fff', 1); set(8, 'l', D.fmtTime(S().utc + dn / Math.max(150, f.o.gsKt) * 3600), COL.g);
      set(9, 'l', 'EFOB AT DEST', '#fff', 1); set(10, 'l', estFuel(dn).toFixed(1) + ' T', COL.g);
      set(11, 'l', 'GPS PRIMARY', COL.g);
    } else if (M.page === 'DIR') {
      set(0, 'c', 'DIR TO', '#fff'); set(1, 'l', 'WAYPOINT', '#fff', 1); set(2, 'l', '[     ]', COL.c);
      for (let k = 0; k < 4; k++) { const i = fp.active + k; if (i >= fp.legs.length) break; set(4 + k * 2, 'l', '←' + fp.legs[i].id, COL.c); }
    } else if (M.page === 'FUEL PRED') {
      const dn = fp.legs.length ? fp.totalNm(f.pos.x, f.pos.z) : 0;
      set(0, 'c', 'FUEL PRED', '#fff'); set(1, 'l', 'AT', '#fff', 1); set(2, 'l', fp.dest ? fp.dest.icao : '----', COL.g); set(1, 'r', 'EFOB', '#fff', 1); set(2, 'r', estFuel(dn).toFixed(1), COL.g);
      set(5, 'l', 'GW/CG', '#fff', 1); set(6, 'l', (f.mass / 1000).toFixed(1) + '/28.0', COL.g); set(5, 'r', 'FOB', '#fff', 1); set(6, 'r', (f.fuel / 1000).toFixed(1), COL.g);
      set(7, 'l', 'FF TOTAL', '#fff', 1); set(8, 'l', Math.round(f.engines[0].ff + f.engines[1].ff) + ' KG/H', COL.g);
    }
    return L;
  }
  function estFuel(dnm) { const f = S().fdm; const ff = (f.engines[0].ff + f.engines[1].ff) || (f.t.id === 'a320' ? 2400 : 7000); const gs = Math.max(250, f.o.gsKt); return Math.max(0, (f.fuel - ff * dnm / gs) / 1000); }
  P.perf = { v1: 0, vr: 0, v2: 0 };
  function lsk(side, idx) {
    const fp = FS.Nav.fp, f = S().fdm, sp = M.sp.trim().toUpperCase(), ap = A();
    const ok = () => { M.sp = ''; M.msg = ''; };
    const err = (m) => { M.msg = m || 'NOT ALLOWED'; };
    if (M.page === 'INIT') {
      if (side === 'R' && idx === 0 && sp.includes('/')) { const [a, b] = sp.split('/'); const o = FS.Airports.byIcao[a], d = FS.Airports.byIcao[b]; if (o && d) { fp.build(o, d, []); FS.Events.emit('fpchanged'); ok(); } else err('NOT IN DATABASE'); }
      else if (side === 'L' && idx === 4 && sp) { const n = parseInt(sp.replace('FL', '')); if (n > 50 && n <= 430) { fp.crzFL = n; ok(); } else err('ENTRY OUT OF RANGE'); }
      else if (side === 'L' && idx === 2 && sp) { fp.flightNo = sp.slice(0, 7); ok(); }
      else if (side === 'L' && idx === 3 && sp) { fp.costIndex = parseInt(sp) || 0; ok(); }
    } else if (M.page === 'F-PLN') {
      const start = Math.max(0, fp.active - 1) + M.scroll; const i = start + idx;
      if (side === 'L' && i < fp.legs.length && idx < 5) {
        if (sp === 'CLR') { fp.remove(i); FS.Events.emit('fpchanged'); ok(); }
        else if (sp) { const n = FS.Nav.find(sp); if (n) { fp.insert(i, n); FS.Events.emit('fpchanged'); ok(); } else err('NOT IN DATABASE'); }
      } else if (side === 'R' && i < fp.legs.length && idx < 5 && sp) { const v = parseInt(sp.replace('FL', '')); if (!isNaN(v)) { fp.legs[i].altCst = sp.startsWith('FL') ? v * 100 : v; ok(); } }
    } else if (M.page === 'PERF') {
      if (M.perfPhase === 'TO') {
        if (side === 'L' && idx <= 2 && sp) { const v = parseInt(sp); if (v > 90 && v < 200) { P.perf[['v1', 'vr', 'v2'][idx]] = v; if (idx === 2) ap.v2 = v; ok(); } else err('ENTRY OUT OF RANGE'); }
        else if (side === 'R' && idx === 4 && sp) { const v = parseInt(sp); if (v >= 0 && v <= 75) { ap.flexTemp = v; ok(); } else err(); }
        else if (side === 'R' && idx === 5) M.perfPhase = 'APPR';
      } else {
        if (side === 'L' && idx === 5) M.perfPhase = 'TO';
        else if (side === 'R' && idx === 1 && sp) { const v = parseInt(sp.replace('/', '')); if (v >= 0 && v < 1000) { Y().dh = v; ok(); } }
        else if (side === 'L' && idx === 0 && sp) { const v = parseInt(sp); if (v > 900 && v < 1100) { D.efis.qnh = v; ok(); } }
      }
    } else if (M.page === 'RAD NAV') {
      if (side === 'L' && idx === 0 && sp) { const n = FS.Nav.find(sp) || FS.Nav.byFreq(parseFloat(sp)); if (n && n.type === 'VOR') { ap.navTuned.nav1 = n; ok(); } else err('NOT IN DATABASE'); }
      if (side === 'R' && idx === 0 && sp) { const n = FS.Nav.find(sp) || FS.Nav.byFreq(parseFloat(sp)); if (n && n.type === 'VOR') { ap.navTuned.nav2 = n; ok(); } else err('NOT IN DATABASE'); }
      if (side === 'L' && idx === 2 && sp) { const n = FS.Nav.byFreq(parseFloat(sp)); if (n && n.type === 'ILS') { ap.navTuned.ils = n.end; ok(); } else err('NOT IN DATABASE'); }
      if (side === 'L' && idx === 4 && sp) { const n = FS.Nav.find(sp) || FS.Nav.ndbByFreq(parseFloat(sp)); if (n && n.type === 'NDB') { ap.navTuned.adf = n; ok(); } else err('NOT IN DATABASE'); }
    } else if (M.page === 'DIR') {
      if (side === 'L' && idx === 0 && sp) { const n = FS.Nav.find(sp); if (n) { let i = fp.legs.findIndex((l, k) => k >= fp.active && l.id === n.id); if (i < 0) { fp.insert(fp.active, n); i = fp.active; } fp.directTo(i, f.pos.x, f.pos.z); fp._dtoIdx = i; if (ap.lat !== 'NAV' && !f.o.onGround) { ap.lat = 'NAV'; ap.fcu.hdgDashed = true; } M.page = 'F-PLN'; M.scroll = 0; ok(); } else err('NOT IN DATABASE'); }
      else if (side === 'L' && idx >= 1) { const i = fp.active + idx - 1; if (i < fp.legs.length) { fp.directTo(i, f.pos.x, f.pos.z); fp._dtoIdx = i; if (!f.o.onGround) { ap.lat = 'NAV'; ap.fcu.hdgDashed = true; } M.page = 'F-PLN'; M.scroll = 0; } }
    }
  }
  P.mcduKey = function (k) {
    if (k === 'CLR') { if (M.msg) M.msg = ''; else if (M.sp) M.sp = M.sp.slice(0, -1); else M.sp = 'CLR'; return; }
    if (k === 'OVFY') return;
    if (/^[A-Z0-9/.\-+]$/.test(k) && M.sp.length < 22) { if (M.sp === 'CLR') M.sp = ''; M.sp += k; }
  };
  P.drawMCDU = function () {
    const p = P.mcdu, g = p.g; p.regions = []; const pw = S().powered;
    g.fillStyle = '#3a454f'; g.fillRect(0, 0, p.w, p.h);
    g.fillStyle = '#000'; g.fillRect(44, 18, 424, 372);
    if (pw) {
      const L = mcduLines();
      for (let r = 0; r < 13; r++) {
        const y = 36 + r * 26; const row = L[r]; const small = row.small || (r % 2 === 1 && r < 12 && M.page !== 'F-PLN' ? true : row.small);
        const sz = small ? 16 : 21;
        if (row.c) txt(g, row.c, 256, y, row.cc, 21, 'center');
        if (row.l) txt(g, row.l, 52, y, row.lc, sz, 'left');
        if (row.r) txt(g, row.r, 460, y, row.rc, sz, 'right');
      }
      txt(g, M.msg || M.sp, 52, 372, M.msg ? COL.a : '#fff', 21, 'left');
      if (M.focus) { g.strokeStyle = COL.c; g.lineWidth = 2; g.strokeRect(46, 20, 420, 368); }
    }
    // LSKs (rows 2,4,..,12)
    for (let i = 0; i < 6; i++) {
      const y = 36 + (2 + i * 2) * 26 - 10;
      for (const [side, x] of [['L', 6], ['R', 474]]) { g.fillStyle = '#1b2026'; g.fillRect(x, y - 2, 32, 22); g.strokeStyle = '#7a848e'; g.strokeRect(x, y - 2, 32, 22); g.fillStyle = '#bbb'; g.fillRect(x + (side === 'L' ? 22 : 2), y + 8, 8, 2); region(p, x, y - 4, 32, 26, { click: () => lsk(side, i) }); }
    }
    // page keys
    const keys = ['DIR', 'PROG', 'PERF', 'INIT', 'DATA', 'F-PLN', 'RAD NAV', 'FUEL PRED', 'SEC F-PLN', 'ATC COMM', 'MCDU MENU', 'AIRPORT'];
    keys.forEach((k, i) => { const x = 20 + (i % 6) * 80, y = 410 + Math.floor(i / 6) * 46; g.fillStyle = '#1b2026'; g.fillRect(x, y, 72, 38); g.strokeStyle = '#7a848e'; g.strokeRect(x, y, 72, 38); txt(g, k, x + 36, y + 19, '#e8edf2', 12, 'center', true); region(p, x, y, 72, 38, { click: () => { if (['DIR', 'PROG', 'PERF', 'INIT', 'F-PLN', 'RAD NAV', 'FUEL PRED'].includes(k)) { M.page = k; M.scroll = 0; } if (k === 'AIRPORT') { M.page = 'F-PLN'; M.scroll = Math.max(0, FS.Nav.fp.legs.length - 5 - Math.max(0, FS.Nav.fp.active - 1)); } } }); });
    const k2 = [['↑', () => M.scroll = Math.max(-Math.max(0, FS.Nav.fp.active - 1), M.scroll - 1)], ['↓', () => M.scroll++], ['CLR', () => P.mcduKey('CLR')], ['/', () => P.mcduKey('/')], ['KBD', () => { M.focus = !M.focus; }]];
    k2.forEach(([k, fn], i) => { const x = 20 + i * 96, y = 510; g.fillStyle = k === 'KBD' && M.focus ? '#24506a' : '#1b2026'; g.fillRect(x, y, 86, 40); g.strokeStyle = '#7a848e'; g.strokeRect(x, y, 86, 40); txt(g, k === 'KBD' ? 'TYPE ⌨' : k, x + 43, y + 20, '#e8edf2', 15, 'center', true); region(p, x, y, 86, 40, { click: fn }); });
    txt(g, 'Click TYPE, then use your keyboard to enter text into the scratchpad', 256, 580, '#c9d3dc', 12);
    region(p, 44, 18, 424, 372, { click: () => { M.focus = true; } });
  };
  // ================= OVERHEAD =================
  P.drawOVH = function () {
    const p = P.ovh, g = p.g; p.regions = []; const s = Y(), f = S().fdm;
    g.fillStyle = '#4a5763'; g.fillRect(0, 0, p.w, p.h);
    const section = (x, y, w, h, t) => { g.strokeStyle = '#e8edf2'; g.lineWidth = 1.5; g.strokeRect(x, y, w, h); g.fillStyle = '#4a5763'; g.fillRect(x + w / 2 - t.length * 5, y - 9, t.length * 10, 18); label(g, t, x + w / 2, y, 14); };
    // ADIRS
    section(20, 30, 300, 120, 'ADIRS');
    ['IR 1', 'IR 2', 'IR 3'].forEach((n, i) => { pb(p, 40 + i * 95, 55, 80, 50, s.irs[i] && s.irsAlign < 1 ? 'ALIGN' : '', n + (s.irs[i] ? ' NAV' : ' OFF'), s.irs[i] && s.irsAlign < 1, true, COL.a, s.irs[i] ? '#fff' : COL.a, () => { s.irs[i] = !s.irs[i]; }); });
    label(g, s.irsAlign < 1 && s.irs.some(Boolean) ? 'ALIGNING ' + Math.round(s.irsAlign * 100) + '%' : (s.irsAlign >= 1 ? 'IRS ALIGNED' : 'IRS OFF'), 170, 128, 13);
    // ELEC
    section(340, 30, 660, 180, 'ELEC');
    pb(p, 360, 60, 80, 50, '', 'BAT 1' + (s.bat1 ? '' : ' OFF'), false, true, null, s.bat1 ? '#fff' : '#ddd', () => s.bat1 = !s.bat1);
    pb(p, 450, 60, 80, 50, '', 'BAT 2' + (s.bat2 ? '' : ' OFF'), false, true, null, s.bat2 ? '#fff' : '#ddd', () => s.bat2 = !s.bat2);
    pb(p, 560, 60, 90, 50, s.extAvail && !s.extPwr ? 'AVAIL' : '', 'EXT PWR' + (s.extPwr ? ' ON' : ''), s.extAvail && !s.extPwr, s.extPwr, COL.g, COL.c, () => { if (s.extAvail) s.extPwr = !s.extPwr; });
    pb(p, 670, 60, 90, 50, s.apuGen ? '' : 'OFF', 'APU GEN', !s.apuGen, true, '#fff', '#fff', () => s.apuGen = !s.apuGen);
    pb(p, 780, 60, 90, 50, '', 'GEN 1' + (s.gen1 ? '' : ' OFF'), false, true, null, '#fff', () => s.gen1 = !s.gen1);
    pb(p, 880, 60, 90, 50, '', 'GEN 2' + (s.gen2 ? '' : ' OFF'), false, true, null, '#fff', () => s.gen2 = !s.gen2);
    label(g, 'AC ' + (s.acPowered() ? 'POWERED' : 'UNPOWERED') + '   DC ' + (s.dcPowered() ? 'POWERED' : 'UNPOWERED'), 670, 150, 14);
    // APU
    section(20, 180, 300, 140, 'APU');
    pb(p, 40, 210, 120, 70, s.apuMaster && !s.apuAvail ? '' : '', 'MASTER SW' + (s.apuMaster ? ' ON' : ''), false, s.apuMaster, null, COL.c, () => { s.apuMaster = !s.apuMaster; });
    pb(p, 180, 210, 120, 70, s.apuAvail ? 'AVAIL' : '', 'START' + (s.apuStart ? ' ON' : ''), s.apuAvail, s.apuStart, COL.g, COL.c, () => { if (s.apuMaster && s.apuFlap > 0.5) s.apuStart = true; else if (s.apuMaster) s.apuStart = true; });
    label(g, 'APU N ' + Math.round(s.apuN) + '%', 170, 300, 13);
    // AIR / BLEED
    section(340, 240, 300, 120, 'AIR');
    pb(p, 360, 270, 120, 60, s.apuBleed ? '' : '', 'APU BLEED' + (s.apuBleed ? ' ON' : ''), false, s.apuBleed, null, COL.c, () => s.apuBleed = !s.apuBleed);
    pb(p, 500, 270, 60, 60, '', 'PACK 1', false, s.packs[0], null, '#fff', () => s.packs[0] = !s.packs[0]);
    pb(p, 570, 270, 60, 60, '', 'PACK 2', false, s.packs[1], null, '#fff', () => s.packs[1] = !s.packs[1]);
    // HYD
    section(660, 240, 340, 120, 'HYD');
    pb(p, 680, 270, 90, 60, s.hyd.g < 1500 && s.hydPumps.eng1 && f.engines[0].state === 'running' ? 'FAULT' : '', 'ENG 1 PUMP', s.hyd.g < 1500 && f.engines[0].state === 'running', true, COL.a, s.hydPumps.eng1 ? '#fff' : COL.a, () => s.hydPumps.eng1 = !s.hydPumps.eng1);
    pb(p, 780, 270, 90, 60, '', 'ELEC PUMP', false, true, null, s.hydPumps.elec ? '#fff' : COL.a, () => s.hydPumps.elec = !s.hydPumps.elec);
    pb(p, 880, 270, 90, 60, '', 'ENG 2 PUMP', false, true, null, s.hydPumps.eng2 ? '#fff' : COL.a, () => s.hydPumps.eng2 = !s.hydPumps.eng2);
    // FUEL
    section(20, 380, 620, 140, 'FUEL');
    [['L1', 'L TK PUMP 1'], ['L2', 'L TK PUMP 2'], ['C1', 'CTR TK 1'], ['C2', 'CTR TK 2'], ['R1', 'R TK PUMP 1'], ['R2', 'R TK PUMP 2']].forEach(([k, n], i) => pb(p, 40 + i * 98, 410, 88, 60, s.pumps[k] ? '' : 'OFF', n, !s.pumps[k], true, '#fff', '#fff', () => s.pumps[k] = !s.pumps[k]));
    pb(p, 280, 478, 100, 34, '', 'X FEED' + (s.xfeed ? ' OPEN' : ''), false, true, null, s.xfeed ? COL.g : '#fff', () => s.xfeed = !s.xfeed);
    // ENG FIRE
    section(660, 380, 340, 140, 'ENG FIRE');
    for (let i = 0; i < 2; i++) { const e = f.engines[i]; pb(p, 690 + i * 160, 405, 130, 60, e.fire ? 'FIRE' : '', 'ENG ' + (i + 1) + (e.firePB ? ' (PUSHED)' : ''), e.fire, true, COL.r, e.firePB ? COL.a : '#fff', () => { e.firePB = !e.firePB; }); pb(p, 700 + i * 160, 472, 110, 36, e.firePB && !e.agentUsed ? 'SQUIB' : '', e.agentUsed ? 'DISCH' : 'AGENT 1', e.firePB && !e.agentUsed, true, '#fff', e.agentUsed ? COL.a : '#fff', () => { if (e.firePB) e.agentUsed = true; }); }
    // EXT LT
    section(20, 560, 980, 190, 'EXT LT');
    const L = s.lights;
    sw(p, 70, 640, 'STROBE', ['ON', 'AUTO', 'OFF'], ['ON', 'AUTO', 'OFF'].indexOf(L.strobe), () => { L.strobe = { ON: 'AUTO', AUTO: 'OFF', OFF: 'ON' }[L.strobe]; });
    sw(p, 190, 640, 'BEACON', ['ON', 'OFF'], L.beacon ? 0 : 1, () => L.beacon = !L.beacon);
    sw(p, 310, 640, 'WING', ['ON', 'OFF'], L.wing ? 0 : 1, () => L.wing = !L.wing);
    sw(p, 430, 640, 'NAV & LOGO', ['ON', 'OFF'], L.nav ? 0 : 1, () => { L.nav = !L.nav; L.logo = L.nav; });
    sw(p, 570, 640, 'RWY TURN OFF', ['ON', 'OFF'], L.rwyTurnoff ? 0 : 1, () => L.rwyTurnoff = !L.rwyTurnoff);
    sw(p, 710, 640, 'LAND', ['ON', 'OFF', 'RETRACT'], L.landing ? 0 : 1, () => L.landing = !L.landing);
    sw(p, 850, 640, 'NOSE', ['T.O', 'TAXI', 'OFF'], ['TO', 'TAXI', 'OFF'].indexOf(L.taxi), () => { L.taxi = { OFF: 'TAXI', TAXI: 'TO', TO: 'OFF' }[L.taxi]; });
    // SIGNS / ANTI ICE
    section(20, 790, 480, 180, 'SIGNS');
    sw(p, 90, 870, 'SEAT BELTS', ['ON', 'OFF'], s.signs.belts ? 0 : 1, () => s.signs.belts = !s.signs.belts);
    sw(p, 260, 870, 'NO SMOKING', ['ON', 'AUTO', 'OFF'], s.signs.smoke ? 1 : 2, () => s.signs.smoke = !s.signs.smoke);
    sw(p, 420, 870, 'EMER EXIT LT', ['ON', 'ARM', 'OFF'], 1, () => { });
    section(520, 790, 480, 180, 'ANTI ICE');
    pb(p, 540, 830, 120, 60, '', 'WING' + (s.wingAI ? ' ON' : ''), false, s.wingAI, null, COL.c, () => s.wingAI = !s.wingAI);
    pb(p, 680, 830, 120, 60, '', 'ENG 1' + (s.engAI[0] ? ' ON' : ''), false, s.engAI[0], null, COL.c, () => s.engAI[0] = !s.engAI[0]);
    pb(p, 820, 830, 120, 60, '', 'ENG 2' + (s.engAI[1] ? ' ON' : ''), false, s.engAI[1], null, COL.c, () => s.engAI[1] = !s.engAI[1]);
    pb(p, 680, 905, 120, 50, '', 'PROBE HEAT' + (s.probeHeat ? ' ON' : ''), false, s.probeHeat, null, COL.c, () => s.probeHeat = !s.probeHeat);
  };
  // ================= PEDESTAL =================
  P.drawPED = function () {
    const p = P.ped, g = p.g; p.regions = []; const s = Y(), f = S().fdm;
    g.fillStyle = '#3a454f'; g.fillRect(0, 0, p.w, p.h);
    // ENG panel
    g.strokeStyle = '#e8edf2'; g.strokeRect(20, 20, 470, 250); label(g, 'ENG', 255, 20, 15);
    for (let i = 0; i < 2; i++) { const e = f.engines[i]; const x = 90 + i * 150; label(g, 'MASTER ' + (i + 1), x, 50, 14); g.fillStyle = '#20262c'; g.fillRect(x - 25, 65, 50, 110); g.fillStyle = '#d0d4d8'; g.fillRect(x - 18, e.master ? 75 : 135, 36, 30); txt(g, 'ON', x + 42, 85, '#fff', 13); txt(g, 'OFF', x + 44, 160, '#fff', 13); if (e.fire || e.startFault) { g.fillStyle = e.fire ? COL.r : COL.a; g.fillRect(x - 25, 185, 50, 26); txt(g, e.fire ? 'FIRE' : 'FAULT', x, 198, '#000', 13, 'center', true); } region(p, x - 30, 60, 60, 120, { click: () => { e.master = !e.master; if (e.master) e.startFault = ''; } }); }
    { const x = 400; label(g, 'MODE', x, 50, 14); knob(p, x, 130, 40, '', { click: (b) => { const m = ['CRANK', 'NORM', 'IGN']; const i = m.indexOf(s.modeSel); s.modeSel = m[U.clamp(i + (b === 2 ? -1 : 1), 0, 2)]; } }); const ang = { CRANK: -2.2, NORM: -1.57, IGN: -0.9 }[s.modeSel]; g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 130); g.lineTo(x + Math.cos(ang) * 36, 130 + Math.sin(ang) * 36); g.stroke(); txt(g, 'CRANK', x - 50, 80, '#fff', 12); txt(g, 'NORM', x, 72, '#fff', 12); txt(g, 'IGN/START', x + 55, 80, '#fff', 12); }
    // ECP (SD pages)
    g.strokeRect(510, 20, 494, 160); label(g, 'ECAM CONTROL', 757, 20, 14);
    const pages = FS.Displays.sdPages; pages.forEach((n, i) => { pb(p, 525 + (i % 5) * 95, 40 + Math.floor(i / 5) * 60, 85, 48, '', n, false, true, null, FS.Displays.sdManual === n ? COL.g : '#fff', () => { FS.Displays.sdManual = FS.Displays.sdManual === n ? null : n; }); });
    pb(p, 905, 100, 85, 48, '', 'CLR', false, true, null, '#fff', () => { FS.Displays.sdManual = null; s.clearMaster(); });
    // RMP / TCAS
    g.strokeRect(510, 200, 494, 180); label(g, 'RMP / XPDR', 757, 200, 14);
    const R = P.rmp; lcd(g, 530, 225, 200, 50); lcd(g, 780, 225, 200, 50);
    txt(g, R.active.toFixed(3), 630, 250, '#ffb54a', 28, 'center', true); txt(g, R.stby.toFixed(3), 880, 250, '#ffb54a', 28, 'center', true);
    pb(p, 740, 232, 34, 36, '', '⇄', false, true, null, '#fff', () => { const t = R.active; R.active = R.stby; R.stby = t; FS.Events.emit('comTuned', R.active); });
    knob(p, 880, 320, 32, 'STBY FREQ', { wheel: (d) => { R.stby = +(U.clamp(R.stby + d * 0.025, 118, 136.975)).toFixed(3); }, click: (b) => { R.stby = +(U.clamp(R.stby + (b === 2 ? -1 : 1), 118, 136.975)).toFixed(3); } });
    lcd(g, 530, 300, 160, 46); txt(g, U.pad(R.squawk, 4), 610, 323, '#ffb54a', 28, 'center', true); label(g, 'XPDR (scroll)', 610, 360, 12);
    region(p, 530, 300, 160, 46, { wheel: (d) => { let s2 = R.squawk.split('').map(Number); s2[3] = (s2[3] + d + 8) % 8; if (s2[3] === 0 && d > 0) s2[2] = (s2[2] + 1) % 8; R.squawk = s2.join(''); }, click: () => { R.mode = R.mode === 'TA/RA' ? 'STBY' : 'TA/RA'; } });
    pb(p, 700, 300, 80, 46, '', R.mode, false, true, null, R.mode === 'TA/RA' ? COL.g : COL.a, () => { R.mode = R.mode === 'TA/RA' ? 'STBY' : 'TA/RA'; });
    // PARK BRK + GRAVITY GEAR
    g.strokeRect(20, 290, 470, 180); label(g, 'PARKING BRAKE / GEAR', 255, 290, 14);
    pb(p, 50, 320, 180, 70, f.parkBrake ? 'ON' : '', 'PARK BRK ' + (f.parkBrake ? 'ON' : 'OFF'), f.parkBrake, true, COL.a, '#fff', () => { f.parkBrake = !f.parkBrake; });
    pb(p, 260, 320, 200, 70, s.gravityExt ? 'DOWN' : '', 'GRVTY GEAR EXTN', s.gravityExt, true, COL.g, '#fff', () => { s.gravityExt = !s.gravityExt; if (s.gravityExt) f.gearLever = true; });
    // flaps / speedbrake / thrust readouts
    g.strokeRect(20, 490, 984, 130); label(g, 'LEVERS', 512, 490, 14);
    const det = (l) => FS.AP.leverDetent(l);
    txt(g, 'THR 1: ' + det(f.lever[0]) + (f.rev[0] ? ' REV' : ''), 140, 530, '#fff', 18); txt(g, 'THR 2: ' + det(f.lever[1]) + (f.rev[1] ? ' REV' : ''), 140, 570, '#fff', 18);
    txt(g, 'FLAPS: ' + ['0', '1', '2', '3', 'FULL'][f.flapLever], 420, 550, '#fff', 20);
    txt(g, 'SPEED BRAKE: ' + (f.spoilersArmed ? 'ARMED' : f.sbLever > 0.02 ? Math.round(f.sbLever * 100) + '%' : 'RET'), 680, 530, '#fff', 18);
    pb(p, 600, 555, 160, 50, '', 'ARM GND SPLRS', false, f.spoilersArmed, null, COL.g, () => { f.spoilersArmed = !f.spoilersArmed; if (f.spoilersArmed) f.sbLever = 0; });
    pb(p, 800, 555, 180, 50, '', 'TERR ON ND', false, S().terrOnNd, null, COL.g, () => { S().terrOnNd = !S().terrOnNd; });
  };
  P.rmp = { active: 118.5, stby: 121.7, squawk: '2000', mode: 'STBY' };
  // ================= CENTRE PANEL (gear lever, autobrake, ISIS) =================
  P.drawCTR = function () {
    const p = P.ctr, g = p.g; p.regions = []; const f = S().fdm, s = Y();
    g.fillStyle = '#3a454f'; g.fillRect(0, 0, p.w, p.h);
    // ISIS standby (simplified attitude)
    const cx = 110, cy = 150; g.save(); g.beginPath(); g.rect(20, 60, 180, 180); g.clip();
    g.translate(cx, cy); g.rotate(-f.o.bank); g.translate(0, f.o.pitch * U.RAD * 3.5); g.fillStyle = '#2c8be0'; g.fillRect(-200, -300, 400, 300); g.fillStyle = '#8a5a2a'; g.fillRect(-200, 0, 400, 300); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(-200, 0); g.lineTo(200, 0); g.stroke(); g.restore();
    g.strokeStyle = COL.y; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 50, cy); g.lineTo(cx - 15, cy); g.moveTo(cx + 15, cy); g.lineTo(cx + 50, cy); g.stroke();
    txt(g, Math.round(f.o.ias) + '', 40, 75, '#fff', 18, 'center', true); txt(g, Math.round(f.pos.y / U.FT / 10) * 10 + '', 180, 75, '#fff', 18, 'center', true); label(g, 'ISIS', 110, 255, 12);
    // gear lever
    label(g, 'L/G', 300, 30, 15);
    g.fillStyle = '#20262c'; g.fillRect(270, 50, 60, 200); g.fillStyle = '#e8e8e8'; const gy = f.gearLever ? 200 : 70; g.beginPath(); g.arc(300, gy + 15, 24, 0, 7); g.fill(); g.fillStyle = '#c0c4c8'; g.fillRect(294, Math.min(gy, 130), 12, Math.abs(gy - 130) + 20);
    txt(g, 'UP', 350, 70, '#fff', 14); txt(g, 'DOWN', 355, 220, '#fff', 14);
    region(p, 260, 40, 80, 220, { click: () => { FS.Input && FS.Input.action('gear'); } });
    const gp = f.gearPos; for (let k = 0; k < 3; k++) { const x = 380 + k * 40; g.fillStyle = gp > 0.99 ? COL.g : (gp > 0.01 ? COL.r : '#222'); g.beginPath(); g.moveTo(x - 14, 110); g.lineTo(x + 14, 110); g.lineTo(x, 130); g.closePath(); g.fill(); }
    label(g, 'LDG GEAR', 420, 100, 12);
    // autobrake
    label(g, 'AUTO/BRK', 420, 165, 13);
    ['LO', 'MED', 'MAX'].forEach((n, i) => pb(p, 370 + 0, 180 + i * 50, 110, 42, f.autobrake === i + 1 && f.abActive ? 'DECEL' : '', n, f.autobrake === i + 1 && f.abActive, f.autobrake === i + 1, COL.g, COL.c, () => { f.autobrake = f.autobrake === i + 1 ? 0 : i + 1; }));
    // clock
    lcd(g, 20, 280, 220, 50); txt(g, D.fmtTime(S().utc).slice(0, 2) + ':' + D.fmtTime(S().utc).slice(2) + 'Z', 130, 305, '#ffb54a', 28, 'center', true);
    pb(p, 20, 340, 100, 44, '', 'BRK FAN', false, true, null, '#fff', () => { s.brakeTemp = s.brakeTemp.map(t => Math.max(40, t - 80)); });
    pb(p, 130, 340, 110, 44, '', 'CHRONO', false, true, null, '#fff', () => { s.chrono = 0; });
  };
  // hit test from canvas coords
  P.hit = function (panel, x, y, btn, wheel) {
    const rs = panel.regions; for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { if (wheel !== undefined) { if (r.wheel) { r.wheel(wheel); return true; } } else if (r.click) { r.click(btn); FS.Audio && FS.Audio.click(); return true; } } }
    return false;
  };
  return P;
})();

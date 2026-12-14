// ===== FCU, flight guidance (AP/FD) and autothrust =====
FS.AP = (function () {
  const U = FS.U;
  const A = {
    fcu: { spd: 250, mach: 0.78, spdManaged: true, machMode: false, hdg: 90, hdgManaged: false, hdgDashed: true, alt: 5000, vs: 0, vsDashed: true, fpaMode: false, trkMode: false, altInc: 1000, metric: false },
    ap1: false, ap2: false, fd: true, athr: false, athrActive: false, locArmed: false, apprArmed: false, navArmed: false, clbArmed: false,
    lat: '', vert: '', athrMode: '', latArmed: '', vertArmed: '', fmaCat: '', phase: 'preflight',
    out: { active: false, gammaCmd: 0, phiCmd: 0, rollRate: 5 },
    fdPitch: 0, fdRoll: 0, tgtSpd: 250, altCapture: false, flapsForce: null,
    thrRedAlt: 1500, accAlt: 1500, lvrClb: false, retard: false, aFloor: false, togaLk: false, v2: 150,
    navTuned: { nav1: null, nav2: null, ils: null }, landCapable: '', apDiscT: 0, athrDiscT: 0,
  };
  A.fp = () => FS.Nav.fp;
  A.apOn = () => A.ap1 || A.ap2;
  // --------- lever / thrust ratings ---------
  A.DET = { IDLE: 0, CL: 0.70, MCT: 0.85, TOGA: 1.0 };
  A.leverDetent = function (l) { if (l >= 0.97) return 'TOGA'; if (l >= 0.82) return 'FLX'; if (l >= 0.66 && l <= 0.74) return 'CL'; if (l <= 0.03) return 'IDLE'; return l < 0.66 ? 'MAN' : 'MAN'; };
  function manualN1(eng, l, flex) {
    const idle = eng.def.idleN1, clb = eng.ratingN1('CLB'), mct = flex ? eng.ratingN1('FLX') : eng.ratingN1('MCT'), toga = 100;
    if (l <= 0.70) return idle + (l / 0.70) * (clb - idle);
    if (l <= 0.85) return clb + (l - 0.70) / 0.15 * (mct - clb);
    return mct + (l - 0.85) / 0.15 * (toga - mct);
  }
  // --------- engage / disengage ---------
  A.toggleAP = function (which) {
    const f = FS.S.fdm;
    if (which === 2) A.ap2 = !A.ap2; else A.ap1 = !A.ap1;
    if (A.apOn()) {
      if (f.o.onGround && !A.ap1) { A.ap1 = A.ap2 = false; return; }
      if (f.o.onGround) { A.ap1 = A.ap2 = false; return; }
      A.fd = true; if (!A.lat) engageBasic(); if (FS.Audio) FS.Audio.click();
    } else A.disconnectAP(true);
  };
  function engageBasic() { const f = FS.S.fdm; A.fcu.hdg = Math.round(f.o.hdg); A.lat = 'HDG'; if (!A.vert) { A.vert = 'V/S'; A.fcu.vs = Math.round(f.o.vs / U.FPM / 100) * 100; A.fcu.vsDashed = false; } }
  A.disconnectAP = function (manual) {
    if (A.ap1 || A.ap2 || manual) { if (A.ap1 || A.ap2 || manual) { A.apDiscT = 3; if (FS.Audio) FS.Audio.cavalry(); } }
    A.ap1 = A.ap2 = false;
  };
  A.toggleATHR = function () {
    if (A.athr) { A.athr = false; A.togaLk = false; A.athrDiscT = 2; if (FS.Audio) FS.Audio.athrOff(); }
    else { A.athr = true; if (FS.Audio) FS.Audio.click(); }
  };
  // --------- FCU knob actions (push = managed, pull = selected) ---------
  A.knob = function (which, action, delta) {
    const fcu = A.fcu, f = FS.S.fdm;
    if (which === 'spd') {
      if (action === 'turn') { if (fcu.spdManaged) { fcu.spdManaged = false; fcu.spd = Math.round(f.o.ias); fcu.mach = +f.o.mach.toFixed(2); } if (fcu.machMode) fcu.mach = U.clamp(+(fcu.mach + delta * 0.01).toFixed(2), 0.1, 0.99); else fcu.spd = U.clamp(fcu.spd + delta, 100, 399); }
      if (action === 'pull') { fcu.spdManaged = false; fcu.spd = Math.round(A.tgtSpd || f.o.ias); }
      if (action === 'push') fcu.spdManaged = true;
      if (action === 'machToggle') { fcu.machMode = !fcu.machMode; fcu.mach = +f.o.mach.toFixed(2); fcu.spd = Math.round(f.o.ias); }
    }
    if (which === 'hdg') {
      if (action === 'turn') { fcu.hdgDashed = false; fcu.hdg = U.wrap360(Math.round(fcu.hdg + delta)); if (fcu.hdg === 0) fcu.hdg = 360; }
      if (action === 'pull') { if (fcu.hdgDashed) fcu.hdg = Math.round(f.o.hdg); fcu.hdgDashed = false; A.lat = fcu.trkMode ? 'TRACK' : 'HDG'; A.navArmed = false; A.locArmed = false; A.apprArmed = false; if (A.vert === 'G/S' || A.vert === 'G/S*') A.vert = 'V/S'; }
      if (action === 'push') { if (A.fp().legs.length > 1) { if (f.o.onGround) A.navArmed = true; else if (A.lat === 'HDG' || A.lat === 'TRACK' || !A.lat) A.lat = 'NAV'; fcu.hdgDashed = true; } }
    }
    if (which === 'alt') {
      if (action === 'turn') fcu.alt = U.clamp(Math.round((fcu.alt + delta * fcu.altInc) / 100) * 100, 100, 49000);
      if (action === 'pull') { if (!f.o.onGround) { const up = fcu.alt * U.FT > f.pos.y; A.vert = up ? 'OP CLB' : 'OP DES'; A.altCapture = false; } }
      if (action === 'push') { if (f.o.onGround) A.clbArmed = true; else { const up = fcu.alt * U.FT > f.pos.y; A.vert = up ? 'CLB' : 'DES'; A.altCapture = false; } }
      if (action === 'inc') fcu.altInc = fcu.altInc === 100 ? 1000 : 100;
    }
    if (which === 'vs') {
      if (action === 'turn') { if (fcu.vsDashed) { fcu.vsDashed = false; fcu.vs = Math.round(f.o.vs / U.FPM / 100) * 100; A.vert = fcu.fpaMode ? 'FPA' : 'V/S'; } if (fcu.fpaMode) fcu.vs = U.clamp(+(fcu.vs + delta * 0.1).toFixed(1), -9.9, 9.9); else fcu.vs = U.clamp(fcu.vs + delta * 100, -6000, 6000); if (!f.o.onGround) A.vert = fcu.fpaMode ? 'FPA' : 'V/S'; }
      if (action === 'pull') { if (!f.o.onGround) { fcu.vsDashed = false; if (A.vert !== 'V/S' && A.vert !== 'FPA') fcu.vs = fcu.fpaMode ? +(f.o.gamma * U.RAD).toFixed(1) : Math.round(f.o.vs / U.FPM / 100) * 100; A.vert = fcu.fpaMode ? 'FPA' : 'V/S'; } }
      if (action === 'push') { if (!f.o.onGround) { fcu.vsDashed = false; fcu.vs = 0; A.vert = fcu.fpaMode ? 'FPA' : 'V/S'; } }
    }
  };
  A.pressLOC = function () { if (A.locArmed && !A.apprArmed) A.locArmed = false; else { A.locArmed = true; A.apprArmed = false; } };
  A.pressAPPR = function () { if (A.apprArmed) { A.apprArmed = false; A.locArmed = false; } else { A.apprArmed = true; A.locArmed = true; autoTuneIls(); } };
  A.toggleTrkFpa = function () { A.fcu.trkMode = !A.fcu.trkMode; A.fcu.fpaMode = A.fcu.trkMode; if (A.lat === 'HDG' || A.lat === 'TRACK') A.lat = A.fcu.trkMode ? 'TRACK' : 'HDG'; if (A.vert === 'V/S' || A.vert === 'FPA') { A.vert = A.fcu.fpaMode ? 'FPA' : 'V/S'; A.fcu.vs = A.fcu.fpaMode ? 0 : 0; } };
  function autoTuneIls() { const fp = A.fp(); if (fp.arrEnd && fp.arrEnd.ils) A.navTuned.ils = fp.arrEnd; }
  A.ilsEnd = function () { return A.navTuned.ils || (A.fp().arrEnd && A.fp().arrEnd.ils ? A.fp().arrEnd : null); };

  // --------- managed speed schedule ---------
  function managedSpeed(f, sp) {
    const t = f.t, altFt = f.pos.y / U.FT, fp = A.fp();
    let v;
    const ph = A.phase;
    if (ph === 'takeoff') v = A.v2 + 10;
    else if (ph === 'approach') {
      const c = f.confIdx; v = c === 0 ? sp.greenDot : c === 1 ? sp.S : c === 2 ? sp.F : c <= 4 ? Math.max(sp.F - 15, sp.vapp) : sp.vapp;
      if (A.vert === 'G/S' || A.vert === 'LAND' || A.vert === 'FLARE') v = c >= 4 ? sp.vapp : v;
    } else if (ph === 'descent') v = altFt < 10500 ? 250 : 290;
    else v = altFt < 10000 ? 250 : (t.id === 'a320' ? 300 : 310);
    // mach limit in climb/cruise
    const machTgt = t.cruiseMach;
    const atm = FS.Atmo.state(f.pos.y); const casM = f.casFromTas(machTgt * atm.a, atm) / U.KT;
    if (ph !== 'approach' && ph !== 'takeoff' && altFt > 20000) v = Math.min(v, casM);
    return v;
  }
  // --------- main update ---------
  A.update = function (dt) {
    const S = FS.S, f = S.fdm, o = f.o, fcu = A.fcu, fp = A.fp(), t = f.t;
    const sp = FS.Types.speeds(t, f.mass); A.speeds = sp;
    const altFt = f.pos.y / U.FT, raFt = o.ra / U.FT;
    const elevGround = f.pos.y - o.agl;
    A.apDiscT = Math.max(0, A.apDiscT - dt); A.athrDiscT = Math.max(0, A.athrDiscT - dt);
    // ---- flight phase ----
    const lev = f.lever, det0 = A.leverDetent(lev[0]), det1 = A.leverDetent(lev[1]);
    const takeoffThrust = (det0 === 'TOGA' || det0 === 'FLX') && (det1 === 'TOGA' || det1 === 'FLX');
    if (o.onGround) {
      if (takeoffThrust && A.phase !== 'takeoff') { A.phase = 'takeoff'; A.v2 = sp.v2; A.vert = 'SRS'; A.lat = 'RWY'; A.athr = true; if (fp.legs.length > 1) A.navArmed = true; A.clbArmed = true; A.thrRedAlt = elevGround / U.FT + 1500; A.accAlt = A.thrRedAlt; }
      if (!takeoffThrust && A.phase === 'takeoff' && o.gsKt < 80) { A.phase = 'preflight'; A.vert = ''; A.lat = ''; }
      if (A.phase === 'landed' || (A.phase === 'approach' && o.gsKt < 60)) { A.phase = 'landed'; }
    } else {
      if (A.phase === 'takeoff' && altFt > A.accAlt) A.phase = 'climb';
      if (A.phase === 'climb' && Math.abs(altFt - fcu.alt) < 100 && altFt > 9000) A.phase = 'cruise';
      if ((A.phase === 'cruise' || A.phase === 'climb') && fcu.alt < altFt - 900 && (A.vert === 'DES' || A.vert === 'OP DES' || A.vert === 'V/S' || A.vert === 'FPA')) A.phase = 'descent';
      if (A.phase !== 'approach' && A.phase !== 'goaround' && A.phase !== 'takeoff') {
        const dest = fp.arrEnd; if (dest) { const dnm = Math.hypot(f.pos.x - dest.thrX, f.pos.z - dest.thrZ) / U.NM; if (dnm < 18 && altFt - dest.elev / U.FT < 9000) A.phase = 'approach'; }
        if (f.confIdx >= 1 && A.phase !== 'climb') A.phase = 'approach';
      }
      if (A.phase === 'goaround' && altFt > A.accAlt) A.phase = 'climb';
      // go-around
      if (takeoffThrust && (A.phase === 'approach' || A.vert === 'G/S' || A.vert === 'LAND' || A.vert === 'FLARE') && f.confIdx >= 1) {
        A.phase = 'goaround'; A.vert = 'SRS'; A.lat = 'GA TRK'; A.gaTrk = o.trk; A.v2 = Math.max(sp.vls[f.confIdx], o.ias); A.accAlt = altFt + 1500; A.apprArmed = A.locArmed = false; A.athr = true; A.clbArmed = true;
      }
    }
    // ---- target speed ----
    let tgt = fcu.spdManaged ? managedSpeed(f, sp) : (fcu.machMode ? f.casFromTas(fcu.mach * f.atm.a, f.atm) / U.KT : fcu.spd);
    const vfe = t.vfe[f.confIdx], vmax = Math.min(t.vmo, vfe, f.gearPos > 0.1 ? t.gearVLE : 999);
    A.vmax = vmax; A.vls = o.onGround ? 0 : sp.vls[Math.min(5, Math.round(f.flapPos))];
    if (!o.onGround) tgt = U.clamp(tgt, A.vls + (A.phase === 'approach' ? 0 : 5), vmax - 5);
    A.tgtSpd = tgt;
    // ---- vertical guidance ----
    const tgtAltM = fcu.alt * U.FT;
    const V = Math.max(40, f.V || f.vel.length() || 40);
    let gammaCmd = o.gamma, thetaCmd = null;
    const vsToGamma = (vs) => Math.asin(U.clamp(vs / V, -0.35, 0.35));
    const altErrFt = fcu.alt - altFt;
    // arming / transitions in flight
    if (!o.onGround) {
      if (A.vert === 'SRS' && altFt > A.accAlt) { A.vert = A.clbArmed ? (fcu.alt > altFt ? 'CLB' : 'ALT') : 'OP CLB'; if (A.vert === 'ALT') A.altCapture = true; }
      if (A.navArmed && raFt > 30 && fp.legs.length > 1) { A.lat = 'NAV'; A.navArmed = false; }
      if (A.lat === 'RWY' && raFt > 30) A.lat = fp.legs.length > 1 && A.navArmed ? 'NAV' : 'RWY TRK';
      // altitude capture for climb/descent modes
      const climbing = ['CLB', 'OP CLB', 'DES', 'OP DES', 'V/S', 'FPA', 'EXP'].includes(A.vert);
      const capWin = Math.max(150, Math.abs(o.vs / U.FPM) * 0.18);
      if (climbing && Math.abs(altErrFt) < capWin && (A.vert === 'V/S' || A.vert === 'FPA' ? Math.sign(o.vs) === Math.sign(altErrFt) : true)) { A.vert = 'ALT*'; A.altCapture = true; }
      if (A.vert === 'ALT*' && Math.abs(altErrFt) < 25) A.vert = 'ALT';
      // wrong-direction managed/open modes
      if ((A.vert === 'OP CLB' || A.vert === 'CLB') && altErrFt < -50) A.vert = 'ALT*';
      if ((A.vert === 'OP DES' || A.vert === 'DES') && altErrFt > 50) A.vert = 'ALT*';
      // ILS capture
      const ie = A.ilsEnd();
      if (ie && ie.ils && (A.locArmed || A.apprArmed)) {
        const d = FS.Nav.ils(ie, f.pos.x, f.pos.y, f.pos.z);
        A.ilsDev = d;
        if (A.locArmed && d.inRange && Math.abs(d.locDev) < 1.8 && A.lat !== 'LOC' && A.lat !== 'LOC*') { A.lat = 'LOC*'; A.locArmed = false; A.locEnd = ie; }
        const crossed = A._lastGsDev !== undefined && Math.sign(A._lastGsDev) !== Math.sign(d.gsDev); A._lastGsDev = d.gsDev;
        if (A.apprArmed && (A.lat === 'LOC' || A.lat === 'LOC*') && d.gsValid && (Math.abs(d.gsDev) < 0.8 || crossed) && A.vert !== 'G/S') { A.vert = 'G/S*'; A.apprArmed = false; A.gsEnd = ie; }
      }
      if (A.lat === 'LOC*' && A.locEnd) { const d = FS.Nav.ils(A.locEnd, f.pos.x, f.pos.y, f.pos.z); if (Math.abs(d.locDev) < 0.25) A.lat = 'LOC'; }
      if (A.vert === 'G/S*' && A.gsEnd) { const d = FS.Nav.ils(A.gsEnd, f.pos.x, f.pos.y, f.pos.z); if (Math.abs(d.gsDev) < 0.2) A.vert = 'G/S'; }
      if (A.vert === 'G/S' && A.lat === 'LOC' && raFt < 400 && A.apOn()) { A.vert = 'LAND'; A.lat = 'LAND'; }
      if (A.vert === 'LAND' && raFt < (t.id === 'a350' ? 55 : 45)) { A.vert = 'FLARE'; A.lat = 'FLARE'; }
    } else {
      if (A.vert === 'FLARE' || A.vert === 'LAND') { A.vert = 'ROLL OUT'; A.lat = 'ROLL OUT'; }
    }
    // compute gamma command
    const spdOnElev = (minG, maxG) => {
      // speed on elevator by inversion: choose flight-path angle that gives dV/dt = -k (V - Vtgt)
      const accNow = (o.iasTrend / 10) * U.KT;              // m/s^2 currently
      const surplus = accNow + U.G * Math.sin(o.gamma);       // (T - D)/m
      const want = -0.11 * (o.ias - tgt) * U.KT;
      const sg = U.clamp((surplus - want) / U.G, -0.3, 0.3);
      A._gS = A._gS === undefined ? o.gamma : U.expApproach(A._gS, Math.asin(sg), 0.8, dt);
      return U.clamp(A._gS, minG, maxG);
    };
    switch (A.vert) {
      case 'SRS': { const gmax = 18 * U.DEG - o.alpha; gammaCmd = spdOnElev(0.03, gmax); thetaCmd = null; break; }
      case 'CLB': case 'OP CLB': gammaCmd = spdOnElev(0.0, 20 * U.DEG); break;
      case 'DES': case 'OP DES': gammaCmd = spdOnElev(-8 * U.DEG, 0.0); if (A.vert === 'DES') gammaCmd = Math.max(gammaCmd, vsToGamma(-3500 * U.FPM)); break;
      case 'ALT*': { const vs = U.clamp(altErrFt * U.FT * 0.09, -Math.abs(o.vs) - 0.5, Math.abs(o.vs) + 0.5); gammaCmd = vsToGamma(vs); break; }
      case 'ALT': case 'ALT CST': gammaCmd = vsToGamma(U.clamp(altErrFt * U.FT * 0.08, -4, 4)); break;
      case 'V/S': gammaCmd = vsToGamma(fcu.vs * U.FPM); break;
      case 'FPA': gammaCmd = fcu.vs * U.DEG; break;
      case 'G/S*': case 'G/S': case 'LAND': {
        const e = A.gsEnd || A.ilsEnd(); const d = FS.Nav.ils(e, f.pos.x, f.pos.y, f.pos.z);
        gammaCmd = -e.ils.gs * U.DEG * (o.gs / V) + U.clamp(d.gsDev * 0.4 * 2.2, -2.5, 2.5) * U.DEG; break; }
      case 'FLARE': { const vsT = -Math.max(t.id === 'a350' ? 0.8 : 0.6, o.ra * 0.17); gammaCmd = vsToGamma(vsT); break; }
      case 'ROLL OUT': gammaCmd = o.onGround ? 0 : vsToGamma(-Math.max(0.55, o.ra * 0.17)); break;
      default: gammaCmd = o.gamma;
    }
    // protect against stalls/overspeeds via mode reversion
    if (!o.onGround && A.vert && o.ias < A.vls - 8 && (A.vert === 'V/S' || A.vert === 'FPA' || A.vert === 'ALT')) { gammaCmd = Math.min(gammaCmd, o.gamma - 0.01); }
    // ---- lateral guidance ----
    let phiCmd = 0; const maxBank = 25 * U.DEG;
    const trkToBank = (trkCmd) => { const err = U.wrap180(trkCmd - o.trk); return U.clamp(err * 2.2 * U.DEG, -maxBank, maxBank); };
    const hdgToBank = (hCmd) => { const err = U.wrap180(hCmd - o.hdg); return U.clamp(err * 2.2 * U.DEG, -maxBank, maxBank); };
    A.navG = null;
    switch (A.lat) {
      case 'HDG': phiCmd = hdgToBank(fcu.hdg); break;
      case 'TRACK': phiCmd = trkToBank(fcu.hdg); break;
      case 'NAV': { const g = fp.guide(f.pos.x, f.pos.z, o.gs, o.trk); A.navG = g; if (g) { const corr = U.clamp(-g.xtk * 0.025, -40, 40); phiCmd = trkToBank(g.dtk + corr); } else phiCmd = trkToBank(o.trk); break; }
      case 'RWY': case 'RWY TRK': phiCmd = trkToBank(A.rwyTrk !== undefined ? A.rwyTrk : o.trk); break;
      case 'GA TRK': phiCmd = trkToBank(A.gaTrk); break;
      case 'LOC*': case 'LOC': case 'LAND': case 'FLARE': {
        const e = A.locEnd || A.ilsEnd(); if (!e) break; const d = FS.Nav.ils(e, f.pos.x, f.pos.y, f.pos.z);
        const corr = U.clamp(-d.lat * 0.05, -30, 30); let c = trkToBank(e.hdg + corr);
        if (A.lat === 'LOC*') c = U.clamp(c, -maxBank, maxBank);
        if (A.lat === 'FLARE' || raFt < 60) c = U.clamp(c, -3 * U.DEG, 3 * U.DEG);
        phiCmd = c; break; }
      default: phiCmd = 0;
    }
    if (o.onGround) { A.rwyTrk = o.hdg; }
    // decrab & rollout (rudder/nws)
    let rudder, nws;
    if ((A.lat === 'FLARE' || A.lat === 'ROLL OUT') && A.apOn()) {
      const e = A.locEnd || A.ilsEnd();
      if (e) { const d = FS.Nav.ils(e, f.pos.x, f.pos.y, f.pos.z); const he = U.wrap180(e.hdg - o.hdg) * U.DEG; rudder = U.clamp(he * 1.8 - d.lat * 0.01, -0.3, 0.3); if (A.lat === 'ROLL OUT') nws = U.clamp(he * 1.0 - d.lat * 0.004, -0.12, 0.12); }
    }
    // FD outputs
    A.fdPitch = (gammaCmd - o.gamma); A.fdRoll = phiCmd;
    A.fdValid = !!A.vert && !o.onGround || A.vert === 'SRS';
    // AP engagement output
    const apActive = A.apOn() && !o.onGround || (A.apOn() && (A.lat === 'ROLL OUT'));
    f.ap = A.out;
    A.out.active = apActive;
    A.out.gammaCmd = gammaCmd; A.out.phiCmd = phiCmd; A.out.rollRate = 5; A.out.rudderCmd = apActive ? rudder : undefined; A.out.nwsCmd = apActive ? nws : undefined;
    A.out.gammaRate = A.vert === 'FLARE' ? 4 : 1.8;
    // AP disconnect by pilot input
    if (A.apOn() && (Math.abs(f.in.pitch) > 0.55 || Math.abs(f.in.roll) > 0.55)) A.disconnectAP(false);
    if (A.lat === 'ROLL OUT' && o.gsKt < 30 && A.apOn()) { A.disconnectAP(false); }
    // ---- autothrust ----
    A.aFloor = f.alphaFloor && f.law === 'normal';
    if (A.aFloor) { A.togaLk = true; A.athr = true; }
    // TOGA LOCK normally needs A/THR disconnection; release it automatically once the aircraft is safely fast again
    if (A.togaLk && !f.alphaFloor && !f.protAlpha && o.ias > A.vls + 15) { A._tlT = (A._tlT || 0) + dt; if (A._tlT > 6) { A.togaLk = false; A._tlT = 0; } } else A._tlT = 0;
    const levMax = Math.max(lev[0], lev[1]);
    A.lvrClb = A.athr && !o.onGround && (A.phase === 'climb' || A.phase === 'cruise' || A.phase === 'descent' || (A.phase === 'takeoff' && altFt > A.thrRedAlt) || (A.phase === 'goaround' && altFt > A.thrRedAlt)) && levMax > 0.75;
    const athrActive = A.athr && !o.onGround && levMax > 0.03 && levMax <= 0.745 && !A.togaLk;
    A.athrActive = athrActive || A.togaLk;
    let mode = '';
    const n1 = [0, 0];
    for (let i = 0; i < 2; i++) {
      const e = f.engines[i];
      let cmd = manualN1(e, lev[i], A.flexTemp > 0 && A.phase === 'takeoff');
      if (A.togaLk) { cmd = 100; mode = 'TOGA LK'; }
      else if (athrActive) {
        const limit = manualN1(e, Math.min(lev[i], 0.70));
        let want;
        const thrMode = (A.vert === 'CLB' || A.vert === 'OP CLB' || A.vert === 'SRS') ? 'THR CLB' : (A.vert === 'DES' || A.vert === 'OP DES') ? 'THR IDLE' : ((A.vert === 'FLARE' && raFt < 30) || A.vert === 'ROLL OUT') ? 'RETARD' : 'SPEED';
        if (thrMode === 'THR CLB') want = limit;
        else if (thrMode === 'THR IDLE' || thrMode === 'RETARD') want = e.def.idleN1;
        else {
          const err = tgt - o.ias;
          A._thI = U.clamp((A._thI === undefined ? 60 : A._thI) + err * 0.35 * dt, e.def.idleN1, 100);
          want = A._thI + err * 2.2 - o.iasTrend * 1.2;
        }
        cmd = U.clamp(want, e.def.idleN1, limit);
        mode = thrMode === 'SPEED' && fcu.machMode ? 'MACH' : thrMode;
      } else if (A.athr && !o.onGround && levMax > 0.745) mode = det0 === 'TOGA' ? 'MAN TOGA' : (det0 === 'FLX' ? (A.phase === 'takeoff' ? 'MAN FLX' : 'MAN MCT') : 'THR LK');
      else if (o.onGround && takeoffThrust) mode = det0 === 'TOGA' ? 'MAN TOGA' : 'MAN FLX ' + (A.flexTemp || 50);
      if (!athrActive) A._thI = e.n1;
      n1[i] = cmd;
    }
    if (A.lvrClb && !A.togaLk) mode = 'LVR CLB';
    if (A.aFloor) mode = 'A.FLOOR';
    A.athrMode = mode; f.n1Cmd = n1;
    // A/THR disconnect when levers to idle on ground after landing
    if (A.athr && o.onGround && levMax < 0.03 && A.phase !== 'takeoff') { A.athr = false; A.togaLk = false; }
    // ---- FMA armed strings ----
    A.vertArmed = (A.apprArmed ? 'G/S ' : '') + (A.clbArmed && A.vert === 'SRS' ? 'CLB' : '') + ((A.vert === 'OP CLB' || A.vert === 'OP DES' || A.vert === 'V/S' || A.vert === 'FPA') ? 'ALT' : '');
    A.latArmed = (A.locArmed && A.lat !== 'LOC' && A.lat !== 'LOC*' ? 'LOC' : '') + (A.navArmed ? ' NAV' : '');
    A.landCapable = (A.apprArmed || A.vert === 'G/S' || A.vert === 'LAND' || A.vert === 'FLARE') ? (A.ap1 && A.ap2 ? 'CAT 3 DUAL' : 'CAT 3 SINGLE') : (A.locArmed || A.lat === 'LOC' ? 'CAT 1' : '');
    if (A.vert === 'ROLL OUT' && o.gsKt < 40) { A.vert = ''; A.lat = ''; }
  };
  A.serialize = function () { return { fcu: { ...A.fcu }, ap1: A.ap1, ap2: A.ap2, fd: A.fd, athr: A.athr, lat: A.lat, vert: A.vert, phase: A.phase, navArmed: A.navArmed, locArmed: A.locArmed, apprArmed: A.apprArmed, v2: A.v2 }; };
  A.load = function (s) { Object.assign(A.fcu, s.fcu); for (const k of ['ap1', 'ap2', 'fd', 'athr', 'lat', 'vert', 'phase', 'navArmed', 'locArmed', 'apprArmed', 'v2']) A[k] = s[k]; };
  A.reset = function () { Object.assign(A, { ap1: false, ap2: false, athr: false, lat: '', vert: '', phase: 'preflight', locArmed: false, apprArmed: false, navArmed: false, clbArmed: false, togaLk: false, aFloor: false }); A.fcu.spdManaged = true; A.fcu.hdgDashed = true; A.fcu.vsDashed = true; };
  return A;
})();

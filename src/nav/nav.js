// ===== Navaids, waypoints, flight plan & FMS lateral guidance =====
FS.Nav = (function () {
  const U = FS.U, AP = FS.Airports;
  const N = { vors: [], ndbs: [], fixes: [], all: [] };
  N.setup = function () {
    // airport VOR/DMEs
    for (const ap of AP.list) {
      const d = ap.hub ? ap.L(1600, 1500) : ap.L(0, -900);
      const v = { type: 'VOR', id: ap.icao === 'EGHF' ? 'HRF' : ({ EGKB: 'KBY', EGHM: 'HMR', EGWC: 'WCL', EGNG: 'NGT', EGAV: 'AVL' })[ap.icao], name: ap.city, freq: null, x: d.x, z: d.z, elev: ap.elev + 5 };
      N.vors.push(v);
    }
    const vf = [114.70, 113.30, 112.15, 116.40, 115.25, 113.85]; N.vors.forEach((v, i) => v.freq = vf[i]);
    // enroute VORs & NDBs
    N.vors.push({ type: 'VOR', id: 'MRL', name: 'Marlow', freq: 117.35, x: -21000, z: -38000, elev: 60 }, { type: 'VOR', id: 'STB', name: 'Stanbridge', freq: 112.80, x: 44000, z: 9000, elev: 90 }, { type: 'VOR', id: 'PNR', name: 'Pinner', freq: 115.55, x: -14000, z: 12500, elev: 30 });
    N.ndbs.push({ type: 'NDB', id: 'HF', name: 'Harrowfield', freq: 340, x: -7000, z: 600, elev: 120 }, { type: 'NDB', id: 'KB', name: 'Kingsbay', freq: 375, x: -44500, z: -23000, elev: 20 }, { type: 'NDB', id: 'OAK', name: 'Oakhurst', freq: 402, x: -8000, z: -30000, elev: 80 }, { type: 'NDB', id: 'ELM', name: 'Elmstead', freq: 318, x: 16000, z: -14000, elev: 80 });
    // 5-letter fixes (fictional)
    const names = ['ABLIN', 'BEXOR', 'CANVY', 'DOLAP', 'EVRAN', 'FOLKO', 'GIRVA', 'HELMA', 'IVOXA', 'JASPO', 'KUMEL', 'LORIN', 'MAVIS', 'NEDAK', 'OXBRI', 'PELAG', 'QUINT', 'RUSKO', 'SAVIX', 'TORBA', 'ULMAR', 'VEXIN', 'WILDO', 'XERAN', 'YORKA', 'ZAMBO'];
    const r = U.rng(2024); let k = 0;
    for (let gx = -60000; gx <= 60000; gx += 30000) for (let gz = -66000; gz <= 54000; gz += 30000) {
      if (k >= names.length) break; const x = gx + (r() - 0.5) * 16000, z = gz + (r() - 0.5) * 16000; N.fixes.push({ type: 'FIX', id: names[k++], x, z });
    }
    N.all = [...N.vors, ...N.ndbs, ...N.fixes, ...AP.list.map(a => ({ type: 'APT', id: a.icao, name: a.name, x: a.x, z: a.z, elev: a.elev, ap: a }))];
  };
  N.find = function (id) { id = (id || '').toUpperCase(); return N.all.find(n => n.id === id) || null; };
  N.byFreq = function (f) {
    f = +(+f).toFixed(2);
    for (const v of N.vors) if (Math.abs(v.freq - f) < 0.001) return v;
    for (const ap of AP.list) for (const e of ap.ends) if (e.ils && Math.abs(e.ils.freq - f) < 0.001) return { type: 'ILS', id: e.ils.ident, end: e, freq: e.ils.freq };
    return null;
  };
  N.ndbByFreq = function (f) { return N.ndbs.find(n => Math.abs(n.freq - f) < 0.5) || null; };
  // bearings
  N.bearing = (fx, fz, tx, tz) => U.hdgOf(tx - fx, tz - fz);
  N.distNm = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az) / U.NM;
  // ILS deviations from aircraft position (x,y,z) for a runway end
  N.ils = function (end, x, y, z) {
    const d = U.dirOf(end.hdg); // approach direction
    // localizer: antenna at far end; lateral deviation relative to course line through threshold
    const rx = x - end.locX, rz = z - end.locZ;
    const along = -(rx * d.x + rz * d.z); // distance from localizer antenna toward approach (positive when on approach side)
    const lat = rx * (-d.z) + rz * d.x;   // + = right of course (looking along approach direction)
    const locAng = Math.atan2(lat, Math.max(1, along)) * U.RAD; // deg; + aircraft right of centreline
    // glideslope: from GS antenna
    const gx = x - end.gsX, gz = z - end.gsZ; const gd = -(gx * d.x + gz * d.z);
    const hgt = y - (end.elev + 0);
    const gsAng = Math.atan2(hgt, Math.max(1, gd)) * U.RAD;
    const dme = Math.hypot(rx, rz, y - end.elev) / U.NM;
    return { locDev: -locAng / 0.8, gsDev: -(gsAng - end.ils.gs) / 0.4, locAng, gsAng, distGs: gd, along, lat, dme, inRange: along > 0 && along < 25 * U.NM && Math.abs(locAng) < 35, gsValid: gd > 0 && gd < 18 * U.NM && Math.abs(locAng) < 10 };
  };
  // ---------------- flight plan ----------------
  function FlightPlan() { this.legs = []; this.active = 1; this.origin = null; this.dest = null; this.depEnd = null; this.arrEnd = null; this.crzFL = 350; this.costIndex = 30; this.flightNo = 'HRL123'; }
  FlightPlan.prototype.clear = function () { this.legs = []; this.active = 1; };
  FlightPlan.prototype.build = function (origin, dest, mid, depEnd, arrEnd) {
    this.origin = origin; this.dest = dest; this.legs = [];
    this.depEnd = depEnd || AP.bestEnd(origin);
    this.arrEnd = arrEnd || AP.bestEnd(dest, true);
    const de = this.depEnd, dd = U.dirOf(de.hdg);
    this.legs.push({ id: de.id, x: de.thrX, z: de.thrZ, type: 'RWY', alt: de.elev });
    // initial climb fix: 6 nm runway heading
    const far = { x: de.thrX + dd.x * (de.len + 6 * U.NM), z: de.thrZ + dd.z * (de.len + 6 * U.NM) };
    this.legs.push({ id: 'D' + U.pad(Math.round(de.hdg), 3) + 'F', x: far.x, z: far.z, type: 'FIX', alt: null, altCst: 3000 });
    for (const m of (mid || [])) this.legs.push({ id: m.id, x: m.x, z: m.z, type: m.type || 'FIX' });
    this.addApproach();
    this.active = 1;
  };
  FlightPlan.prototype.addApproach = function () {
    // strip previous approach legs
    this.legs = this.legs.filter(l => !l.appr);
    const ae = this.arrEnd; if (!ae) return; const d = U.dirOf(ae.hdg);
    const P = (nm) => ({ x: ae.thrX - d.x * nm * U.NM, z: ae.thrZ - d.z * nm * U.NM });
    const ci = P(14), ff = P(6.5);
    this.legs.push({ id: 'CI' + ae.id, ...ci, type: 'FIX', appr: true, altCst: Math.round((ae.elev / U.FT + 4000) / 100) * 100 });
    this.legs.push({ id: 'FF' + ae.id, ...ff, type: 'FIX', appr: true, altCst: Math.round((ae.elev / U.FT + 2000) / 100) * 100 });
    this.legs.push({ id: ae.id, x: ae.thrX, z: ae.thrZ, type: 'RWY', appr: true, alt: ae.elev });
  };
  FlightPlan.prototype.insert = function (idx, wp) { this.legs.splice(idx, 0, { id: wp.id, x: wp.x, z: wp.z, type: wp.type || 'FIX' }); if (idx <= this.active) this.active++; };
  FlightPlan.prototype.remove = function (idx) { if (idx <= 0 || idx >= this.legs.length) return; this.legs.splice(idx, 1); if (idx < this.active) this.active--; this.active = U.clamp(this.active, 1, this.legs.length - 1); };
  FlightPlan.prototype.directTo = function (idx, x, z) { this.active = idx; this.dtoFrom = { x, z }; };
  FlightPlan.prototype.totalNm = function (fromX, fromZ) {
    let d = 0; let px = fromX, pz = fromZ;
    for (let i = this.active; i < this.legs.length; i++) { const l = this.legs[i]; d += Math.hypot(l.x - px, l.z - pz); px = l.x; pz = l.z; }
    return d / U.NM;
  };
  FlightPlan.prototype.routeNm = function () { let d = 0; for (let i = 1; i < this.legs.length; i++) d += Math.hypot(this.legs[i].x - this.legs[i - 1].x, this.legs[i].z - this.legs[i - 1].z); return d / U.NM; };
  // lateral guidance: returns {dtk, xtk(m), dist(m), toWpt}
  FlightPlan.prototype.guide = function (x, z, gsMs, trk) {
    if (this.legs.length < 2 || this.active >= this.legs.length) return null;
    const to = this.legs[this.active];
    const from = this.dtoFrom && this.active === this._dtoIdx ? this.dtoFrom : this.legs[this.active - 1];
    let lx = to.x - from.x, lz = to.z - from.z; const L = Math.hypot(lx, lz) || 1; lx /= L; lz /= L;
    const rx = x - from.x, rz = z - from.z;
    const along = rx * lx + rz * lz, xtk = rx * (-lz) + rz * lx; // + = right of track
    const dist = Math.hypot(to.x - x, to.z - z);
    const dtk = U.hdgOf(lx, lz);
    // sequencing with turn anticipation
    let next = this.legs[this.active + 1];
    if (next) {
      const ntk = U.hdgOf(next.x - to.x, next.z - to.z); const dPsi = Math.abs(U.wrap180(ntk - dtk));
      const R = gsMs * gsMs / (9.81 * Math.tan(25 * U.DEG));
      const antic = Math.min(R * Math.tan(dPsi / 2 * U.DEG), 8000) + gsMs * 1.5;
      if (L - along < antic) { this.active++; this.dtoFrom = null; if (FS.Events) FS.Events.emit('wpt', this.legs[this.active]); return this.guide(x, z, gsMs, trk); }
    } else if (along > L) { /* past last */ }
    return { dtk, xtk, dist, to, along, legLen: L };
  };
  N.FlightPlan = FlightPlan;
  N.fp = new FlightPlan();
  return N;
})();

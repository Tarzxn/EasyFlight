// ===== AI traffic: arrivals, departures and en-route aircraft (kinematic) =====
FS.Traffic = (function () {
  const U = FS.U, V3 = THREE.Vector3;
  const T = { list: [], enabled: true, count: 5 };
  let scene, templates = {};
  function model(typeId, livery) {
    const key = typeId + livery;
    if (!templates[key]) templates[key] = FS.Model.build(FS.Types.list[typeId], livery);
    const m = templates[key].clone(true); m.userData.parts = remapParts(templates[key], m); m.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return m;
  }
  function remapParts(src, dst) {
    // rebuild parts references for the clone by walking both trees in parallel
    const map = new Map(); const a = [], b = []; src.traverse(o => a.push(o)); dst.traverse(o => b.push(o)); a.forEach((o, i) => map.set(o, b[i]));
    const P = src.userData.parts, Q = {};
    for (const k in P) { const v = P[k]; if (Array.isArray(v)) Q[k] = v.map(x => map.get(x) || x); else if (v && v.isObject3D) Q[k] = map.get(v) || v; else Q[k] = v; }
    return Q;
  }
  T.init = function (sc) { scene = sc; };
  T.clear = function () { for (const a of T.list) scene.remove(a.mesh); T.list = []; };
  function newAI(i) {
    const typeId = Math.random() < 0.65 ? 'a320' : 'a350';
    const liv = ['kestrel', 'meridia', 'solent', 'harrowline'][i % 4];
    const a = { id: i, type: FS.Types.list[typeId], mesh: model(typeId, liv), x: 0, y: 0, z: 0, hdg: 0, spd: 0, vs: 0, pitch: 0, bank: 0, path: [], k: 0, state: 'route', gear: 1, flaps: 0, callsign: ['KST', 'MRD', 'SLT', 'HRL'][i % 4] + (100 + Math.floor(Math.random() * 899)) };
    scene.add(a.mesh); return a;
  }
  function pickEnd(ap, ils) {
    const f = FS.S.fdm; const best = FS.Airports.bestEnd(ap, ils);
    // avoid the runway the user is on / approaching
    const userRw = (() => { for (const r of ap.runways) { const dx = f.pos.x - r.cx, dz = f.pos.z - r.cz; const d = U.dirOf(r.hdg); const along = dx * d.x + dz * d.z, lat = -dx * d.z + dz * d.x; if (Math.abs(lat) < 150 && Math.abs(along) < r.len / 2 + 20 * U.NM) return r; } return null; })();
    if (!userRw || best.rw !== userRw) return best;
    const alt = ap.ends.filter(e => e.rw !== userRw && (!ils || e.ils)); if (alt.length) return alt.reduce((b, e) => (Math.cos((FS.Atmo.wx.windDir - e.hdg) * U.DEG) > Math.cos((FS.Atmo.wx.windDir - b.hdg) * U.DEG) ? e : b), alt[0]);
    return null;
  }
  function spawnArrival(a, ap) {
    const e = pickEnd(ap, true); if (!e) { spawnEnroute(a); return; } const d = U.dirOf(e.hdg);
    const dist = (10 + Math.random() * 6) * U.NM; const start = { x: e.thrX - d.x * dist, z: e.thrZ - d.z * dist };
    a.x = start.x; a.z = start.z; a.y = e.elev + dist * Math.tan(3 * U.DEG) + 15; a.hdg = e.hdg; a.spd = 150 * U.KT; a.state = 'final'; a.end = e; a.gear = 1; a.flaps = 5; a.ap = ap;
  }
  function spawnDeparture(a, ap) {
    const e = pickEnd(ap, false); if (!e) { spawnEnroute(a); return; } const d = U.dirOf(e.hdg);
    a.x = e.thrX + d.x * 40; a.z = e.thrZ + d.z * 40; a.y = e.elev; a.hdg = e.hdg; a.spd = 0; a.state = 'takeoff'; a.end = e; a.gear = 1; a.flaps = 2; a.ap = ap; a.timer = 8 + Math.random() * 20;
  }
  function spawnEnroute(a) {
    const f = FS.S.fdm; const ang = Math.random() * Math.PI * 2, r = 25 * U.NM;
    a.x = f.pos.x + Math.cos(ang) * r; a.z = f.pos.z + Math.sin(ang) * r; a.y = Math.max(3000, Math.round((f.pos.y / U.FT + (Math.random() < 0.5 ? 1000 : -1000) + (Math.random() - 0.5) * 6000) / 1000) * 1000 * U.FT);
    a.hdg = U.hdgOf(f.pos.x - a.x, f.pos.z - a.z) + (Math.random() - 0.5) * 60; a.spd = 260 * U.KT * (1 + a.y / 30000); a.state = 'enroute'; a.gear = 0; a.flaps = 0; a.life = 600;
  }
  T.setup = function () {
    T.clear(); if (!T.enabled) return;
    const f = FS.S.fdm; const near = FS.Airports.nearest(f.pos.x, f.pos.z);
    const dest = FS.Nav.fp.dest || near;
    for (let i = 0; i < T.count; i++) {
      const a = newAI(i);
      if (i === 0) spawnArrival(a, near); else if (i === 1) spawnDeparture(a, near); else if (i === 2 && dest !== near) spawnArrival(a, dest); else spawnEnroute(a);
      if (i === 0) { a.x -= 0; }
      T.list.push(a);
    }
  };
  T.update = function (dt) {
    const f = FS.S.fdm;
    for (const a of T.list) {
      const t = a.type;
      switch (a.state) {
        case 'final': {
          const e = a.end; const d = U.dirOf(e.hdg); const rx = a.x - e.thrX, rz = a.z - e.thrZ; const along = -(rx * d.x + rz * d.z); const lat = rx * -d.z + rz * d.x;
          const tgtY = e.elev + Math.max(0, along + 300) * Math.tan(3 * U.DEG) + 2;
          a.hdg = U.wrap360(e.hdg - U.clamp(lat * 0.05, -20, 20));
          a.spd = U.approach(a.spd, (t.typicalVapp) * U.KT, 1.5, dt);
          const vs = U.clamp((tgtY - a.y) * 0.6 - a.spd * Math.tan(3 * U.DEG), -6, 3);
          if (along < 150) { a.state = 'flare'; }
          a.vs = vs; break;
        }
        case 'flare': { const gh = a.end.elev; a.vs = U.approach(a.vs, -0.8, 2.5, dt); a.hdg = a.end.hdg; if (a.y <= gh + 0.05) { a.y = gh; a.state = 'rollout'; a.vs = 0; } break; }
        case 'rollout': a.spd = U.approach(a.spd, 15 * U.KT, 2.2, dt); a.y = a.end.elev; if (a.spd < 16 * U.KT) { a.state = 'exit'; a.timer = 15; } break;
        case 'exit': a.timer -= dt; a.hdg = U.wrap360(a.hdg + 9 * dt); if (a.timer < 0) { spawnDeparture(a, a.ap); } break;
        case 'takeoff': a.timer -= dt; if (a.timer < 0) { a.spd = U.approach(a.spd, 175 * U.KT, 2.0, dt); a.y = a.end.elev; if (a.spd > 150 * U.KT) { a.state = 'climb'; } } break;
        case 'climb': a.spd = U.approach(a.spd, 250 * U.KT, 1.2, dt); a.vs = U.approach(a.vs, 11, 2, dt); if (a.y - a.end.elev > 300) a.gear = 0; if (a.y - a.end.elev > 1000) a.flaps = 0; if (a.y - a.end.elev > 2600) { a.hdg = U.wrap360(a.hdg + 1.5 * dt); } if (Math.hypot(a.x - f.pos.x, a.z - f.pos.z) > 45 * U.NM) spawnArrival(a, a.ap); break;
        case 'enroute': a.vs = 0; a.life -= dt; if (a.life < 0 || Math.hypot(a.x - f.pos.x, a.z - f.pos.z) > 40 * U.NM) spawnEnroute(a); break;
      }
      // kinematics
      const prevHdg = a._ph === undefined ? a.hdg : a._ph; const turn = U.wrap180(a.hdg - prevHdg) / Math.max(dt, 1e-3); a._ph = a.hdg;
      const dd = U.dirOf(a.hdg); a.x += dd.x * a.spd * dt; a.z += dd.z * a.spd * dt; a.y += a.vs * dt;
      if (a.state === 'takeoff' || a.state === 'rollout' || a.state === 'exit') a.y = a.end.elev;
      const onG = a.state === 'takeoff' || a.state === 'rollout' || a.state === 'exit';
      a.pitch = onG ? (a.state === 'takeoff' && a.spd > 140 * U.KT ? 8 * U.DEG : 0) : Math.atan2(a.vs, Math.max(30, a.spd)) + (a.state === 'flare' ? 5 * U.DEG : 2.5 * U.DEG);
      a.bank = U.expApproach(a.bank, onG ? 0 : U.clamp(turn * 0.04, -0.45, 0.45), 2, dt);
      const m = a.mesh; m.position.set(a.x, a.y + (-t.gear.main[1]) * (onG || a.state === 'flare' ? 1 : 1), a.z);
      const qy = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), -a.hdg * U.DEG), qp = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), a.pitch), qr = new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), -a.bank);
      m.quaternion.copy(qy).multiply(qp).multiply(qr);
      const dist = Math.hypot(a.x - f.pos.x, a.z - f.pos.z); m.visible = dist < 30000;
      if (m.visible) FS.Model.animate(m, { flapPos: a.flaps, gearPos: a.gear, n1: [60, 60], lights: { nav: true, beacon: true, strobe: !onG || a.state === 'takeoff', landing: a.y < a.end?.elev + 3000 || false, logo: true } }, dt, FS.S.fdm.time + a.id, FS.Sky.night);
      a.vsOut = a.vs;
    }
  };
  T.tcas = function () { return T.list.map(a => ({ x: a.x, y: a.y, z: a.z, vs: a.vs, cs: a.callsign })); };
  return T;
})();

// ===== Sim glue: events, scoring, replay, save/load, checklists, flight school =====
FS.Events = (function () { const h = {}; return { on(n, f) { (h[n] = h[n] || []).push(f); }, emit(n, d) { (h[n] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); } }; })();
FS.S = { running: false, paused: false, rate: 1, utc: 11 * 3600, lights: {}, terrOnNd: false, assists: {}, settings: {}, powered: true };
// ---------------- landing scoring ----------------
FS.Score = (function () {
  const U = FS.U;
  const S = { last: null, history: [] };
  try { S.history = JSON.parse(localStorage.getItem('fs_landings') || '[]'); } catch (e) { }
  FS.Events.on('touchdown', (td) => {
    const f = FS.S.fdm; if (!f || f.time < 5 || S.pending) return;
    const ap = FS.Airports.nearest(td.x, td.z); let best = null, bd = 1e9;
    for (const e of ap.ends) { const d = U.dirOf(e.hdg); const rx = td.x - e.thrX, rz = td.z - e.thrZ; const along = rx * d.x + rz * d.z, lat = rx * -d.z + rz * d.x; if (along > -50 && along < e.len && Math.abs(lat) < 120) { const sc = Math.abs(lat) + (U.wrap180(f.o.hdg - e.hdg) ** 2); if (sc < bd) { bd = sc; best = { e, along, lat }; } } }
    S.pending = { td, ap, rw: best, t: f.time, bounces: 0, airborne: false };
    setTimeout(finish, 4000);
  });
  function finish() {
    const p = S.pending; if (!p) return; S.pending = null; const f = FS.S.fdm;
    const fpm = Math.round(p.td.fpm); const r = { fpm, g: +Math.max(1, p.td.g).toFixed(2), ias: Math.round(p.td.ias), pitch: +(p.td.pitch * U.RAD).toFixed(1), bank: +(p.td.bank * U.RAD).toFixed(1), crab: +(p.td.beta * U.RAD).toFixed(1), bounces: p.bounces, airport: p.ap.icao };
    let pts = 100;
    const v = -fpm; pts -= v < 60 ? 5 : v < 240 ? 0 : v < 400 ? (v - 240) / 8 : v < 600 ? 20 + (v - 400) / 6 : 55 + (v - 600) / 10;
    if (p.rw) { r.runway = p.rw.e.id; r.centreline = +p.rw.lat.toFixed(1); r.fromThr = Math.round(p.rw.along); pts -= Math.min(25, Math.abs(p.rw.lat) * 1.2); if (p.rw.along < 150 || p.rw.along > 900) pts -= Math.min(25, Math.abs(p.rw.along < 150 ? 150 - p.rw.along : p.rw.along - 900) / 15); }
    else { r.runway = 'off runway'; pts -= 50; }
    pts -= Math.abs(r.bank) * 3 + Math.max(0, Math.abs(r.crab) - 2) * 3 + p.bounces * 12;
    if (f.tailStrike) { pts -= 30; r.tailStrike = true; }
    pts = Math.max(0, Math.round(pts)); r.score = pts; r.grade = pts >= 90 ? 'A' : pts >= 78 ? 'B' : pts >= 62 ? 'C' : pts >= 45 ? 'D' : 'F';
    r.verdict = v < 60 ? 'Very soft — careful of floating' : v < 240 ? 'Smooth landing' : v < 400 ? 'Firm landing' : v < 600 ? 'Hard landing' : 'Very hard landing — inspection required';
    S.last = r; S.history.unshift(Object.assign({ date: Date.now(), type: f.t.name }, r)); S.history = S.history.slice(0, 30);
    try { localStorage.setItem('fs_landings', JSON.stringify(S.history)); } catch (e) { }
    FS.UI && FS.UI.showLanding(r);
  }
  S.update = function () { const p = S.pending; if (!p) return; const f = FS.S.fdm; if (!f.o.wow[1] && !f.o.wow[2]) { if (!p.airborne && f.o.ra > 0.5) { p.airborne = true; p.bounces++; } } else p.airborne = false; };
  return S;
})();
// ---------------- replay ----------------
FS.Replay = (function () {
  const R = { buf: [], max: 1200, active: false, idx: 0, playing: false, speed: 1, acc: 0 };
  R.record = function (dt) {
    if (R.active) return; R.acc += dt; if (R.acc < 0.05) return; R.acc = 0;
    const f = FS.S.fdm; R.buf.push({ p: f.pos.toArray(), q: f.quat.toArray(), fp: f.flapPos, gp: f.gearPos, sp: f.spoilers, de: f.de, da: f.da, dr: f.dr, rs: f.rollSpoiler, n1: [f.engines[0].n1, f.engines[1].n1], l: Object.assign({}, FS.S.lights), ias: f.o.ias, alt: f.pos.y });
    if (R.buf.length > R.max) R.buf.shift();
  };
  R.toggle = function () {
    if (R.active) { R.stop(); return; }
    if (R.buf.length < 20) { FS.S.msg('Nothing to replay yet'); return; }
    R.active = true; R.idx = 0; R.playing = true; R.saved = FS.S.fdm.serialize(); R.wasPaused = FS.S.paused; FS.S.paused = true; FS.UI.showReplay(true); FS.S.msg('Instant replay — last ' + Math.round(R.buf.length / 20) + ' s');
  };
  R.stop = function () { R.active = false; FS.S.fdm.load(R.saved); FS.S.paused = R.wasPaused; FS.UI.showReplay(false); };
  R.frame = function (dt) {
    if (!R.active) return null;
    if (R.playing) { R.idx += dt * 20 * R.speed; if (R.idx >= R.buf.length - 1) { R.idx = R.buf.length - 1; R.playing = false; } }
    const i = Math.floor(R.idx), k = R.idx - i, a = R.buf[i], b = R.buf[Math.min(i + 1, R.buf.length - 1)];
    const f = FS.S.fdm; f.pos.fromArray(a.p).lerp(new THREE.Vector3().fromArray(b.p), k); f.quat.fromArray(a.q).slerp(new THREE.Quaternion().fromArray(b.q), k);
    f.flapPos = a.fp; f.gearPos = a.gp; f.spoilers = a.sp; f.de = a.de; f.da = a.da; f.dr = a.dr; f.rollSpoiler = a.rs;
    return a;
  };
  return R;
})();
// ---------------- save / load ----------------
FS.Save = (function () {
  const S = {};
  S.slots = function () { const out = []; for (let i = 1; i <= 4; i++) { try { const s = JSON.parse(localStorage.getItem('fs_save_' + i) || 'null'); out.push(s ? { slot: i, name: s.name, date: s.date, type: s.type } : { slot: i }); } catch (e) { out.push({ slot: i }); } } return out; };
  S.save = function (slot) {
    const F = FS.S, fp = FS.Nav.fp;
    const d = { name: (fp.origin ? fp.origin.icao : '?') + '→' + (fp.dest ? fp.dest.icao : '?') + ' ' + Math.round(F.fdm.pos.y / FS.U.FT) + ' ft', date: Date.now(), type: F.fdm.t.id,
      fdm: F.fdm.serialize(), sys: FS.Sys.serialize(), ap: FS.AP.serialize(), wx: Object.assign({}, FS.Atmo.wx), hour: FS.Sky.hour,
      fp: { origin: fp.origin && fp.origin.icao, dest: fp.dest && fp.dest.icao, legs: fp.legs, active: fp.active, crzFL: fp.crzFL, dep: fp.depEnd && fp.depEnd.id, arr: fp.arrEnd && fp.arrEnd.id }, atc: FS.ATC.phase };
    localStorage.setItem('fs_save_' + slot, JSON.stringify(d)); F.msg('Flight saved to slot ' + slot);
  };
  S.load = function (slot) {
    let d; try { d = JSON.parse(localStorage.getItem('fs_save_' + slot)); } catch (e) { } if (!d) return false;
    FS.Main.startFlight({ type: d.type, restore: d }); return true;
  };
  return S;
})();
// ---------------- checklists ----------------
FS.Checklist = (function () {
  const U = FS.U;
  const f = () => FS.S.fdm, s = () => FS.Sys, ap = () => FS.AP;
  const C = { idx: 0, manual: {} };
  C.lists = [
    { name: 'COCKPIT PREPARATION', items: [['BAT 1 + 2', 'ON', () => s().bat1 && s().bat2], ['EXT PWR / APU', 'ON', () => s().acPowered()], ['ADIRS (IR 1-3)', 'NAV', () => s().irs.every(Boolean)], ['FUEL PUMPS', 'ON', () => Object.values(s().pumps).every(Boolean)], ['NAV & LOGO LT', 'ON', () => s().lights.nav], ['MCDU FLIGHT PLAN', 'ENTERED', () => FS.Nav.fp.legs.length > 3], ['BARO REF', 'SET', () => !FS.Displays.efis.baroStd]] },
    { name: 'BEFORE START', items: [['SEAT BELTS', 'ON', () => s().signs.belts], ['PARKING BRAKE', 'SET', () => f().parkBrake], ['BEACON', 'ON', () => s().lights.beacon], ['DOORS', 'CLOSED', () => s().doorsOpen < 0.1], ['APU BLEED', 'ON', () => s().apuBleed && s().apuAvail], ['THRUST LEVERS', 'IDLE', () => f().lever[0] < 0.03 && f().lever[1] < 0.03]] },
    { name: 'ENGINE START', items: [['ENG MODE SEL', 'IGN/START', () => s().modeSel === 'IGN' || f().engines.every(e => e.state === 'running')], ['ENG 2 MASTER', 'ON', () => f().engines[1].master], ['ENG 2', 'STABILISED', () => f().engines[1].state === 'running'], ['ENG 1 MASTER', 'ON', () => f().engines[0].master], ['ENG 1', 'STABILISED', () => f().engines[0].state === 'running'], ['ENG MODE SEL', 'NORM', () => s().modeSel === 'NORM']] },
    { name: 'AFTER START', items: [['APU BLEED', 'OFF', () => !s().apuBleed], ['GROUND SPOILERS', 'ARMED', () => f().spoilersArmed], ['FLAPS', 'T.O (1 or 2)', () => f().flapLever >= 1 && f().flapLever <= 2], ['AUTOBRAKE', 'MAX', () => f().autobrake === 3], ['EXT PWR', 'OFF', () => !s().extPwr]] },
    { name: 'TAXI', items: [['NOSE LIGHT', 'TAXI', () => s().lights.taxi !== 'OFF'], ['PARKING BRAKE', 'OFF', () => !f().parkBrake], ['FLIGHT CONTROLS', 'CHECKED', () => C.manual.fctl], ['ATC CLEARANCE', 'OBTAINED', () => ['cleared', 'taxi', 'takeoff'].includes(FS.ATC.phase) || C.manual.atc]] },
    { name: 'BEFORE TAKEOFF', items: [['STROBE', 'ON', () => s().lights.strobe === 'ON'], ['LANDING LIGHTS', 'ON', () => s().lights.landing], ['NOSE LIGHT', 'T.O', () => s().lights.taxi === 'TO'], ['TCAS', 'TA/RA', () => FS.Panels.rmp.mode === 'TA/RA'], ['T.O CONFIG', 'NORMAL', () => !s().warnings.some(w => w.title.startsWith('CONFIG'))]] },
    { name: 'AFTER TAKEOFF / CLIMB', items: [['LANDING GEAR', 'UP', () => !f().gearLever], ['FLAPS', 'RETRACTED', () => f().flapLever === 0], ['GROUND SPOILERS', 'DISARMED', () => !f().spoilersArmed], ['THRUST LEVERS', 'CL', () => FS.AP.leverDetent(f().lever[0]) === 'CL'], ['BARO REF (above 6000)', 'STD', () => FS.Displays.efis.baroStd]] },
    { name: 'DESCENT / APPROACH', items: [['BARO REF (below FL70)', 'QNH', () => !FS.Displays.efis.baroStd], ['AUTOBRAKE', 'LO / MED', () => f().autobrake === 1 || f().autobrake === 2], ['ILS', 'TUNED / LS ON', () => !!FS.AP.ilsEnd() && FS.Displays.efis.ls], ['SEAT BELTS', 'ON', () => s().signs.belts], ['APPR', 'ARMED', () => ap().apprArmed || ap().vert === 'G/S' || ap().lat === 'LOC']] },
    { name: 'LANDING', items: [['LANDING GEAR', 'DOWN', () => f().gearPos > 0.99], ['FLAPS', 'FULL', () => f().flapLever === 4], ['GROUND SPOILERS', 'ARMED', () => f().spoilersArmed], ['LANDING LIGHTS', 'ON', () => s().lights.landing], ['CABIN', 'READY', () => s().signs.belts]] },
    { name: 'AFTER LANDING', items: [['GROUND SPOILERS', 'DISARMED', () => !f().spoilersArmed], ['FLAPS', 'RETRACTED', () => f().flapLever === 0], ['STROBE', 'AUTO / OFF', () => s().lights.strobe !== 'ON'], ['LANDING LIGHTS', 'OFF', () => !s().lights.landing], ['APU', 'START', () => s().apuMaster]] },
    { name: 'PARKING', items: [['PARKING BRAKE', 'ON', () => f().parkBrake], ['ENG MASTERS', 'OFF', () => !f().engines[0].master && !f().engines[1].master], ['BEACON', 'OFF', () => !s().lights.beacon], ['SEAT BELTS', 'OFF', () => !s().signs.belts], ['FUEL PUMPS', 'OFF', () => !Object.values(s().pumps).some(Boolean)]] },
  ];
  C.state = function (li) { return C.lists[li].items.map((it, k) => { let ok = false; try { ok = !!it[2](); } catch (e) { } return { name: it[0], val: it[1], ok: ok || !!C.manual[li + '_' + k] }; }); };
  C.toggle = function (li, k) { C.manual[li + '_' + k] = !C.manual[li + '_' + k]; if (li === 4 && k === 2) C.manual.fctl = C.manual[li + '_' + k]; if (li === 4 && k === 3) C.manual.atc = C.manual[li + '_' + k]; };
  return C;
})();
// ---------------- flight school ----------------
FS.School = (function () {
  const U = FS.U;
  const f = () => FS.S.fdm;
  const L = { active: null, step: 0, t: 0 };
  L.lessons = [
    { id: 'basics', name: 'Lesson 1 — Basic handling', desc: 'In the air over Harrowfield at 5,000 ft. Learn how the A320 fly-by-wire responds.', start: { type: 'a320', airport: 'EGHF', pos: 'air', alt: 5000, ias: 250, time: 11, weather: 'fewclouds' },
      steps: [
        ['Let go of the controls. In normal law the aircraft holds its flight path and bank by itself. Watch the PFD for 5 seconds.', (s) => s.t > 5],
        ['Bank left to about 25° using ← (or the mouse stick). Release the key and it will hold the bank.', () => f().o.bank * U.RAD < -20],
        ['Roll back to wings level with →.', () => Math.abs(f().o.bank * U.RAD) < 3],
        ['Gently pull back with ↓ to climb at about 1,500 ft/min.', () => f().o.vs / U.FPM > 1200],
        ['Push forward with ↑ to level off again (vertical speed near 0).', () => Math.abs(f().o.vs / U.FPM) < 200],
        ['Engage the autopilot with Z. The FMA on the PFD shows the active modes.', () => FS.AP.apOn()],
        ['Well done! Explore the FCU (press F) — scroll over a knob to turn it, left-click to push (managed), right-click to pull (selected).', () => false],
      ] },
    { id: 'takeoff', name: 'Lesson 2 — Takeoff', desc: 'Lined up on runway 27R at Harrowfield, engines running.', start: { type: 'a320', airport: 'EGHF', pos: 'runway', time: 9, weather: 'clear' },
      steps: [
        ['Set flaps 1 with F7 (the ECAM shows 1+F).', () => f().flapLever === 1],
        ['Arm the ground spoilers with Shift + /.', () => f().spoilersArmed],
        ['Release the parking brake with Ctrl + . (period).', () => !f().parkBrake],
        ['Set takeoff thrust: press F4 for TOGA. Keep the centreline with Q / E (rudder).', () => f().lever[0] > 0.95],
        ['At VR (watch the blue "R" on the speed tape) pull back with ↓ to about 15° of pitch.', () => !f().o.onGround],
        ['Positive climb — retract the landing gear with G.', () => !f().gearLever],
        ['At 1,500 ft above the runway the FMA flashes LVR CLB — set climb thrust with Shift + PgDn (CL detent).', () => FS.AP.leverDetent(f().lever[0]) === 'CL'],
        ['Engage the autopilot with Z and retract the flaps with F6 once above the "S" speed.', () => FS.AP.apOn() && f().flapLever === 0],
        ['Great takeoff! The aircraft is yours.', () => false],
      ] },
    { id: 'landing', name: 'Lesson 3 — ILS approach & landing', desc: 'Established on a 10 NM final to runway 27R, flaps 3, gear down.', start: { type: 'a320', airport: 'EGHF', pos: 'final', dist: 10, time: 15, weather: 'fewclouds' },
      steps: [
        ['Press LS on the EFIS panel (F opens the FCU) and APPR to arm the approach. The magenta diamonds show the localiser and glideslope.', () => FS.AP.apprArmed || FS.AP.vert === 'G/S' || FS.AP.lat === 'LOC'],
        ['Engage the autopilot (Z) and autothrust (X). Watch it capture LOC and G/S.', () => FS.AP.apOn() && FS.AP.athr],
        ['Select flaps FULL with F7 when the speed is below about 177 kt.', () => f().flapLever === 4],
        ['Arm ground spoilers (Shift + /) and set autobrake LO or MED on the centre panel.', () => f().spoilersArmed],
        ['Let the autopilot land (autoland) or disconnect it (Z) below 1,000 ft and fly it yourself. At "RETARD" pull the thrust to idle (F1).', () => f().o.onGround],
        ['Hold F2 for reverse thrust, then brake with . (period).', () => f().o.gsKt < 40],
        ['You landed! Check your landing score.', () => false],
      ] },
  ];
  L.start = function (id) { const l = L.lessons.find(x => x.id === id); if (!l) return; L.active = l; L.step = 0; L.t = 0; FS.Main.startFlight(Object.assign({ lesson: id }, l.start)); };
  L.update = function (dt) { if (!L.active) return; L.t += dt; const st = L.active.steps[L.step]; if (!st) return; try { if (st[1](L)) { L.step++; L.t = 0; FS.Audio.chime(); } } catch (e) { } FS.UI && FS.UI.lesson(L.active, L.step); };
  L.stop = function () { L.active = null; FS.UI && FS.UI.lesson(null); };
  return L;
})();

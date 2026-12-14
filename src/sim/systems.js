// ===== Aircraft systems: electrics, APU, bleed, fuel, hydraulics, lights, ADIRS, pressurisation, failures, ECAM, GPWS =====
FS.Sys = (function () {
  const U = FS.U;
  const S = {};
  S.reset = function (coldDark) {
    const cd = !!coldDark;
    Object.assign(S, {
      bat1: !cd, bat2: !cd, extAvail: true, extPwr: !cd, gen1: true, gen2: true, apuGen: true,
      apuMaster: false, apuStart: false, apuN: 0, apuAvail: false, apuBleed: !cd, apuFlap: 0,
      pumps: { L1: !cd, L2: !cd, C1: !cd, C2: !cd, R1: !cd, R2: !cd }, xfeed: false, tanks: { L: 0, C: 0, R: 0 },
      hydPumps: { eng1: true, eng2: true, elec: true, ptu: true }, hyd: { g: 0, b: 0, y: 0 },
      lights: { strobe: 'OFF', beacon: false, wing: false, nav: !cd, logo: false, rwyTurnoff: false, landing: false, taxi: 'OFF' },
      signs: { belts: false, smoke: true }, modeSel: 'NORM', irs: [!cd, !cd, !cd], irsAlign: cd ? 0 : 1, probeHeat: false, wingAI: false, engAI: [false, false],
      doorsOpen: cd ? 1 : 0, cabinAlt: 0, cabinVs: 0, packs: [true, true], brakeTemp: [40, 40, 40, 40],
      failures: [], activeFailures: {}, warnings: [], masterWarn: false, masterCaut: false, clrd: new Set(), callouts: {}, lastRA: 9999,
      startSpeedup: 1, dh: 200, mda: 0, chrono: 0, elapsed: 0,
    });
    const f = FS.S && FS.S.fdm; if (f) { const fuel = f.fuel; const wingMax = f.t.id === 'a320' ? 6200 : 40000; const w = Math.min(fuel / 2, wingMax); S.tanks.L = w; S.tanks.R = w; S.tanks.C = fuel - 2 * w; S._lastFuel = fuel; }
  };
  S.acPowered = function () { const f = FS.S.fdm; return S.extPwr && S.extAvail || (S.apuGen && S.apuAvail) || (S.gen1 && f.engines[0].state === 'running') || (S.gen2 && f.engines[1].state === 'running'); };
  S.dcPowered = function () { return S.bat1 || S.bat2 || S.acPowered(); };
  S.bleedPsi = function (i) {
    const f = FS.S.fdm; let p = 0;
    if (S.apuAvail && S.apuBleed) p = Math.max(p, 42);
    for (let k = 0; k < 2; k++) if (k !== i && f.engines[k].state === 'running') p = Math.max(p, 36);
    if (S.activeFailures.bleed) p *= 0.3;
    return p;
  };
  S.fuelAvailable = function (i) { const side = i === 0 ? 'L' : 'R'; return S.tanks[side] > 5 || (S.tanks.C > 5 && (S.pumps.C1 || S.pumps.C2)) || (S.xfeed && (S.tanks.L + S.tanks.R) > 10); };
  S.ffApu = function () { return S.apuN > 10 ? 120 : 0; };
  // ---- failures ----
  S.failureList = [
    { id: 'eng1', name: 'Engine 1 failure' }, { id: 'eng2', name: 'Engine 2 failure' }, { id: 'fire1', name: 'Engine 1 fire' }, { id: 'fire2', name: 'Engine 2 fire' },
    { id: 'hydG', name: 'Green hydraulic loss' }, { id: 'hydY', name: 'Yellow hydraulic loss' }, { id: 'hydB', name: 'Blue hydraulic loss' },
    { id: 'gen1', name: 'Generator 1 fault' }, { id: 'gen2', name: 'Generator 2 fault' }, { id: 'adr', name: 'Pitot / ADR 1+2 fault (unreliable speed)' },
    { id: 'gear', name: 'Landing gear fails to extend (use gravity extension)' }, { id: 'press', name: 'Cabin pressurisation fault' }, { id: 'bleed', name: 'Bleed air fault' },
    { id: 'fctl', name: 'Flight control computers (alternate law)' }, { id: 'direct', name: 'Flight control computers (direct law)' }, { id: 'apu', name: 'APU fault' },
  ];
  S.armFailure = function (id, mode, value) { S.failures = S.failures.filter(x => x.id !== id); S.failures.push({ id, mode, value: +value, t0: FS.S.fdm.time }); };
  S.clearFailures = function () { S.failures = []; S.activeFailures = {}; const f = FS.S.fdm; f.engines.forEach(e => { e.failed = false; e.fire = false; }); f.law = 'normal'; };
  function triggerFailure(id) {
    const f = FS.S.fdm; S.activeFailures[id] = true;
    if (id === 'eng1') f.engines[0].failed = true; if (id === 'eng2') f.engines[1].failed = true;
    if (id === 'fire1') f.engines[0].fire = true; if (id === 'fire2') f.engines[1].fire = true;
    if (id === 'fctl') f.law = 'alternate'; if (id === 'direct') f.law = 'direct';
    if (FS.Events) FS.Events.emit('message', { text: 'FAILURE: ' + (S.failureList.find(x => x.id === id) || {}).name, level: 'warn' });
  }
  S.gravityExt = false;
  // ---- update ----
  S.update = function (dt) {
    const F = FS.S, f = F.fdm, o = f.o;
    S.elapsed += dt;
    // failures arming
    for (let i = S.failures.length - 1; i >= 0; i--) {
      const x = S.failures[i]; let go = false;
      if (x.mode === 'now') go = true; else if (x.mode === 'time') go = f.time - x.t0 >= x.value * 60; else if (x.mode === 'alt') go = !o.onGround && f.pos.y / U.FT >= x.value; else if (x.mode === 'random') { if (!x.at) x.at = x.t0 + Math.random() * x.value * 60; go = f.time >= x.at; }
      if (go) { triggerFailure(x.id); S.failures.splice(i, 1); }
    }
    // APU
    if (S.apuMaster) { S.apuFlap = U.approach(S.apuFlap, 1, 0.3, dt); if (S.apuStart && S.apuFlap > 0.99 && S.dcPowered() && !S.activeFailures.apu) { S.apuN = U.approach(S.apuN, 100, 100 / 32 * S.startSpeedup, dt); } }
    else { S.apuStart = false; S.apuN = U.approach(S.apuN, 0, 5, dt); S.apuFlap = U.approach(S.apuFlap, 0, 0.2, dt); }
    if (S.activeFailures.apu && S.apuN > 0) { S.apuN = U.approach(S.apuN, 0, 8, dt); }
    S.apuAvail = S.apuN > 95; if (S.apuAvail) S.apuStart = false;
    // engines start / ignition linkage
    for (let i = 0; i < 2; i++) { const e = f.engines[i]; e.ignition = S.modeSel === 'IGN'; }
    // generators
    if (S.activeFailures.gen1) S.gen1 = false; if (S.activeFailures.gen2) S.gen2 = false;
    if (o.gsKt > 2) S.extAvail = false; // ext power disconnected when moving
    // hydraulics
    const e1 = f.engines[0].n2 > 50, e2 = f.engines[1].n2 > 50;
    S.hyd.g = U.approach(S.hyd.g, (e1 && S.hydPumps.eng1) || (S.hydPumps.ptu && e2 && S.hydPumps.eng2) ? 3000 : 0, 1200, dt);
    S.hyd.y = U.approach(S.hyd.y, (e2 && S.hydPumps.eng2) || (S.hydPumps.ptu && e1 && S.hydPumps.eng1) || (S.hydPumps.elec && S.acPowered() && (o.onGround && S.yElecOn)) ? 3000 : 0, 1200, dt);
    S.hyd.b = U.approach(S.hyd.b, (S.hydPumps.elec && S.acPowered() && (e1 || e2)) || (o.ias > 140 && !S.acPowered()) ? 3000 : 0, 1200, dt);
    if (S.activeFailures.hydG) S.hyd.g = 0; if (S.activeFailures.hydY) S.hyd.y = 0; if (S.activeFailures.hydB) S.hyd.b = 0;
    if (S.activeFailures.gear && !S.gravityExt) S.hydGearBlocked = true; else S.hydGearBlocked = false;
    const lost = (S.hyd.g < 1500 ? 1 : 0) + (S.hyd.y < 1500 ? 1 : 0) + (S.hyd.b < 1500 ? 1 : 0);
    if (!o.onGround && lost >= 2 && f.law === 'normal' && (e1 || e2)) { f.law = 'alternate'; }
    // fuel distribution
    const burn = Math.max(0, (S._lastFuel || f.fuel) - f.fuel);
    if (burn > 0) {
      const useC = S.tanks.C > 0 && (S.pumps.C1 || S.pumps.C2);
      if (useC) S.tanks.C = Math.max(0, S.tanks.C - burn);
      else { const share = burn / 2; S.tanks.L = Math.max(0, S.tanks.L - share); S.tanks.R = Math.max(0, S.tanks.R - share); }
    }
    if (f.unlimitedFuel) { const sum = S.tanks.L + S.tanks.R + S.tanks.C; if (Math.abs(sum - f.fuel) > 1) { const k = f.fuel / Math.max(1, sum); S.tanks.L *= k; S.tanks.R *= k; S.tanks.C *= k; } }
    f.fuel = S.tanks.L + S.tanks.C + S.tanks.R; S._lastFuel = f.fuel;
    // ADIRS
    const irOn = S.irs.filter(Boolean).length;
    if (irOn > 0 && S.dcPowered()) S.irsAlign = Math.min(1, S.irsAlign + dt / (90 / S.startSpeedup)); else if (irOn === 0) S.irsAlign = 0;
    S.attValid = S.irsAlign >= 1 || (S.irsAlign > 0 && !o.onGround);
    S.adrValid = !S.activeFailures.adr;
    // doors close when beacon on
    if (S.lights.beacon) S.doorsOpen = U.approach(S.doorsOpen, 0, 0.5, dt);
    // pressurisation
    const alt = f.pos.y / U.FT;
    const tgtCab = S.activeFailures.press ? Math.min(alt, 25000) : U.clamp(alt * 0.22, -100, 8000 * (f.t.id === 'a350' ? 0.75 : 1));
    S.cabinVs = U.clamp((tgtCab - S.cabinAlt) * 0.2, S.activeFailures.press ? -3000 : -400, S.activeFailures.press ? 4000 : 600);
    S.cabinAlt += S.cabinVs / 60 * dt;
    // brakes temperature
    for (let k = 0; k < 4; k++) { const b = Math.max(f.in.brakeL, f.in.brakeR, f.abActive ? 0.5 : 0); S.brakeTemp[k] += (o.onGround ? b * o.gsKt * 0.35 : 0) * dt - (S.brakeTemp[k] - 30) * 0.004 * dt * (f.gearPos < 0.5 ? 3 : 1); }
    // lights to model
    const L = S.lights;
    F.lights = { nav: L.nav && S.dcPowered(), beacon: L.beacon && S.dcPowered(), strobe: (L.strobe === 'ON' || (L.strobe === 'AUTO' && !o.onGround)) && S.dcPowered(), landing: L.landing && S.acPowered() && f.gearPos > 0.5 || (L.landing && S.acPowered()), taxi: L.taxi !== 'OFF' && f.gearPos > 0.9 && S.acPowered(), logo: L.logo && S.acPowered(), wing: L.wing };
    // ECAM / warnings
    S.chrono += dt;
    S._ecamT = (S._ecamT || 0) - dt; if (S._ecamT <= 0) { S._ecamT = 0.25; computeWarnings(); }
    gpws(dt);
  };
  function computeWarnings() {
    const F = FS.S, f = F.fdm, o = f.o, A = FS.AP;
    const W = [];
    const add = (lvl, title, lines, id) => W.push({ lvl, title, lines: lines || [], id: id || title });
    const altFt = f.pos.y / U.FT;
    f.engines.forEach((e, i) => {
      if (e.fire) add(3, 'ENG ' + (i + 1) + ' FIRE', ['THR LEVER ' + (i + 1) + '....IDLE', 'ENG MASTER ' + (i + 1) + '....OFF', 'ENG ' + (i + 1) + ' FIRE P/B....PUSH', 'AGENT 1....DISCH'], 'fire' + i);
      else if (e.failed && e.state !== 'running' && !o.onGround) add(2, 'ENG ' + (i + 1) + ' FAIL', ['ENG MODE SEL....IGN', 'THR LEVER ' + (i + 1) + '....IDLE', 'ENG MASTER ' + (i + 1) + '....OFF'], 'fail' + i);
      else if (e.startFault) add(2, 'ENG ' + (i + 1) + ' ' + e.startFault, ['ENG MASTER ' + (i + 1) + '....OFF', 'CHECK APU BLEED / MODE SEL'], 'sf' + i);
      else if (!o.onGround && e.state === 'off' && !e.failed) add(2, 'ENG ' + (i + 1) + ' SHUT DOWN', [], 'sd' + i);
    });
    if (f.law === 'alternate') add(2, 'F/CTL ALTN LAW', ['(PROT LOST)', 'MAX SPEED....320/.77']);
    if (f.law === 'direct') add(2, 'F/CTL DIRECT LAW', ['(PROT LOST)', 'MAN PITCH TRIM....USE']);
    if (S.hyd.g < 1500 && (f.engines[0].state === 'running')) add(2, 'HYD G SYS LO PR');
    if (S.hyd.y < 1500 && (f.engines[1].state === 'running')) add(2, 'HYD Y SYS LO PR');
    if (S.hyd.b < 1500 && (f.engines[0].state === 'running' || f.engines[1].state === 'running')) add(2, 'HYD B SYS LO PR');
    if (S.activeFailures.gen1 && f.engines[0].state === 'running') add(2, 'ELEC GEN 1 FAULT');
    if (S.activeFailures.gen2 && f.engines[1].state === 'running') add(2, 'ELEC GEN 2 FAULT');
    if (S.activeFailures.adr) add(2, 'NAV ADR 1+2 FAULT', ['UNRELIABLE SPEED INDICATION', 'PITCH/THRUST....CHECK']);
    if (S.activeFailures.bleed) add(2, 'AIR BLEED FAULT');
    if (S.activeFailures.press && S.cabinAlt > 9550) add(3, 'CAB PR EXCESS CAB ALT', ['CREW OXY MASKS....USE', 'EMER DESCENT....INITIATE']);
    if (!o.onGround && f.gearPos < 0.99 && o.ra / U.FT < 750 && f.confIdx >= 4 && f.lever[0] < 0.6) add(3, 'L/G GEAR NOT DOWN', ['L/G LEVER....DOWN'], 'gear');
    if (S.hydGearBlocked && f.gearLever && f.gearPos < 0.5 && !o.onGround) add(2, 'L/G GEAR NOT DOWNLOCKED', ['L/G GRVTY EXTN....DOWN']);
    if (o.ias > f.t.vmo + 4 || o.mach > f.t.mmo + 0.006 || (f.confIdx > 0 && o.ias > f.t.vfe[f.confIdx] + 4)) add(3, 'OVERSPEED', ['VMO/MMO....' + f.t.vmo + '/.' + String(f.t.mmo).split('.')[1]], 'ovs');
    if (f.law !== 'normal' && !o.onGround && f.alpha > f.aStall - 1 * U.DEG) add(3, 'STALL', [], 'stall');
    // takeoff config
    const takeoffThr = f.lever[0] > 0.8 && f.lever[1] > 0.8 && o.onGround;
    if (takeoffThr && (f.confIdx === 0 || f.confIdx > 4)) add(3, 'CONFIG FLAPS NOT IN T.O CONFIG', [], 'cfgflap');
    if (takeoffThr && f.sbLever > 0.05) add(3, 'CONFIG SPD BRK NOT RETRACTED', [], 'cfgsb');
    if (takeoffThr && f.parkBrake) add(3, 'CONFIG PARK BRK ON', [], 'cfgpb');
    if (f.fuel < (f.t.id === 'a320' ? 1500 : 6000) && !o.onGround) add(2, 'FUEL LO LEVEL');
    if (!S.pumps.L1 && !S.pumps.L2 && f.engines[0].state === 'running') add(2, 'FUEL L TK PUMP 1+2 LO PR');
    if (!S.pumps.R1 && !S.pumps.R2 && f.engines[1].state === 'running') add(2, 'FUEL R TK PUMP 1+2 LO PR');
    if (S.doorsOpen > 0.5 && (f.engines[0].state === 'running' || f.engines[1].state === 'running')) add(2, 'DOOR CABIN');
    if (S.brakeTemp.some(t => t > 300)) add(2, 'BRAKES HOT');
    if (f.parkBrake && !o.onGround) add(2, 'BRAKES PARK BRK ON');
    // master warn/caution handling
    const newIds = W.filter(w => w.lvl >= 2).map(w => w.id);
    for (const w of W) {
      if (w.lvl >= 2 && !S._prevIds?.includes(w.id) && !S.clrd.has(w.id)) {
        if (w.lvl === 3) { S.masterWarn = true; FS.Audio && FS.Audio.crc(true); }
        else { S.masterCaut = true; FS.Audio && FS.Audio.chime(); }
      }
    }
    if (!W.some(w => w.lvl === 3)) { if (S.masterWarn) FS.Audio && FS.Audio.crc(false); S.masterWarn = false; }
    for (const id of [...S.clrd]) if (!newIds.includes(id)) S.clrd.delete(id);
    S._prevIds = newIds;
    // memos (green)
    const memo = [];
    if (o.onGround && f.engines.some(e => e.state === 'running') && A.phase !== 'takeoff') {
      const ok = (b) => b ? '' : ' ';
      memo.push('T.O AUTO BRK ' + (f.autobrake === 3 ? 'MAX' : '....MAX'), '     SIGNS ' + (S.signs.belts ? 'ON' : '....ON'), '     SPLRS ' + (f.spoilersArmed ? 'ARM' : '....ARM'), '     FLAPS ' + (f.confIdx >= 1 && f.confIdx <= 4 ? 'T.O' : '....T.O'), '     T.O CONFIG ' + 'TEST');
    } else if (!o.onGround && o.ra / U.FT < 2000 && f.gearLever) {
      memo.push('LDG LDG GEAR ' + (f.gearPos > 0.99 ? 'DN' : '....DN'), '    SIGNS ' + (S.signs.belts ? 'ON' : '....ON'), '    SPLRS ' + (f.spoilersArmed ? 'ARM' : '....ARM'), '    FLAPS ' + (f.confIdx === 5 ? 'FULL' : '....FULL'));
    } else {
      if (S.signs.belts) memo.push('SEAT BELTS'); if (S.signs.smoke) memo.push('NO SMOKING');
      if (S.apuAvail) memo.push('APU AVAIL'); if (S.apuBleed && S.apuAvail) memo.push('APU BLEED');
      if (f.spoilersArmed) memo.push('GND SPLRS ARMED'); if (f.parkBrake) memo.push('PARK BRK');
      if (f.autobrake && o.onGround) memo.push('AUTO BRK ' + ['', 'LO', 'MED', 'MAX'][f.autobrake]);
      if (S.signs.belts && !o.onGround) { } if (S.lights.landing && !o.onGround && f.pos.y / U.FT > 10000) memo.push('LDG LT');
      if (S.engAI[0] || S.engAI[1]) memo.push('ENG A.ICE'); if (S.wingAI) memo.push('WING A.ICE');
      if (f.o.onGround && f.engines.every(e => e.state === 'off') && S.acPowered()) memo.push('IR IN ALIGN ' + (S.irsAlign < 1 ? Math.ceil((1 - S.irsAlign) * 7) + ' MN' : ''));
    }
    S.warnings = W; S.memo = memo;
  }
  // GPWS and RA callouts
  function say(key, text, gap) {
    const t = FS.S.fdm.time; if (S.callouts[key] && t - S.callouts[key] < (gap || 2.5)) return; S.callouts[key] = t; FS.Audio && FS.Audio.say(text);
  }
  function gpws(dt) {
    const f = FS.S.fdm, o = f.o; const ra = o.ra / U.FT; const prev = S.lastRA; S.lastRA = ra;
    if (o.onGround || f.time < 2) { S.gpwsAlert = ''; return; }
    S.gpwsAlert = '';
    const desc = o.vs < 0;
    // RA callouts
    const marks = [2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10];
    if (desc) for (const m of marks) if (prev > m && ra <= m) {
      const words = { 2500: 'twenty five hundred', 1000: 'one thousand', 500: 'five hundred', 400: 'four hundred', 300: 'three hundred', 200: 'two hundred', 100: 'one hundred', 50: 'fifty', 40: 'forty', 30: 'thirty', 20: 'twenty', 10: 'ten' };
      if (m <= 50 && f.gearPos < 0.9) continue;
      say('ra' + m, words[m], 0.5);
    }
    const dh = S.dh || 200;
    if (desc && prev > dh + 100 && ra <= dh + 100) say('ha', 'hundred above', 1);
    if (desc && prev > dh && ra <= dh) say('min', 'minimum', 1);
    if (desc && ra < 21 && prev >= 21 && FS.AP.athr && f.lever[0] > 0.05) say('retard', 'retard', 1);
    // sink rate / pull up (mode 1)
    const sink = -o.vs / U.FPM;
    if (ra < 2450 && ra > 30) {
      const sinkLim = 1500 + ra * 1.1, pullLim = 2200 + ra * 1.45;
      if (sink > pullLim) { S.gpwsAlert = 'PULL UP'; say('pull', 'pull up', 1.4); }
      else if (sink > sinkLim) { S.gpwsAlert = 'SINK RATE'; say('sink', 'sink rate', 2); }
    }
    // terrain closure (mode 2): rapid RA decrease
    const closure = (prev - ra) / dt;
    if (ra < 1500 && ra > 50 && closure > 3500 / 60 * 1.2 && f.gearPos < 0.5) { S.gpwsAlert = 'TERRAIN'; say('terr', 'terrain terrain', 2); }
    // too low gear / flaps (mode 4)
    if (ra < 500 && ra > 30 && f.gearPos < 0.5 && o.ias < 190 && desc) { S.gpwsAlert = 'TOO LOW GEAR'; say('tlg', 'too low gear', 3); }
    else if (ra < 245 && ra > 30 && f.confIdx < 3 && desc && o.ias < 159) { S.gpwsAlert = 'TOO LOW FLAPS'; say('tlf', 'too low flaps', 3); }
    // glideslope (mode 5)
    const ie = FS.AP.ilsEnd(); if (ie && ra < 1000 && ra > 30 && f.gearPos > 0.9) { const d = FS.Nav.ils(ie, f.pos.x, f.pos.y, f.pos.z); if (d.gsValid && d.gsDev > 1.3 && Math.abs(d.locDev) < 2) { S.gpwsAlert = S.gpwsAlert || 'GLIDESLOPE'; say('gs', 'glide slope', 3); } }
    if (o.vs > 0 && ra > 30 && f.time - (S._toT || 0) > 0) { }
    // stall warning (non-normal law)
    if (f.law !== 'normal' && f.alpha > f.aStall - 1.0 * U.DEG && ra > 20) { say('stall', 'stall, stall', 1.5); FS.Audio && FS.Audio.cricket(); }
    if (o.ias > f.t.vmo + 4) FS.Audio && FS.Audio.overspeed();
  }
  S.clearMaster = function () { S.masterWarn = false; S.masterCaut = false; for (const w of S.warnings) S.clrd.add(w.id); FS.Audio && FS.Audio.crc(false); };
  // full auto-start (Ctrl+E)
  S.autoStart = function (done) {
    const f = FS.S.fdm; const steps = [];
    S.bat1 = S.bat2 = true; S.extPwr = S.extAvail; S.irs = [true, true, true];
    S.apuMaster = true; S.apuStart = true; S.startSpeedup = 5;
    Object.keys(S.pumps).forEach(k => S.pumps[k] = true); S.lights.beacon = true; S.lights.nav = true; S.lights.logo = true; S.signs.belts = true;
    let stage = 0; const iv = setInterval(() => {
      if (stage === 0 && S.apuAvail) { S.apuBleed = true; S.modeSel = 'IGN'; f.engines[1].master = true; stage = 1; }
      else if (stage === 1 && f.engines[1].state === 'running') { f.engines[0].master = true; stage = 2; }
      else if (stage === 2 && f.engines[0].state === 'running') { S.modeSel = 'NORM'; S.apuBleed = false; S.irsAlign = 1; S.startSpeedup = 1; S.extPwr = false; S.lights.nav = true; S.lights.taxi = 'TAXI'; clearInterval(iv); done && done(); }
    }, 250);
  };
  S.serialize = function () { const o = {}; for (const k of ['bat1', 'bat2', 'extPwr', 'extAvail', 'gen1', 'gen2', 'apuGen', 'apuMaster', 'apuN', 'apuBleed', 'pumps', 'tanks', 'lights', 'signs', 'modeSel', 'irs', 'irsAlign', 'doorsOpen', 'cabinAlt', 'dh']) o[k] = JSON.parse(JSON.stringify(S[k])); return o; };
  S.load = function (o) { Object.assign(S, o); S._lastFuel = S.tanks.L + S.tanks.C + S.tanks.R; };
  return S;
})();

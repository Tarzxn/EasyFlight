// ===== Aircraft type definitions (approximate public data) =====
FS.Types = (function () {
  const U = FS.U;
  // flap configurations: index 0..5 = 0, 1, 1+F, 2, 3, FULL
  const A320 = {
    id: 'a320', name: 'A320neo', maker: 'Airbus', desc: 'Short/medium-haul narrow-body twinjet',
    S: 122.6, b: 35.8, c: 4.19, AR: 10.45, e: 0.80,
    oew: 44300, mtow: 79000, mlw: 67400, mzfw: 64300, maxFuel: 18730, pax: 174, paxMass: 95,
    defaultPax: 150, defaultCargo: 2500, defaultFuel: 8000,
    I0: { xx: 1.55e6, yy: 3.8e6, zz: 5.15e6, mass: 64000 },
    eng: { n: 2, tmax: 120600, y: 5.75, x: 1.2, yOff: -1.9, idleN1: 19.5, spool: 1.0, ffIdle: 280, ffMax: 3300, name: 'LEAP-1A26' },
    aero: {
      CLa: 5.6, CD0: 0.0195, Mdd: 0.805, CmA: -1.05, Cmq: -19, Cmde: 1.45, Cmths: 1.1,
      Clb: -0.11, Clp: -0.46, Clr: 0.11, Clda: 0.16, Clsp: 0.10,
      Cnb: 0.14, Cnr: -0.21, Cnp: -0.03, Cnda: -0.008, Cndr: 0.105, CYb: -0.9, CYdr: -0.17,
      conf: [ // [CL0, alphaStall(rad), CD0add, Cm]
        [0.20, 0.232, 0.000, 0.00], [0.26, 0.286, 0.006, -0.01], [0.42, 0.290, 0.014, -0.03],
        [0.60, 0.296, 0.027, -0.05], [0.78, 0.300, 0.042, -0.07], [1.05, 0.320, 0.066, -0.09]],
    },
    confLabels: ['0', '1', '1+F', '2', '3', 'FULL'], vfe: [999, 230, 215, 200, 185, 177],
    vmo: 350, mmo: 0.82, maxAlt: 39800, ceilingFL: 398, gearVLO: 250, gearVLE: 280,
    gear: { nose: [0, -3.9, -11.0], main: [3.8, -4.05, 1.4], tailAngle: 12.0, k: 1.15e6, c: 2.6e5, nwsMax: 75 },
    geom: { len: 37.57, dia: 3.95, noseLen: 6.2, tailLen: 11.0, wingX: -1.0, wingRootC: 6.1, wingTipC: 1.6, sweep: 25, dihedral: 5.1,
      wingY: -1.15, tipType: 'sharklet', engR: 1.06, engLen: 4.4, engX: -6.0, engY: -2.35, stabSpan: 12.45, stabX: 15.4, finH: 6.3, finX: 14.0,
      cockpit: 'a320', doors: 4, windows: 30 },
    eyePos: [-0.53, 0.82, -16.2],
    apuName: 'APS 3200', cruiseMach: 0.78, crzFL: 350, typicalVapp: 133,
    ndRange: 40,
  };
  const A350 = {
    id: 'a350', name: 'A350-1000', maker: 'Airbus', desc: 'Long-haul wide-body twinjet',
    S: 464.3, b: 64.75, c: 8.0, AR: 9.03, e: 0.86,
    oew: 155000, mtow: 319000, mlw: 236000, mzfw: 223000, maxFuel: 124000, pax: 350, paxMass: 95,
    defaultPax: 320, defaultCargo: 15000, defaultFuel: 60000,
    I0: { xx: 1.75e7, yy: 3.3e7, zz: 4.9e7, mass: 270000 },
    eng: { n: 2, tmax: 431000, y: 14.7, x: 0.6, yOff: -3.0, idleN1: 20.5, spool: 0.75, ffIdle: 600, ffMax: 10000, name: 'Trent XWB-97' },
    aero: {
      CLa: 5.3, CD0: 0.0158, Mdd: 0.885, CmA: -1.0, Cmq: -22, Cmde: 1.35, Cmths: 1.05,
      Clb: -0.10, Clp: -0.44, Clr: 0.10, Clda: 0.14, Clsp: 0.09,
      Cnb: 0.13, Cnr: -0.22, Cnp: -0.03, Cnda: -0.008, Cndr: 0.10, CYb: -0.85, CYdr: -0.16,
      conf: [[0.20, 0.236, 0.000, 0.00], [0.26, 0.290, 0.006, -0.01], [0.40, 0.292, 0.013, -0.03],
        [0.52, 0.298, 0.024, -0.05], [0.66, 0.300, 0.038, -0.07], [0.88, 0.310, 0.060, -0.09]],
    },
    confLabels: ['0', '1', '1+F', '2', '3', 'FULL'], vfe: [999, 255, 235, 220, 196, 186],
    vmo: 340, mmo: 0.89, maxAlt: 43100, ceilingFL: 410, gearVLO: 250, gearVLE: 270,
    gear: { nose: [0, -5.2, -28.2], main: [5.4, -5.45, 4.3], tailAngle: 10.8, k: 4.4e6, c: 1.25e6, nwsMax: 70 },
    geom: { len: 73.79, dia: 5.96, noseLen: 9.0, tailLen: 19.0, wingX: -1.5, wingRootC: 12.5, wingTipC: 2.6, sweep: 31.9, dihedral: 6.0,
      wingY: -1.9, tipType: 'curved', engR: 1.55, engLen: 6.0, engX: -9.5, engY: -3.4, stabSpan: 18.6, stabX: 31.5, finH: 9.5, finX: 29.5,
      cockpit: 'a350', doors: 6, windows: 60 },
    eyePos: [-0.58, 1.25, -33.6],
    apuName: 'HGT1700', cruiseMach: 0.85, crzFL: 370, typicalVapp: 142,
    ndRange: 80,
  };
  const list = { a320: A320, a350: A350 };
  // characteristic speeds (kt) from weight (kg) and conf
  function vs1g(t, mass, conf) {
    const cf = t.aero.conf[conf]; const clmax = cf[0] + t.aero.CLa * cf[1];
    return Math.sqrt(2 * mass * U.G / (1.225 * t.S * clmax)) / U.KT;
  }
  function speeds(t, mass) {
    const r = {};
    r.vs = t.aero.conf.map((c, i) => vs1g(t, mass, i));
    r.vls = r.vs.map(v => v * 1.23);
    r.greenDot = t.id === 'a320' ? 2 * mass / 1000 + 85 : 0.42 * mass / 1000 + 100;
    r.S = r.vs[1] * 1.23 * 1.03 + 8;  // slat retraction speed
    r.F = r.vs[3] * 1.26 + 6;         // flap retraction speed
    const vsTo = vs1g(t, mass, 2);
    r.vr = Math.round(vsTo * 1.07 + 4);
    r.v1 = r.vr - 3;
    r.v2 = Math.round(vsTo * 1.15 + 6);
    r.vapp = Math.round(r.vls[5] + 5);
    r.vmo = t.vmo;
    return r;
  }
  return { list, speeds, vs1g };
})();

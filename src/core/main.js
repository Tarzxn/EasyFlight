// ===== Main: renderer, world setup, flight start, game loop =====
FS.Main = (function () {
  const U = FS.U, S = FS.S;
  const M = { lastOpts: null };
  let renderer, scene, camera, model, cockpitLight, clock = { last: performance.now() }, fpsAcc = 0, fpsN = 0, dispT = 0, hudT = 0;
  FS.Render = { pointScale: 600 };
  S.msg = (t, l) => FS.UI.msg(t, l);
  S.togglePause = () => { S.paused = !S.paused; S.msg(S.paused ? 'PAUSED (P to resume)' : 'Resumed'); };
  S.setRate = (r) => { S.rate = U.clamp(r, 0.25, 8); S.msg('Simulation rate x' + S.rate); };
  M.applyQuality = function (q) {
    if (!renderer) return;
    const dpr = window.devicePixelRatio || 1;
    const P = { low: [Math.min(1, dpr) * 0.75, 0, 1.3, 2000, 0.4, 0.5], medium: [1, 1024, 1.5, 3000, 0.7, 0.75], high: [Math.min(dpr, 1.5), 2048, 1.7, 3800, 1, 1], ultra: [dpr, 4096, 2.1, 5000, 1.3, 1.3] }[q] || [1, 2048, 1.7, 3800, 1, 1];
    renderer.setPixelRatio(P[0]); renderer.shadowMap.enabled = P[1] > 0;
    if (FS.Sky.sunLight) { FS.Sky.sunLight.castShadow = P[1] > 0; if (P[1] && FS.Sky.sunLight.shadow.mapSize.x !== P[1]) { FS.Sky.sunLight.shadow.mapSize.set(P[1], P[1]); if (FS.Sky.sunLight.shadow.map) { FS.Sky.sunLight.shadow.map.dispose(); FS.Sky.sunLight.shadow.map = null; } } }
    FS.Terrain.splitK = P[2]; FS.World.sceneryRadius = P[3];
    if (FS.World.treeDensity !== P[4]) { FS.World.treeDensity = P[4]; FS.World.clearScenery(); }
    if (FS.Clouds.quality !== P[5]) { FS.Clouds.quality = P[5]; FS.Clouds.generate && FS.Clouds.generate(FS.Atmo.wx); }
    scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
    onResize();
  };
  function onResize() { if (!renderer) return; const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); FS.Render.pointScale = h / (2 * Math.tan(camera.fov * U.DEG / 2)) * renderer.getPixelRatio() / (window.devicePixelRatio || 1); }
  // ---------------- init ----------------
  M.init = async function () {
    const canvas = document.getElementById('gl');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 1, 0.1, 160000);
    M.renderer = renderer; M.scene = scene; M.camera = camera;
    FS.Camera.init(camera);
    const load = (p, t) => { const b = document.querySelector('#loadbar i'); if (b) b.style.width = Math.round(p * 100) + '%'; const tt = document.querySelector('#loadtxt'); if (tt) tt.textContent = t; return new Promise(r => setTimeout(r, 20)); };
    await load(0.05, 'Laying out airports…');
    FS.Airports.setup(); FS.Nav.setup();
    await load(0.12, 'Building sky and lighting…');
    FS.Sky.init(scene, renderer); FS.Terrain.init(scene); FS.World.initWater(scene);
    await load(0.2, 'Building airports…');
    FS.Airports.build(scene); FS.World.initScenery(scene);
    FS.Clouds.init(scene); FS.Weather.init(scene); FS.Traffic.init(scene);
    await load(0.3, 'Generating terrain…');
    // preload terrain around hub for the menu background
    const hub = FS.Airports.byIcao.EGHF; const cpos = new THREE.Vector3(hub.x - 900, hub.elev + 120, hub.z + 500);
    for (let i = 0; i < 30; i++) { FS.Terrain.update(cpos, 60, false); if (!FS.Terrain.pending()) break; await load(0.3 + i / 30 * 0.6, 'Generating terrain… ' + FS.Terrain.stats.built + ' tiles'); }
    await load(0.95, 'Starting…');
    window.addEventListener('resize', onResize); onResize();
    wireInput(canvas);
    FS.UI.applySettings();
    // menu background aircraft
    M.setAircraft('a320', 'harrowline');
    const st = hub.stands[2]; S.fdm.placeOnGround(st.x, st.z, st.hdgOut);
    FS.Weather.apply(FS.UI.opt.weather || 'fewclouds'); FS.Sky.setTime(FS.UI.opt.hour || 11);
    document.getElementById('loading').style.display = 'none';
    M.toMenu();
    requestAnimationFrame(loop);
  };
  M.setAircraft = function (typeId, livery) {
    const t = FS.Types.list[typeId];
    if (model) { scene.remove(model); }
    model = FS.Model.build(t, livery || 'harrowline'); scene.add(model); M.model = model;
    S.fdm = new FS.FDM(t); S.type = t;
    const fus = model.userData.fus, G = t.geom;
    const eye = new THREE.Vector3(-0.53, G.dia / 2 * 0.36, fus.z0 + G.noseLen * 0.62 + (t.id === 'a350' ? 1.6 : 1.0));
    const cg = FS.Cockpit.build(t, model); cg.position.set(0.53 + eye.x, eye.y, eye.z); cg.userData.eye = eye;
    M.cockpitGrp = cg;
    if (!cockpitLight) { cockpitLight = new THREE.PointLight(0xffe2b8, 0, 3, 1.5); }
    cg.add(cockpitLight); cockpitLight.position.set(0, 0.5, -0.3);
    FS.Sys.reset(false);
  };
  M.toMenu = function () {
    S.running = false; S.paused = false; FS.School.stop && FS.School.stop();
    document.getElementById('menu').style.display = 'flex'; document.getElementById('flightui').style.display = 'none';
    FS.UI.buildMenu(); FS.Camera.setMode('orbit'); FS.Camera.orbitDist = 70; FS.Camera.orbitPitch = 8;
    FS.Traffic.clear(); FS.Audio.crc && FS.Audio.crc(false);
    if (window.speechSynthesis) speechSynthesis.cancel();
  };
  // ---------------- start a flight ----------------
  M.startFlight = async function (o) {
    FS.Audio.init();
    M.lastOpts = o; const rs = o.restore;
    const typeId = rs ? rs.type : (o.type || 'a320');
    document.getElementById('menu').style.display = 'none'; document.getElementById('loading').style.display = 'flex';
    const load = (p, t) => { document.querySelector('#loadbar i').style.width = Math.round(p * 100) + '%'; document.querySelector('#loadtxt').textContent = t; return new Promise(r => setTimeout(r, 15)); };
    await load(0.05, 'Preparing aircraft…');
    M.setAircraft(typeId, o.livery);
    const f = S.fdm, t = f.t, A = FS.AP, Sys = FS.Sys;
    FS.Replay.buf = []; FS.Replay.active = false; FS.Score.pending = null; FS.Score.last = null;
    // weather & time
    if (rs) { Object.assign(FS.Atmo.wx, rs.wx); FS.Weather.apply(rs.wx.preset, rs.wx); FS.Sky.setTime(rs.hour); }
    else { FS.Weather.apply(o.weather || 'fewclouds', o.custom); FS.Sky.setTime(o.hour !== undefined ? o.hour : 11); }
    FS.Displays.efis.qnh = Math.round(FS.Atmo.wx.qnh); FS.Displays.efis.baroStd = false;
    S.utc = FS.Sky.hour * 3600;
    // payload & fuel
    if (o.pax != null) f.payload = o.pax * t.paxMass + (o.cargo || 0); if (o.fuel != null) f.fuel = o.fuel;
    f.mass = t.oew + f.payload + f.fuel; f.computeInertia();
    // flight plan
    const dep = FS.Airports.byIcao[o.dep || o.airport || 'EGHF'], arr = FS.Airports.byIcao[o.arr || o.airport || 'EGKB'] || dep;
    const fp = FS.Nav.fp;
    A.reset(); FS.Panels.perf = { v1: 0, vr: 0, v2: 0 }; A.navTuned = { nav1: null, nav2: null, ils: null };
    if (rs) {
      fp.origin = FS.Airports.byIcao[rs.fp.origin]; fp.dest = FS.Airports.byIcao[rs.fp.dest]; fp.legs = rs.fp.legs; fp.active = rs.fp.active; fp.crzFL = rs.fp.crzFL;
      fp.depEnd = fp.origin && FS.Airports.findEnd(fp.origin.icao, rs.fp.dep); fp.arrEnd = fp.dest && FS.Airports.findEnd(fp.dest.icao, rs.fp.arr);
    } else {
      fp.build(dep, arr, (o.route || []).map(id => FS.Nav.find(id)).filter(Boolean));
      fp.crzFL = o.crzFL || t.crzFL; fp.flightNo = 'HRL' + (100 + Math.floor(Math.random() * 899));
    }
    A.navTuned.ils = fp.arrEnd && fp.arrEnd.ils ? fp.arrEnd : null;
    const pos = o.pos || 'gate';
    const running = pos !== 'cold';
    Sys.reset(pos === 'cold'); f.parkBrake = true;
    const startEngines = () => { for (const e of f.engines) { e.state = 'running'; e.master = true; e.n2 = 59.5; e.n1 = t.eng.idleN1; e.egt = 420; e.oilP = 60; } Sys.hyd = { g: 3000, b: 3000, y: 3000 }; Sys.extPwr = false; Sys.extAvail = false; Sys.doorsOpen = 0; Sys.lights.beacon = true; Sys.lights.nav = true; Sys.lights.logo = true; Sys.signs.belts = true; Sys.irsAlign = 1; };
    A.fcu.alt = 5000; A.fcu.spd = 250;
    if (rs) {
      f.load(rs.fdm); Sys.load(rs.sys); A.load(rs.ap); FS.ATC.phase = rs.atc; f.mode = rs.fdm.mode;
    } else if (pos === 'cold' || pos === 'gate') {
      const st = dep.stands[Math.floor(Math.random() * dep.stands.length)];
      f.placeOnGround(st.x, st.z, st.hdgOut);
      if (running) { startEngines(); Sys.lights.taxi = 'OFF'; f.flapLever = 0; }
      FS.ATC.reset('parked');
    } else if (pos === 'runway') {
      const e = fp.depEnd; const d = U.dirOf(e.hdg); f.placeOnGround(e.thrX + d.x * 45, e.thrZ + d.z * 45, e.hdg);
      startEngines(); f.flapLever = 1; f.spoilersArmed = true; f.autobrake = 3; Sys.lights.strobe = 'ON'; Sys.lights.landing = true; Sys.lights.taxi = 'TO'; FS.Panels.rmp.mode = 'TA/RA';
      FS.ATC.reset('takeoff'); FS.Displays.efis.mode = 'ARC';
      f.parkBrake = true;
    } else if (pos === 'final' || pos === 'air') {
      startEngines(); Sys.lights.strobe = 'ON'; Sys.lights.landing = pos === 'final';
      if (pos === 'final') {
        const e = fp.arrEnd; const d = U.dirOf(e.hdg); const dist = (o.dist || 10) * U.NM;
        f.flapLever = 3; f.gearLever = true;
        const sp = FS.Types.speeds(t, f.mass); const alt = e.elev + (dist + 300) * Math.tan(3 * U.DEG) + 2;
        f.placeInAir(e.thrX - d.x * dist, alt, e.thrZ - d.z * dist, e.hdg, sp.vapp + 12, -3);
        f.gearLever = true; f.gearPos = 1; f.lever = [0.45, 0.45];
        A.phase = 'approach'; A.fcu.alt = Math.round((e.elev / U.FT + 3000) / 100) * 100; A.fcu.spdManaged = true; FS.Displays.efis.ls = true; FS.Displays.efis.mode = 'ROSE ILS'; FS.Displays.efis.range = 20;
        fp.active = Math.max(1, fp.legs.length - 1);
        FS.ATC.reset('landing'); f.autobrake = 0;
        // trim thrust for approach
        const atm = FS.Atmo.state(alt); const n1 = t.id === 'a320' ? 52 : 50; f.engines.forEach(en => en.n1 = n1); f.n1Cmd = [n1, n1];
        A.athr = true; f.lever = [0.70, 0.70];
      } else {
        const altM = (o.alt || 5000) * U.FT; f.flapLever = 0;
        f.placeInAir(dep.x, altM + dep.elev, dep.z, (dep.hdg + 90) % 360, o.ias || 250, 0); A.fcu.alt = Math.round((altM + dep.elev) / U.FT / 100) * 100; A.phase = 'climb';
        f.engines.forEach(en => en.n1 = 68); A.athr = true; f.lever = [0.70, 0.70]; A.fcu.spdManaged = false; A.fcu.spd = o.ias || 250;
        FS.ATC.reset('enroute');
      }
      f.parkBrake = false; Sys.extAvail = false;
    } else if (pos === 'cruise') {
      startEngines(); f.parkBrake = false;
      // place 35% along the route
      const total = fp.routeNm() * U.NM; let target = total * 0.35, i = 1;
      for (; i < fp.legs.length; i++) { const a = fp.legs[i - 1], b = fp.legs[i]; const L = Math.hypot(b.x - a.x, b.z - a.z); if (target <= L) break; target -= L; }
      i = Math.min(i, fp.legs.length - 1); const a = fp.legs[i - 1], b = fp.legs[i]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const k = U.clamp(target / L, 0, 1);
      const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k; const hdg = U.hdgOf(b.x - a.x, b.z - a.z);
      const altM = Math.min(fp.crzFL, Math.max(120, Math.round(total / U.NM * 0.9))) * 100 * U.FT;
      const atm = FS.Atmo.state(altM); const ias = Math.min(f.casFromTas(t.cruiseMach * atm.a, atm) / U.KT, 300);
      f.flapLever = 0; f.placeInAir(x, altM, z, hdg, ias, 0); fp.active = i;
      A.fcu.alt = Math.round(altM / U.FT / 100) * 100; A.ap1 = true; A.athr = true; A.lat = 'NAV'; A.vert = 'ALT'; A.phase = 'cruise'; A.fcu.hdgDashed = true; f.lever = [0.70, 0.70];
      f.engines.forEach(en => en.n1 = t.id === 'a320' ? 80 : 85); FS.Displays.efis.baroStd = true; Sys.lights.landing = false; Sys.lights.strobe = 'AUTO';
      FS.ATC.reset('enroute'); FS.Displays.efis.range = t.ndRange;
    }
    if (!rs) { A.flexTemp = 0; }
    if (o.lesson === 'takeoff') { f.flapLever = 0; f.spoilersArmed = false; f.autobrake = 3; f.parkBrake = true; }
    // assists
    const as = o.assists || 'medium';
    S.assists = { crash: as !== 'easy', unlimitedFuel: as === 'easy', hints: as !== 'real', autoGear: false, fastStart: as !== 'real' };
    M.applyAssists();
    FS.Panels.mcduState.page = pos === 'cold' ? 'INIT' : 'F-PLN'; FS.Panels.mcduState.sp = ''; FS.Panels.mcduState.focus = false;
    // camera & world preload
    FS.Camera.setMode(pos === 'cruise' ? 'chase' : 'cockpit'); FS.Camera.yaw = 0; FS.Camera.pitch = -12;
    const cpos = f.pos.clone();
    for (let i = 0; i < 40; i++) { FS.Terrain.update(cpos, 80, false); if (!FS.Terrain.pending()) break; await load(0.15 + Math.min(0.75, i / 25), 'Loading scenery… ' + FS.Terrain.stats.built + ' terrain tiles'); }
    FS.World.clearScenery(); for (let i = 0; i < 6; i++) FS.World.updateScenery(cpos, 40);
    // place again (terrain ready) for ground starts
    if (!rs && (pos === 'cold' || pos === 'gate' || pos === 'runway')) { const h = f.pos.clone(); f.placeOnGround(h.x, h.z, f.o.hdg || f.euler().hdg); f.parkBrake = true; if (pos === 'runway') { } }
    FS.Traffic.setup(); FS.School.active && FS.School.active.id !== o.lesson && FS.School.stop();
    if (!o.lesson) FS.School.stop(); else { FS.School.active = FS.School.lessons.find(l => l.id === o.lesson); FS.School.step = 0; }
    document.getElementById('loading').style.display = 'none'; document.getElementById('flightui').style.display = 'block'; document.getElementById('crash').style.display = 'none';
    FS.UI.buildFlightUI(); FS.UI.lesson(FS.School.active, 0);
    S.running = true; S.paused = false; S.rate = 1; S.crashShown = false;
    // a few physics steps to settle
    for (let i = 0; i < 60; i++) { FS.AP.update(1 / 120); f.step(1 / 120, env()); }
    for (let i = 0; i < 8; i++) FS.Sys.update(0.25); FS.Sys.clearMaster(); FS.Sys._prevIds = FS.Sys.warnings.map(w => w.id);
    if (pos === 'cruise' || pos === 'final' || pos === 'air') { /* keep */ }
    S.msg(`${t.name} · ${dep.icao}${arr && arr !== dep ? ' → ' + arr.icao : ''} · ${FS.Weather.presets[FS.Atmo.wx.preset] ? FS.Weather.presets[FS.Atmo.wx.preset].label : ''}. Press F9 for help.`);
  };
  M.applyAssists = function () { const f = S.fdm, a = S.assists; f.crashEnabled = !!a.crash; f.unlimitedFuel = !!a.unlimitedFuel; FS.Sys.startSpeedup = a.fastStart ? 3 : 1; };
  function env() { const Sys = FS.Sys; return { sys: Sys, hyd: { g: Sys.hyd.g > 1500, b: Sys.hyd.b > 1500, y: Sys.hyd.y > 1500 }, apuFF: Sys.ffApu(), gravityExt: Sys.gravityExt }; }
  M.env = env;
  // ---------------- co-pilot automation (assist) ----------------
  function copilot() {
    const f = S.fdm, o = f.o, A = FS.AP, sp = A.speeds; if (!sp || !S.assists.autoGear) return;
    const raFt = o.ra / U.FT;
    if (!o.onGround && o.vs > 2 && raFt > 80 && f.gearLever && A.phase !== 'approach') f.gearLever = false;
    if (A.phase === 'approach' && raFt < 2000 && !f.gearLever) f.gearLever = true;
    if ((A.phase === 'climb' || A.phase === 'takeoff') && raFt > 400) { if (f.flapLever >= 2 && o.ias > sp.F) f.flapLever = 1; if (f.flapLever === 1 && o.ias > sp.S) f.flapLever = 0; }
    if (A.phase === 'approach' && f.flapLever < 4) { const nextConf = f.flapLever + 1 === 1 ? 1 : f.flapLever + 2; if (o.ias < f.t.vfe[Math.min(5, nextConf)] - 4) f.flapLever++; }
  }
  // ---------------- input wiring ----------------
  function wireInput(canvas) {
    window.addEventListener('keydown', FS.Input.onKeyDown); window.addEventListener('keyup', FS.Input.onKeyUp);
    let drag = null;
    const ndc = (e) => new THREE.Vector2(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      FS.Audio.init();
      if (FS.Camera.mode === 'cockpit' && S.running) {
        const hit = FS.Cockpit.pick(ndc(e), camera);
        if (hit && FS.Panels.hit(hit.panel, hit.x, hit.y, e.button)) { FS.Panels.mcduState.focus = hit.panel === FS.Panels.mcdu ? FS.Panels.mcduState.focus : false; return; }
        if (hit && hit.panel !== FS.Panels.mcdu) FS.Panels.mcduState.focus = false;
      }
      drag = { x: e.clientX, y: e.clientY, b: e.button };
    });
    window.addEventListener('mousemove', (e) => {
      FS.Input.mx = (e.clientX / window.innerWidth) * 2 - 1; FS.Input.my = (e.clientY / window.innerHeight) * 2 - 1;
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (drag.b === 2 || FS.Camera.mode !== 'cockpit' || !FS.Input.mouseStick) FS.Camera.drag(dx, dy); }
      if (FS.Camera.mode === 'cockpit' && S.running && !drag) { const hit = FS.Cockpit.pick(ndc(e), camera); canvas.style.cursor = hit && hit.panel.regions.some(r => hit.x >= r.x && hit.x <= r.x + r.w && hit.y >= r.y && hit.y <= r.y + r.h) ? 'pointer' : ''; }
    });
    window.addEventListener('mouseup', () => drag = null);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (FS.Camera.mode === 'cockpit' && S.running) { const hit = FS.Cockpit.pick(ndc(e), camera); if (hit && FS.Panels.hit(hit.panel, hit.x, hit.y, 0, e.deltaY < 0 ? 1 : -1)) return; }
      FS.Camera.zoom(e.deltaY > 0 ? 4 : -4);
    }, { passive: false });
    // touch controls
    const tz = document.getElementById('touch');
    if ('ontouchstart' in window) {
      tz.style.display = 'block';
      const stick = document.getElementById('tstick'), knob = stick.querySelector('i'), thr = document.getElementById('tthr');
      const sMove = (e) => { const r = stick.getBoundingClientRect(); const tch = [...e.targetTouches][0]; const x = U.clamp((tch.clientX - r.left) / r.width * 2 - 1, -1, 1), y = U.clamp((tch.clientY - r.top) / r.height * 2 - 1, -1, 1); FS.Input.touch = Object.assign(FS.Input.touch, { active: true, x, y }); knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; e.preventDefault(); };
      stick.addEventListener('touchstart', sMove, { passive: false }); stick.addEventListener('touchmove', sMove, { passive: false });
      stick.addEventListener('touchend', () => { FS.Input.touch.active = false; knob.style.transform = ''; });
      thr.addEventListener('input', () => { const v = +thr.value / 100; S.fdm.lever = [v, v]; });
      document.getElementById('tbrk').addEventListener('touchstart', () => FS.Input.touch.brake = true); document.getElementById('tbrk').addEventListener('touchend', () => FS.Input.touch.brake = false);
      document.getElementById('tgear').addEventListener('click', () => FS.Input.action('gear'));
      document.getElementById('tflu').addEventListener('click', () => FS.Input.action('flapsUp')); document.getElementById('tfld').addEventListener('click', () => FS.Input.action('flapsDown'));
      document.getElementById('tcam').addEventListener('click', () => FS.Input.action('camToggle'));
      let td = null; canvas.addEventListener('touchstart', (e) => { const t0 = e.touches[0]; td = { x: t0.clientX, y: t0.clientY }; }, { passive: true }); canvas.addEventListener('touchmove', (e) => { if (!td) return; const t0 = e.touches[0]; FS.Camera.drag(t0.clientX - td.x, t0.clientY - td.y); td = { x: t0.clientX, y: t0.clientY }; }, { passive: true });
    }
  }
  // ---------------- main loop ----------------
  const _tmpV = new THREE.Vector3();
  function loop() {
    requestAnimationFrame(loop);
    const now = performance.now(); let dt = (now - clock.last) / 1000; clock.last = now; dt = Math.min(dt, 0.1);
    fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { const fe = document.getElementById('fps'); if (fe) fe.textContent = Math.round(fpsN / fpsAcc) + ' fps · ' + FS.Terrain.stats.meshes + ' tiles'; fpsAcc = 0; fpsN = 0; }
    const f = S.fdm; if (!f) return;
    let simDt = 0;
    if (S.running && !S.paused && !FS.Replay.active) {
      FS.Input.update(dt);
      simDt = dt * S.rate;
      const h = 1 / 120; let n = Math.min(Math.ceil(simDt / h), 32); const hh = simDt / Math.max(1, n);
      const E = env();
      for (let i = 0; i < n; i++) { FS.AP.update(hh); f.step(hh, E); }
      FS.Sys.update(simDt); FS.ATC.update(simDt); FS.Traffic.enabled && FS.Traffic.update(simDt); FS.Score.update(); FS.School.update(simDt); FS.Replay.record(simDt); copilot();
      S.utc = (S.utc + simDt) % 86400;
      if (f.crash && !S.crashShown) { S.crashShown = true; S.paused = true; FS.Audio.touchdown(1); FS.UI.showCrash(f.crash); FS.Sys.masterWarn = false; FS.Audio.crc(false); }
      // touchdown sound
      if (f.o.onGround && !M._wasOnG && f.o.lastTouch && f.time - f.o.lastTouch.time < 0.2) FS.Audio.touchdown(U.clamp(-f.o.tdVs / 500, 0.15, 1));
      M._wasOnG = f.o.onGround;
    } else if (!S.running) {
      // menu: idle aircraft, slow orbit
      FS.Camera.orbitYaw += dt * 4; FS.Sky.update(0, camera.position, f.pos, FS.Atmo.wx, 0, false);
    }
    if (FS.Replay.active) FS.Replay.frame(dt);
    S.powered = FS.Sys.acPowered() || (!S.running);
    // visuals
    model.position.copy(f.pos); model.quaternion.copy(f.quat);
    FS.Model.animate(model, { flapPos: f.flapPos, gearPos: f.gearPos, da: f.da, de: f.de, dr: f.dr, spoilers: f.spoilers, rollSpoiler: f.rollSpoiler, n1: [f.engines[0].n1, f.engines[1].n1], nws: f.nwsAngle || 0, lights: S.running ? S.lights : { nav: true, beacon: false, logo: true } }, dt, f.time + now / 1000 * (S.running ? 0 : 1), FS.Sky.night);
    const inCk = FS.Camera.mode === 'cockpit' && S.running;
    for (const ch of model.children) if (ch !== M.cockpitGrp) ch.visible = !inCk;
    FS.Cockpit.update(S, dt, inCk);
    if (cockpitLight) cockpitLight.intensity = inCk ? FS.Sky.night * 1.6 + 0.15 : 0;
    FS.Camera.update(dt, f, model, M.cockpitGrp);
    const cam = camera.position;
    if (S.running) FS.Sky.update(simDt, cam, f.pos, FS.Atmo.wx, FS.Clouds.inCloud, FS.Clouds.aboveOvercast);
    FS.Clouds.update(dt, cam, f.time + now / 1000, FS.Sky, FS.Atmo.wx);
    FS.Weather.update(dt, cam, FS.Camera.mode === 'cockpit' || FS.Camera.mode === 'chase' ? f.vel : null, inCk, f.time, f.o.agl);
    FS.Airports.update(cam, FS.Sky.night * 0.92 + 0.08 + (FS.Atmo.wx.visKm < 3 ? 0.3 : 0), now / 1000, f.o.wind);
    FS.World.update(cam, FS.Sky.night, now / 1000);
    FS.Terrain.update(cam, S.running ? 5 : 2, false);
    FS.World.updateScenery(cam, 1);
    FS.World.water.position.set(Math.round(cam.x / 1000) * 1000, 0, Math.round(cam.z / 1000) * 1000);
    if (FS.World.townLights) FS.World.townLights.material = FS.Airports.lightMat;
    // audio
    FS.Audio.update(dt, { cockpit: inCk, engines: f.engines, ias: f.o.ias, onGround: f.o.onGround, gs: f.o.gsKt, apuN: FS.Sys.apuN, rain: (FS.Atmo.wx.precip === 'rain' || FS.Atmo.wx.precip === 'storm') && cam.y < FS.Atmo.wx.cloudBase + 300 ? FS.Atmo.wx.precip : null, gearDown: f.gearPos > 0.5, spoilers: f.spoilers, heavy: f.t.id === 'a350', extAtten: U.clamp(120 / Math.max(30, cam.distanceTo(f.pos)), 0.05, 1), behind: false, front: false });
    // displays
    dispT -= dt;
    const needDisp = S.running && (inCk || FS.UI.isOpen('instr') || FS.UI.isOpen('panels') || FS.UI.isOpen('fcu'));
    if (needDisp && dispT <= 0) {
      dispT = 1 / 20;
      const st = { fdm: f, ap: FS.AP, sys: FS.Sys, fp: FS.Nav.fp, powered: S.powered, ilsEnd: FS.AP.ilsEnd(), vls: FS.AP.vls, vmax: FS.AP.vmax, speeds: FS.AP.speeds, dispAlt: FS.Displays.efis.baroStd ? FS.Atmo.pressureAlt(f.pos.y) / U.FT : f.pos.y / U.FT + (FS.Atmo.wx.qnh - FS.Displays.efis.qnh) * 27, traffic: FS.Panels.rmp.mode === 'TA/RA' || true ? FS.Traffic.tcas() : [], utc: S.utc, levers: f.lever, terrOnNd: S.terrOnNd };
      FS.Displays.drawPFD(st); FS.Displays.drawND(st); FS.Displays.drawEWD(st); FS.Displays.drawSD(st);
      FS.Panels.drawFCU(); FS.Panels.drawMCDU(); FS.Panels.drawOVH(); FS.Panels.drawPED(); FS.Panels.drawCTR();
      FS.Cockpit.needsTex();
    }
    hudT -= dt; if (S.running && hudT <= 0) { hudT = 0.12; FS.UI.updateHud(); }
    renderer.render(scene, camera);
  }
  return M;
})();
window.addEventListener('load', () => FS.Main.init().catch(e => { console.error(e); const t = document.getElementById('loadtxt'); if (t) t.textContent = 'Error: ' + e.message; }));

// ===== User interface: main menu, toolbar, floating windows, HUD =====
FS.UI = (function () {
  const U = FS.U;
  const UI = { windows: {}, hudOn: true };
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, attrs, html) => { const e = document.createElement(tag); if (attrs) for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); } if (html !== undefined) e.innerHTML = html; return e; };
  UI.el = el;
  // ---------------- options for a new flight ----------------
  UI.opt = { type: 'a320', livery: 'harrowline', dep: 'EGHF', arr: 'EGKB', pos: 'gate', hour: 11, weather: 'fewclouds', assists: 'medium', pax: null, cargo: null, fuel: null, route: [], depEnd: null, arrEnd: null, crzFL: null, custom: {} };
  try { Object.assign(UI.opt, JSON.parse(localStorage.getItem('fs_lastopt') || '{}')); UI.opt.route = UI.opt.route || []; } catch (e) { }
  // ---------------- main menu ----------------
  UI.buildMenu = function () {
    const m = $('#menu'); m.innerHTML = '';
    const side = el('div', { class: 'mside' });
    side.appendChild(el('div', { class: 'brand' }, '<div class="logo">✈</div><div><b>SKYDECK</b><span>Flight Simulator</span></div>'));
    const pages = [['free', 'Free flight'], ['school', 'Flight school'], ['challenge', 'Landing challenges'], ['logbook', 'Logbook'], ['load', 'Load flight'], ['settings', 'Settings'], ['controls', 'Controls'], ['about', 'About']];
    const content = el('div', { class: 'mcontent' });
    pages.forEach(([id, n]) => side.appendChild(el('button', { class: 'mnav', 'data-p': id, onclick: () => show(id) }, n)));
    m.append(side, content);
    function show(id) { side.querySelectorAll('.mnav').forEach(b => b.classList.toggle('on', b.dataset.p === id)); content.innerHTML = ''; ({ free: pageFree, school: pageSchool, challenge: pageChallenge, logbook: pageLog, load: pageLoad, settings: pageSettings, controls: pageControls, about: pageAbout })[id](content); }
    show('free');
  };
  function apOptions(sel) { return FS.Airports.list.map(a => `<option value="${a.icao}" ${a.icao === sel ? 'selected' : ''}>${a.icao} — ${a.name}</option>`).join(''); }
  function pageFree(c) {
    const o = UI.opt; const T = FS.Types.list;
    c.appendChild(el('h1', null, 'Free flight'));
    // aircraft cards
    const ac = el('div', { class: 'cards' });
    for (const id of ['a320', 'a350']) {
      const t = T[id]; const card = el('div', { class: 'card ' + (o.type === id ? 'sel' : ''), onclick: () => { o.type = id; o.pax = o.cargo = o.fuel = null; pageRefresh(); } });
      card.innerHTML = `<div class="cimg ${id}"></div><h3>${t.maker} ${t.name}</h3><p>${t.desc}</p><table class="spec"><tr><td>Wingspan</td><td>${t.b.toFixed(1)} m</td></tr><tr><td>Max takeoff weight</td><td>${(t.mtow / 1000).toFixed(0)} t</td></tr><tr><td>Engines</td><td>2 × ${t.eng.name}</td></tr><tr><td>Cruise</td><td>Mach ${t.cruiseMach}</td></tr></table>`;
      ac.appendChild(card);
    }
    c.appendChild(ac);
    const grid = el('div', { class: 'formgrid' });
    grid.innerHTML = `
      <label>Livery<select id="o_liv">${Object.entries(FS.Model.LIVERIES).map(([k, v]) => `<option value="${k}" ${k === o.livery ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <label>Departure<select id="o_dep">${apOptions(o.dep)}</select></label>
      <label>Start position<select id="o_pos">
        <option value="cold">At the gate — cold & dark</option><option value="gate">At the gate — engines running</option><option value="runway">On the runway — ready for takeoff</option>
        <option value="final">On final approach — 10 NM</option><option value="cruise">In flight — cruise</option></select></label>
      <label>Destination<select id="o_arr">${apOptions(o.arr)}</select></label>
      <label>Time of day <span id="o_hv"></span><input id="o_hour" type="range" min="0" max="23.75" step="0.25" value="${o.hour}"></label>
      <label>Weather<select id="o_wx">${Object.entries(FS.Weather.presets).map(([k, v]) => `<option value="${k}" ${k === o.weather ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label>Assistance<select id="o_as"><option value="easy">Easy — crash off, auto-start, co-pilot hints</option><option value="medium">Medium — hints, crash on</option><option value="real">True to life</option></select></label>
      <label>Cruise flight level<input id="o_fl" type="number" min="100" max="430" step="10" value="${o.crzFL || T[o.type].crzFL}"></label>`;
    c.appendChild(grid);
    $('#o_pos', grid).value = o.pos; $('#o_as', grid).value = o.assists;
    const hv = $('#o_hv', grid); const fmtH = (h) => U.pad(Math.floor(h), 2) + ':' + U.pad(Math.round((h % 1) * 60), 2); hv.textContent = fmtH(o.hour);
    grid.addEventListener('input', () => { o.livery = $('#o_liv', grid).value; o.dep = $('#o_dep', grid).value; o.arr = $('#o_arr', grid).value; o.pos = $('#o_pos', grid).value; o.hour = +$('#o_hour', grid).value; o.weather = $('#o_wx', grid).value; o.assists = $('#o_as', grid).value; o.crzFL = +$('#o_fl', grid).value; hv.textContent = fmtH(o.hour); updateRoute(); });
    grid.addEventListener('change', () => { if (this) { } o.depEnd = null; o.arrEnd = null; o.route = o.route || []; updateRoute(); });
    // payload & fuel
    const t = T[o.type]; if (o.pax == null) o.pax = t.defaultPax; if (o.cargo == null) o.cargo = t.defaultCargo; if (o.fuel == null) o.fuel = t.defaultFuel;
    const pf = el('div', { class: 'formgrid' });
    pf.innerHTML = `<label>Passengers <b id="o_pv">${o.pax}</b><input id="o_pax" type="range" min="0" max="${t.pax}" value="${o.pax}"></label>
      <label>Cargo <b id="o_cv">${o.cargo} kg</b><input id="o_cargo" type="range" min="0" max="${t.id === 'a320' ? 6000 : 30000}" step="100" value="${o.cargo}"></label>
      <label>Fuel <b id="o_fv">${o.fuel} kg</b><input id="o_fuel" type="range" min="${t.id === 'a320' ? 2000 : 10000}" max="${t.maxFuel}" step="100" value="${o.fuel}"></label>
      <div id="o_wt" class="wt"></div>`;
    c.appendChild(pf);
    const updW = () => { o.pax = +$('#o_pax', pf).value; o.cargo = +$('#o_cargo', pf).value; o.fuel = +$('#o_fuel', pf).value; $('#o_pv', pf).textContent = o.pax; $('#o_cv', pf).textContent = o.cargo + ' kg'; $('#o_fv', pf).textContent = o.fuel + ' kg'; const tow = t.oew + o.pax * t.paxMass + o.cargo + o.fuel; const sp = FS.Types.speeds(t, tow); $('#o_wt', pf).innerHTML = `Takeoff weight <b class="${tow > t.mtow ? 'bad' : ''}">${(tow / 1000).toFixed(1)} t</b> (max ${(t.mtow / 1000)} t) · V1 ${sp.v1} · VR ${sp.vr} · V2 ${sp.v2} kt`; };
    pf.addEventListener('input', updW); updW();
    // route + map
    const rt = el('div', { class: 'route' });
    rt.innerHTML = `<div class="rhead"><h2>Route</h2><span id="o_rinfo"></span><button class="btn small" id="o_clr">Clear waypoints</button></div><p class="hint">Click navaids or fixes on the map to add them to the route; right-click removes the last one. Departure and arrival runways are chosen for the wind.</p>`;
    const cv = el('canvas', { class: 'mapc', width: 900, height: 460 }); rt.appendChild(cv); c.appendChild(rt);
    const fpPrev = new FS.Nav.FlightPlan();
    const mv = new FS.MapView(cv, { fp: () => fpPrev, onClick: (n, w, btn) => { if (btn === 2) { o.route.pop(); } else if (n && n.type !== 'APT') o.route.push(n.id); else if (n && n.type === 'APT') { o.arr = n.id; $('#o_arr', grid).value = n.id; } updateRoute(); } });
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); o.route.pop(); updateRoute(); });
    mv.fit();
    $('#o_clr', rt).onclick = () => { o.route = []; updateRoute(); };
    function updateRoute() {
      FS.Atmo.wx.windDir = FS.Weather.presets[o.weather].windDir; FS.Atmo.wx.windKt = FS.Weather.presets[o.weather].windKt;
      const dep = FS.Airports.byIcao[o.dep], arr = FS.Airports.byIcao[o.arr];
      fpPrev.build(dep, arr, o.route.map(id => FS.Nav.find(id)).filter(Boolean));
      const nm = fpPrev.routeNm(); const tt = FS.Types.list[o.type]; const gs = tt.id === 'a320' ? 420 : 470; const h = nm / gs + 0.3; const burn = (tt.id === 'a320' ? 2500 : 7200) * h + (tt.id === 'a320' ? 1800 : 6000);
      $('#o_rinfo', rt).innerHTML = `${o.dep} ${fpPrev.depEnd.id} → ${o.route.join(' ') || 'DCT'} → ${o.arr} ILS ${fpPrev.arrEnd.id} · <b>${Math.round(nm)} NM</b> · ~${Math.floor(h)}h${U.pad(Math.round((h % 1) * 60), 2)} · trip fuel ~${(burn / 1000).toFixed(1)} t`;
      mv.draw();
    }
    updateRoute();
    const go = el('div', { class: 'gobar' }); go.appendChild(el('button', { class: 'btn fly', onclick: () => { localStorage.setItem('fs_lastopt', JSON.stringify(o)); FS.Main.startFlight(Object.assign({}, o)); } }, 'FLY ▸'));
    c.appendChild(go);
    function pageRefresh() { c.innerHTML = ''; pageFree(c); }
  }
  function pageSchool(c) {
    c.appendChild(el('h1', null, 'Flight school'));
    c.appendChild(el('p', { class: 'hint' }, 'Short interactive lessons. Instructions appear at the top of the screen and tick off automatically as you complete each step.'));
    const list = el('div', { class: 'cards' });
    for (const l of FS.School.lessons) { const card = el('div', { class: 'card lesson' }); card.innerHTML = `<h3>${l.name}</h3><p>${l.desc}</p>`; card.appendChild(el('button', { class: 'btn', onclick: () => FS.School.start(l.id) }, 'Start lesson')); list.appendChild(card); }
    c.appendChild(list);
  }
  function pageChallenge(c) {
    c.appendChild(el('h1', null, 'Landing challenges'));
    c.appendChild(el('p', { class: 'hint' }, 'You start on a 6 NM final. Land as smoothly and as close to the touchdown zone as you can; you get a score and grade.'));
    const ch = [
      ['Harrowfield 27R — calm evening', 'EGHF', 'a320', 'clear', 18.6],
      ['Kingsbay — gusty crosswind', 'EGKB', 'a320', 'scattered', 13, { windKt: 24, gustKt: 12, windDir: 170 }],
      ['Highmoor — mountain valley at dusk', 'EGHM', 'a350', 'fewclouds', 16.5],
      ['Westcliff — low cloud and rain', 'EGWC', 'a320', 'rain', 10],
      ['Northgate — snow', 'EGNG', 'a350', 'snow', 12],
      ['Ashford Vale — night', 'EGAV', 'a320', 'clear', 22],
      ['Harrowfield — thunderstorm', 'EGHF', 'a350', 'storm', 15],
    ];
    const list = el('div', { class: 'cards' });
    for (const [n, ap, type, wx, hr, cust] of ch) { const card = el('div', { class: 'card lesson' }); card.innerHTML = `<h3>${n}</h3><p>${FS.Types.list[type].name} · ${FS.Weather.presets[wx].label}</p>`; card.appendChild(el('button', { class: 'btn', onclick: () => FS.Main.startFlight({ type, dep: ap, arr: ap, pos: 'final', dist: 6, weather: wx, hour: hr, custom: cust, assists: 'medium', challenge: true }) }, 'Fly')); list.appendChild(card); }
    c.appendChild(list);
  }
  function pageLog(c) {
    c.appendChild(el('h1', null, 'Logbook — recent landings'));
    const h = FS.Score.history; if (!h.length) { c.appendChild(el('p', { class: 'hint' }, 'No landings yet.')); return; }
    const t = el('table', { class: 'log' }); t.innerHTML = '<tr><th>Date</th><th>Aircraft</th><th>Airport</th><th>Runway</th><th>Rate</th><th>Centreline</th><th>From threshold</th><th>Score</th></tr>' + h.map(r => `<tr><td>${new Date(r.date).toLocaleString()}</td><td>${r.type}</td><td>${r.airport}</td><td>${r.runway}</td><td>${r.fpm} fpm</td><td>${r.centreline !== undefined ? r.centreline + ' m' : '-'}</td><td>${r.fromThr !== undefined ? r.fromThr + ' m' : '-'}</td><td><b>${r.grade}</b> ${r.score}</td></tr>`).join('');
    c.appendChild(t);
  }
  function pageLoad(c) {
    c.appendChild(el('h1', null, 'Load flight'));
    for (const s of FS.Save.slots()) { const row = el('div', { class: 'slot' }); row.innerHTML = s.name ? `<b>Slot ${s.slot}</b> ${s.name} · ${FS.Types.list[s.type].name} · ${new Date(s.date).toLocaleString()}` : `<b>Slot ${s.slot}</b> <i>empty</i>`; if (s.name) row.appendChild(el('button', { class: 'btn small', onclick: () => FS.Save.load(s.slot) }, 'Load')); c.appendChild(row); }
  }
  function pageAbout(c) {
    c.innerHTML = `<h1>About</h1><p>A browser flight simulator with a full 6-degree-of-freedom flight model, Airbus-style fly-by-wire with protections, an FMS, autopilot and autothrust, procedural terrain with six airports, dynamic weather, time of day and AI traffic — all in a single offline HTML file.</p>
    <p class="hint">Aircraft systems are simplified for a browser and are not real-world procedures. Do not use for real flight training. 3D rendering by three.js (MIT licence).</p>`;
  }
  // ---------------- settings ----------------
  UI.settings = { quality: 'high', fps: true, volume: 0.7, voice: true, atcVoice: true, gamepadMode: 'auto', invertPitch: false, mouseSens: 1, traffic: true, units: 'kt' };
  try { Object.assign(UI.settings, JSON.parse(localStorage.getItem('fs_settings') || '{}')); } catch (e) { }
  UI.saveSettings = function () { localStorage.setItem('fs_settings', JSON.stringify(UI.settings)); UI.applySettings(); };
  UI.applySettings = function () {
    const s = UI.settings; FS.Audio.setVolume(s.volume); FS.Audio.voice = s.voice; FS.Audio.atcVoice = s.atcVoice; FS.Input.gamepadMode = s.gamepadMode; FS.Input.invertPitch = s.invertPitch; FS.Input.sens = s.mouseSens; FS.Traffic.enabled = s.traffic;
    FS.Main && FS.Main.applyQuality(s.quality);
    const fps = $('#fps'); if (fps) fps.style.display = s.fps ? 'block' : 'none';
  };
  function pageSettings(c) {
    const s = UI.settings; c.appendChild(el('h1', null, 'Settings'));
    const g = el('div', { class: 'formgrid' });
    g.innerHTML = `<label>Graphics quality<select id="s_q"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></label>
      <label>Master volume<input id="s_v" type="range" min="0" max="1" step="0.05" value="${s.volume}"></label>
      <label class="chk"><input id="s_voice" type="checkbox" ${s.voice ? 'checked' : ''}> Synthetic voice callouts (GPWS, radio altitude)</label>
      <label class="chk"><input id="s_atc" type="checkbox" ${s.atcVoice ? 'checked' : ''}> Spoken ATC</label>
      <label class="chk"><input id="s_fps" type="checkbox" ${s.fps ? 'checked' : ''}> Show FPS counter</label>
      <label class="chk"><input id="s_tr" type="checkbox" ${s.traffic ? 'checked' : ''}> AI traffic</label>
      <label>Gamepad / joystick<select id="s_gp"><option value="auto">Auto-detect</option><option value="gamepad">Gamepad (Xbox layout)</option><option value="joystick">Joystick + throttle axis</option></select></label>
      <label class="chk"><input id="s_inv" type="checkbox" ${s.invertPitch ? 'checked' : ''}> Invert pitch axis</label>
      <label>Mouse sidestick sensitivity<input id="s_ms" type="range" min="0.4" max="2" step="0.1" value="${s.mouseSens}"></label>`;
    c.appendChild(g); $('#s_q', g).value = s.quality; $('#s_gp', g).value = s.gamepadMode;
    g.addEventListener('input', () => { s.quality = $('#s_q', g).value; s.volume = +$('#s_v', g).value; s.voice = $('#s_voice', g).checked; s.atcVoice = $('#s_atc', g).checked; s.fps = $('#s_fps', g).checked; s.traffic = $('#s_tr', g).checked; s.gamepadMode = $('#s_gp', g).value; s.invertPitch = $('#s_inv', g).checked; s.mouseSens = +$('#s_ms', g).value; UI.saveSettings(); });
    c.appendChild(el('p', { class: 'hint' }, 'Quality presets: Low turns off shadows and reduces terrain distance and trees; Ultra renders at full screen resolution with the longest terrain detail distance.'));
  }
  function pageControls(c) {
    c.appendChild(el('h1', null, 'Controls'));
    c.appendChild(el('p', { class: 'hint' }, 'Click a key box and press the new key (Esc cancels). Mouse: right-drag to look around, wheel to zoom; in the cockpit scroll over a knob to turn it, left-click to push and right-click to pull. Press U for mouse sidestick mode.'));
    const t = el('table', { class: 'binds' });
    const I = FS.Input;
    const render = () => { t.innerHTML = ''; for (const a in I.labels) { const tr = el('tr'); tr.appendChild(el('td', null, I.labels[a])); for (let k = 0; k < 2; k++) { const td = el('td'); const b = el('button', { class: 'key' }, (I.bind[a][k] || '—').replace('Key', '').replace('Digit', '').replace('Numpad', 'Num ')); b.onclick = () => { b.textContent = 'press a key…'; I.capture = (code) => { I.capture = null; if (code) { for (const x in I.bind) I.bind[x] = I.bind[x].filter(c2 => c2 !== code); I.bind[a][k] = code; I.save(); } render(); }; }; td.appendChild(b); tr.appendChild(td); } t.appendChild(tr); } };
    render(); c.appendChild(t);
    c.appendChild(el('button', { class: 'btn small', onclick: () => { I.bind = JSON.parse(JSON.stringify(I.defaults)); I.save(); render(); } }, 'Reset to defaults'));
  }
  // ---------------- in-flight: toolbar & windows ----------------
  UI.buildFlightUI = function () {
    const tb = $('#toolbar'); tb.innerHTML = '';
    const btns = [['menu', '☰', 'Pause menu (Esc)'], ['camera', '🎥', 'Cameras & cockpit views'], ['map', '🗺', 'Map & flight plan (M)'], ['atc', '📻', 'ATC (T)'], ['checklist', '✓', 'Checklists (K)'], ['panels', '🎛', 'Cockpit panels pop-up (J)'], ['fcu', 'FCU', 'Autopilot FCU (F)'], ['instr', 'PFD', 'Instruments in external views'], ['weather', '☁', 'Weather'], ['time', '☀', 'Time of day & sim rate'], ['failures', '⚠', 'Failures'], ['assists', '🛟', 'Assistance'], ['save', '💾', 'Save flight'], ['help', '?', 'Help & keys (F9)']];
    for (const [id, ic, tip] of btns) tb.appendChild(el('button', { class: 'tbtn', title: tip, onclick: () => UI.toggle(id) }, ic));
    UI.windows = {};
  };
  function win(id, title, w, build, opts) {
    let wd = UI.windows[id];
    if (!wd) {
      wd = el('div', { class: 'win', id: 'w_' + id }); wd.style.width = w + 'px';
      const hd = el('div', { class: 'whead' }, `<span>${title}</span>`); hd.appendChild(el('button', { class: 'wclose', onclick: () => UI.close(id) }, '×'));
      const body = el('div', { class: 'wbody' }); wd.append(hd, body); $('#wins').appendChild(wd);
      // drag
      let dr = null; hd.addEventListener('mousedown', (e) => { dr = { x: e.clientX - wd.offsetLeft, y: e.clientY - wd.offsetTop }; e.preventDefault(); });
      window.addEventListener('mousemove', (e) => { if (dr) { wd.style.left = (e.clientX - dr.x) + 'px'; wd.style.top = (e.clientY - dr.y) + 'px'; } }); window.addEventListener('mouseup', () => dr = null);
      const pos = (opts && opts.pos) || [80 + Object.keys(UI.windows).length * 24, 70 + Object.keys(UI.windows).length * 20];
      wd.style.left = pos[0] + 'px'; wd.style.top = pos[1] + 'px';
      wd.body = body; UI.windows[id] = wd; build(body, wd);
    }
    return wd;
  }
  UI.isOpen = (id) => UI.windows[id] && UI.windows[id].style.display !== 'none';
  UI.close = function (id) { const w = UI.windows[id]; if (w) w.style.display = 'none'; if (id === 'replay') { } };
  UI.anyModal = function () { return UI.isOpen('pausemenu'); };
  UI.toggle = function (id) {
    if (UI.isOpen(id)) { UI.close(id); if (id === 'pausemenu') FS.S.paused = UI._pm; return; }
    const W = window.innerWidth;
    const map = {
      menu: () => UI.toggle('pausemenu'),
      pausemenu: () => win('pausemenu', 'Paused', 320, (b) => { b.innerHTML = ''; [['Resume', () => UI.toggle('pausemenu')], ['Restart flight', () => { UI.close('pausemenu'); FS.Main.startFlight(FS.Main.lastOpts); }], ['Save flight', () => UI.toggle('save')], ['Settings', () => { UI.toggle('settings'); }], ['Exit to main menu', () => { UI.close('pausemenu'); FS.Main.toMenu(); }]].forEach(([n, f]) => b.appendChild(el('button', { class: 'btn block', onclick: f }, n))); }, { pos: [W / 2 - 160, 160] }),
      camera: () => win('camera', 'Cameras', 300, (b) => { b.innerHTML = '<h4>Cockpit views</h4>'; const g1 = el('div', { class: 'bgrid' }); for (const [k, n] of [['main', 'Main panel'], ['fcu', 'FCU'], ['ecam', 'ECAM'], ['overhead', 'Overhead'], ['pedestal', 'Pedestal'], ['mcdu', 'MCDU'], ['left', 'Left window'], ['right', 'Right window'], ['back', 'Look back']]) g1.appendChild(el('button', { class: 'btn small', onclick: () => FS.Camera.preset(k) }, n)); b.appendChild(g1); b.appendChild(el('h4', null, 'External')); const g2 = el('div', { class: 'bgrid' }); for (const k of FS.Camera.list) g2.appendChild(el('button', { class: 'btn small', onclick: () => FS.Camera.setMode(k) }, FS.Camera.names[k])); b.appendChild(g2); b.appendChild(el('p', { class: 'hint' }, 'C cockpit/external · V next camera · right-drag to look · wheel or = / − to zoom · Drone: W A S D, R/F up/down, hold Shift for speed.')); }),
      map: () => win('map', 'Map & flight plan', Math.min(980, W - 120), (b) => buildMapWin(b), { pos: [60, 60] }),
      atc: () => win('atc', 'ATC', 440, (b) => { b.innerHTML = '<div class="atclog" id="atclog"></div><div id="atcopts" class="atcopts"></div><label class="chk"><input type="checkbox" id="atcauto" checked> Auto-tune COM radio</label>'; $('#atcauto', b).onchange = (e) => FS.ATC.autoTune = e.target.checked; UI.atcUpdated(); }, { pos: [W - 470, 70] }),
      checklist: () => win('checklist', 'Checklists', 380, (b) => { b.innerHTML = '<select id="clsel"></select><div id="clitems"></div><div class="clnav"><button class="btn small" id="clprev">◂ Prev</button><button class="btn small" id="clnext">Next ▸</button></div>'; const sel = $('#clsel', b); FS.Checklist.lists.forEach((l, i) => sel.appendChild(el('option', { value: i }, l.name))); sel.onchange = () => { FS.Checklist.idx = +sel.value; }; $('#clprev', b).onclick = () => { FS.Checklist.idx = Math.max(0, FS.Checklist.idx - 1); sel.value = FS.Checklist.idx; }; $('#clnext', b).onclick = () => { FS.Checklist.idx = Math.min(FS.Checklist.lists.length - 1, FS.Checklist.idx + 1); sel.value = FS.Checklist.idx; }; }, { pos: [W - 410, 90] }),
      panels: () => win('panels', 'Cockpit panels', 860, (b) => { b.innerHTML = ''; const tabs = el('div', { class: 'tabs' }); const holder = el('div', { class: 'pholder' }); const show = (k) => { holder.innerHTML = ''; const p = FS.Panels[k]; attachPanel(holder, p, k === 'ovh' ? 640 : k === 'mcdu' ? 380 : 820); tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.k === k)); }; [['fcu', 'FCU / EFIS'], ['mcdu', 'MCDU'], ['ovh', 'Overhead'], ['ped', 'Pedestal'], ['ctr', 'Centre panel']].forEach(([k, n]) => tabs.appendChild(el('button', { class: 'btn small', 'data-k': k, onclick: () => show(k) }, n))); b.append(tabs, holder); show('mcdu'); }, { pos: [W / 2 - 430, 60] }),
      fcu: () => win('fcu', 'FCU / EFIS', 900, (b) => { attachPanel(b, FS.Panels.fcu, 880); }, { pos: [W / 2 - 450, 40] }),
      instr: () => win('instr', 'Instruments', 560, (b) => { const d = el('div', { class: 'instr' }); [FS.Displays.pfd.c, FS.Displays.nd.c].forEach(c => { const cv = el('canvas', { width: 512, height: 512 }); cv.style.width = '260px'; cv.dataset.src = c === FS.Displays.pfd.c ? 'pfd' : 'nd'; d.appendChild(cv); }); b.appendChild(d); UI._instr = d; }, { pos: [20, window.innerHeight - 340] }),
      weather: () => win('weather', 'Weather', 380, (b) => buildWeather(b)),
      time: () => win('time', 'Time & simulation', 340, (b) => buildTime(b)),
      failures: () => win('failures', 'Failures', 420, (b) => buildFailures(b)),
      assists: () => win('assists', 'Assistance', 360, (b) => buildAssists(b)),
      save: () => win('save', 'Save flight', 360, (b) => buildSave(b)),
      settings: () => win('settings', 'Settings', 520, (b) => { pageSettings(b); }),
      help: () => win('help', 'Help & keys', 520, (b) => buildHelp(b), { pos: [W / 2 - 260, 60] }),
      replay: () => win('replay', 'Instant replay', 520, (b) => { b.innerHTML = '<input type="range" id="rp_s" min="0" max="1000" value="0" style="width:100%"><div class="bgrid"><button class="btn small" id="rp_p">⏯ Play/Pause</button><button class="btn small" id="rp_x">x0.5 / x1 / x2</button><button class="btn small" id="rp_e">Exit replay</button></div>'; $('#rp_s', b).oninput = (e) => { const R = FS.Replay; R.idx = e.target.value / 1000 * (R.buf.length - 1); R.playing = false; }; $('#rp_p', b).onclick = () => { const R = FS.Replay; R.playing = !R.playing; if (R.idx >= R.buf.length - 1) R.idx = 0; }; $('#rp_x', b).onclick = () => { const R = FS.Replay; R.speed = R.speed === 1 ? 2 : R.speed === 2 ? 0.5 : 1; }; $('#rp_e', b).onclick = () => FS.Replay.stop(); }, { pos: [W / 2 - 260, window.innerHeight - 160] }),
      landing: () => win('landing', 'Landing report', 360, () => { }, { pos: [W / 2 - 180, 120] }),
    };
    if (!map[id]) return;
    const existed = !!UI.windows[id];
    map[id]();
    const w = UI.windows[id]; if (w) { w.style.display = 'block'; if (existed && id === 'map') UI._mapView && (UI._mapView.draw()); }
    if (id === 'pausemenu') { UI._pm = FS.S.paused; FS.S.paused = true; }
    if (id === 'atc') { FS.ATC.buildOptions(); UI.atcUpdated(); }
    if (id === 'weather' || id === 'time' || id === 'failures' || id === 'assists' || id === 'save') { const b = w.body; b.innerHTML = ''; ({ weather: buildWeather, time: buildTime, failures: buildFailures, assists: buildAssists, save: buildSave })[id](b); }
  };
  function attachPanel(holder, p, width) {
    const c = p.c; c.style.width = width + 'px'; c.style.height = (width * p.h / p.w) + 'px'; c.className = 'pcanvas'; holder.appendChild(c);
    const xy = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * p.w, (e.clientY - r.top) / r.height * p.h]; };
    if (!c._wired) {
      c._wired = true;
      c.addEventListener('mousedown', (e) => { const [x, y] = xy(e); FS.Panels.hit(p, x, y, e.button); e.preventDefault(); });
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('wheel', (e) => { const [x, y] = xy(e); if (FS.Panels.hit(p, x, y, 0, e.deltaY < 0 ? 1 : -1)) e.preventDefault(); }, { passive: false });
    }
  }
  function buildMapWin(b) {
    b.innerHTML = ''; const cv = el('canvas', { class: 'mapc', width: Math.min(940, window.innerWidth - 160), height: Math.min(560, window.innerHeight - 220) });
    const info = el('div', { class: 'rinfo' });
    const mv = new FS.MapView(cv, { fp: () => FS.Nav.fp, aircraft: () => { const f = FS.S.fdm; return f ? { x: f.pos.x, z: f.pos.z, hdg: f.o.hdg } : null; }, traffic: () => FS.Traffic.list, onClick: (n, w, btn) => {
      const fp = FS.Nav.fp; if (btn === 2) return;
      if (n && n.type !== 'APT') { fp.insert(Math.max(fp.active, fp.legs.length - 3), n); FS.S.msg(n.id + ' inserted before the approach'); }
      else if (n && n.type === 'APT' && fp.origin) { fp.dest = n.ap; fp.arrEnd = FS.Airports.bestEnd(n.ap, true); fp.addApproach(); FS.S.msg('New destination ' + n.id); }
      FS.Events.emit('fpchanged');
    } });
    UI._mapView = mv;
    const f = FS.S.fdm; mv.cx = f.pos.x; mv.cz = f.pos.z; mv.scale = 1 / 180;
    const bar = el('div', { class: 'bgrid' });
    bar.append(el('button', { class: 'btn small', onclick: () => { mv.cx = FS.S.fdm.pos.x; mv.cz = FS.S.fdm.pos.z; mv.draw(); } }, 'Centre on aircraft'), el('button', { class: 'btn small', onclick: () => { mv.fit(); mv.draw(); } }, 'Whole region'), el('button', { class: 'btn small', onclick: () => { UI.toggle('panels'); FS.Panels.mcduState.page = 'F-PLN'; } }, 'Open MCDU F-PLN'));
    b.append(bar, cv, info, el('p', { class: 'hint' }, 'Click a fix or navaid to insert it into the route (before the approach). Click another airport to divert. Wheel to zoom, drag to pan.'));
    UI._mapInfo = info; mv.draw();
  }
  function buildWeather(b) {
    const wx = FS.Atmo.wx;
    b.innerHTML = `<label>Preset<select id="wx_p">${Object.entries(FS.Weather.presets).map(([k, v]) => `<option value="${k}" ${k === wx.preset ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
     <div class="formgrid two">
     <label>Wind from (°)<input id="wx_wd" type="number" value="${Math.round(wx.windDir)}"></label><label>Wind (kt)<input id="wx_ws" type="number" value="${Math.round(wx.windKt)}"></label>
     <label>Gusts (+kt)<input id="wx_g" type="number" value="${Math.round(wx.gustKt)}"></label><label>Turbulence (0-1)<input id="wx_t" type="number" step="0.05" value="${wx.turb}"></label>
     <label>Visibility (km)<input id="wx_v" type="number" step="0.5" value="${wx.visKm}"></label><label>Cloud cover (0-1)<input id="wx_c" type="number" step="0.05" value="${wx.cloudCover}"></label>
     <label>Cloud base (ft)<input id="wx_cb" type="number" step="100" value="${Math.round(wx.cloudBase / U.FT)}"></label><label>Cloud top (ft)<input id="wx_ct" type="number" step="100" value="${Math.round(wx.cloudTop / U.FT)}"></label>
     <label>Temperature (°C)<input id="wx_tc" type="number" value="${wx.tempC}"></label><label>QNH (hPa)<input id="wx_q" type="number" value="${Math.round(wx.qnh)}"></label>
     <label>Precipitation<select id="wx_pr"><option>none</option><option>rain</option><option>storm</option><option>snow</option></select></label><label>Cloud type<select id="wx_ty"><option>cumulus</option><option>stratus</option><option>cb</option></select></label>
     </div><button class="btn" id="wx_apply">Apply</button><p class="hint" id="wx_metar"></p>`;
    $('#wx_pr', b).value = wx.precip; $('#wx_ty', b).value = wx.cloudType;
    $('#wx_p', b).onchange = (e) => { FS.Weather.apply(e.target.value); buildWeather(b); };
    $('#wx_apply', b).onclick = () => { FS.Weather.apply(wx.preset, { windDir: +$('#wx_wd', b).value, windKt: +$('#wx_ws', b).value, gustKt: +$('#wx_g', b).value, turb: +$('#wx_t', b).value, visKm: +$('#wx_v', b).value, cloudCover: +$('#wx_c', b).value, cloudBase: +$('#wx_cb', b).value * U.FT, cloudTop: +$('#wx_ct', b).value * U.FT, tempC: +$('#wx_tc', b).value, qnh: +$('#wx_q', b).value, precip: $('#wx_pr', b).value, cloudType: $('#wx_ty', b).value, lightning: $('#wx_pr', b).value === 'storm' }); FS.S.msg('Weather updated'); buildWeather(b); };
    $('#wx_metar', b).textContent = FS.ATC.metar(FS.Airports.nearest(FS.S.fdm.pos.x, FS.S.fdm.pos.z));
  }
  function buildTime(b) {
    b.innerHTML = `<label>Time of day <b id="tm_v"></b><input id="tm_h" type="range" min="0" max="23.9" step="0.1" value="${FS.Sky.hour}"></label>
      <label>Day of year<input id="tm_d" type="range" min="1" max="365" value="${FS.Sky.doy}"></label>
      <label>Time passes<select id="tm_s"><option value="1">Real time</option><option value="0">Frozen</option><option value="60">Fast (1 min/s)</option><option value="600">Very fast (10 min/s)</option></select></label>
      <label>Simulation rate<select id="tm_r"><option>0.25</option><option>0.5</option><option selected>1</option><option>2</option><option>4</option><option>8</option></select></label>`;
    const upd = () => { const h = FS.Sky.hour; $('#tm_v', b).textContent = U.pad(Math.floor(h), 2) + ':' + U.pad(Math.floor((h % 1) * 60), 2) + ' local'; };
    $('#tm_s', b).value = String(FS.Sky.timeScale); $('#tm_r', b).value = String(FS.S.rate);
    b.addEventListener('input', (e) => { if (e.target.id === 'tm_h') FS.Sky.setTime(+e.target.value); if (e.target.id === 'tm_d') FS.Sky.doy = +e.target.value; upd(); });
    b.addEventListener('change', (e) => { if (e.target.id === 'tm_s') FS.Sky.timeScale = +e.target.value; if (e.target.id === 'tm_r') FS.S.setRate(+e.target.value); });
    upd();
  }
  function buildFailures(b) {
    b.innerHTML = '<p class="hint">Arm a failure to happen now, after a delay, at a random time or above an altitude.</p>';
    const t = el('table', { class: 'fail' });
    for (const fl of FS.Sys.failureList) {
      const tr = el('tr'); const active = FS.Sys.activeFailures[fl.id], armed = FS.Sys.failures.find(x => x.id === fl.id);
      tr.innerHTML = `<td>${fl.name}</td><td class="${active ? 'bad' : ''}">${active ? 'ACTIVE' : armed ? 'armed' : ''}</td>`;
      const td = el('td'); const sel = el('select'); sel.innerHTML = '<option value="now">Now</option><option value="time">In 2 min</option><option value="random">Random (≤15 min)</option><option value="alt">Above 3000 ft</option>';
      td.append(sel, el('button', { class: 'btn small', onclick: () => { const m = sel.value; FS.Sys.armFailure(fl.id, m, m === 'time' ? 2 : m === 'random' ? 15 : 3000); buildFailures(b); } }, 'Arm')); tr.appendChild(td); t.appendChild(tr);
    }
    b.appendChild(t); b.appendChild(el('button', { class: 'btn', onclick: () => { FS.Sys.clearFailures(); buildFailures(b); FS.S.msg('All failures cleared'); } }, 'Clear all failures'));
  }
  function buildAssists(b) {
    const a = FS.S.assists;
    b.innerHTML = `<label class="chk"><input type="checkbox" id="as_c" ${a.crash ? 'checked' : ''}> Crash detection</label>
      <label class="chk"><input type="checkbox" id="as_f" ${a.unlimitedFuel ? 'checked' : ''}> Unlimited fuel</label>
      <label class="chk"><input type="checkbox" id="as_h" ${a.hints ? 'checked' : ''}> Co-pilot hints ribbon</label>
      <label class="chk"><input type="checkbox" id="as_g" ${a.autoGear ? 'checked' : ''}> Co-pilot handles gear & flaps</label>
      <label class="chk"><input type="checkbox" id="as_s" ${a.fastStart ? 'checked' : ''}> Fast APU/engine start and IRS alignment</label>`;
    b.onchange = () => { a.crash = $('#as_c', b).checked; a.unlimitedFuel = $('#as_f', b).checked; a.hints = $('#as_h', b).checked; a.autoGear = $('#as_g', b).checked; a.fastStart = $('#as_s', b).checked; FS.Main.applyAssists(); };
  }
  function buildSave(b) {
    b.innerHTML = ''; for (const s of FS.Save.slots()) { const row = el('div', { class: 'slot' }); row.innerHTML = `<b>Slot ${s.slot}</b> ${s.name || '<i>empty</i>'}`; row.appendChild(el('button', { class: 'btn small', onclick: () => { FS.Save.save(s.slot); buildSave(b); } }, 'Save here')); if (s.name) row.appendChild(el('button', { class: 'btn small', onclick: () => FS.Save.load(s.slot) }, 'Load')); b.appendChild(row); }
  }
  function buildHelp(b) {
    const I = FS.Input; let h = '<div class="help"><h4>Getting started</h4><p>Engines running at the gate: release the parking brake (Ctrl + .), add a little thrust (F3) to taxi, steer with Q / E. On the runway set flaps 1 (F7), press F4 for TOGA and pull back (↓) at VR. Press C to switch between cockpit and outside views. Press Ctrl + E for an automatic engine start from cold & dark.</p><h4>Keys</h4><table>';
    for (const a in I.labels) h += `<tr><td>${I.labels[a]}</td><td><kbd>${(I.bind[a] || []).map(k => k.replace('Key', '').replace('Numpad', 'Num ')).join('</kbd> / <kbd>')}</kbd></td></tr>`;
    b.innerHTML = h + '</table></div>';
  }
  // ---------------- ATC / checklist live updates ----------------
  UI.atcUpdated = function () {
    const lg = $('#atclog'), op = $('#atcopts'); if (!lg || !UI.isOpen('atc')) return;
    lg.innerHTML = FS.ATC.log.slice(-14).map(m => `<div class="${m.from === 'You' ? 'me' : 'them'}"><b>${m.from}:</b> ${m.text}</div>`).join(''); lg.scrollTop = 1e6;
    op.innerHTML = ''; FS.ATC.options.forEach((o, i) => op.appendChild(el('button', { class: 'btn small block', onclick: () => FS.ATC.choose(i) }, (i + 1) + '. ' + o.label)));
    const com = FS.Panels.rmp.active; op.appendChild(el('div', { class: 'hint' }, 'COM1 ' + com.toFixed(3) + ' · Squawk ' + FS.Panels.rmp.squawk));
  };
  document.addEventListener('keydown', (e) => { if (UI.isOpen('atc') && /^Digit[1-9]$/.test(e.code) && !e.ctrlKey && !FS.Panels.mcduState.focus) { FS.ATC.choose(+e.code.slice(5) - 1); } });
  UI.updateChecklist = function () {
    if (!UI.isOpen('checklist')) return; const box = $('#clitems'); if (!box) return;
    const li = FS.Checklist.idx; const st = FS.Checklist.state(li);
    box.innerHTML = ''; st.forEach((it, k) => box.appendChild(el('div', { class: 'clitem ' + (it.ok ? 'ok' : ''), onclick: () => FS.Checklist.toggle(li, k) }, `<span>${it.name}</span><span class="dots"></span><span>${it.val}</span>`)));
  };
  // ---------------- HUD ----------------
  UI.toggleHud = function () { UI.hudOn = !UI.hudOn; $('#hud').style.display = UI.hudOn ? 'block' : 'none'; };
  UI.updateHud = function () {
    const f = FS.S.fdm; if (!f) return; const o = f.o, A = FS.AP;
    const h = $('#hud'); if (!h || !UI.hudOn) return;
    const vs = Math.round(o.vs / U.FPM / 10) * 10;
    const det = A.leverDetent(f.lever[0]);
    h.innerHTML = `<div class="hrow"><span>IAS</span><b>${Math.round(o.ias)}</b><span>kt</span><span>GS</span><b>${Math.round(o.gsKt)}</b></div>
      <div class="hrow"><span>ALT</span><b>${Math.round(f.pos.y / U.FT)}</b><span>ft</span><span>V/S</span><b class="${vs < -1500 && o.ra / U.FT < 2500 ? 'warn' : ''}">${vs > 0 ? '+' : ''}${vs}</b></div>
      <div class="hrow"><span>HDG</span><b>${U.pad(Math.round(o.hdg) % 360, 3)}</b><span>°</span><span>RA</span><b>${o.ra / U.FT < 2500 ? Math.max(0, Math.round(o.ra / U.FT)) : '—'}</b></div>
      <div class="hrow small"><span>N1 ${f.engines[0].n1.toFixed(0)}/${f.engines[1].n1.toFixed(0)}%</span><span>THR ${det}${f.rev[0] ? ' REV' : ''}</span><span>FLAPS ${f.t.confLabels[f.confIdx]}</span><span>GEAR ${f.gearPos > 0.99 ? 'DN' : f.gearPos < 0.01 ? 'UP' : '··'}</span></div>
      <div class="hrow small"><span class="${A.apOn() ? 'on' : ''}">AP</span><span class="${A.athr ? 'on' : ''}">A/THR ${A.athrMode || ''}</span><span>${A.vert || ''} ${A.lat || ''}</span>${f.spoilers > 0.05 ? '<span class="warn">SPLR</span>' : ''}${f.parkBrake ? '<span class="warn">PARK BRK</span>' : ''}${FS.S.rate !== 1 ? '<span class="warn">SIM x' + FS.S.rate + '</span>' : ''}${f.slew ? '<span class="warn">SLEW</span>' : ''}</div>`;
    UI.updateChecklist();
    if (UI._mapInfo && UI.isOpen('map')) { const fp = FS.Nav.fp; UI._mapInfo.innerHTML = `Route: ${fp.legs.map((l, i) => i === fp.active ? '<b>' + l.id + '</b>' : l.id).join(' › ')} · Remaining ${Math.round(fp.totalNm(f.pos.x, f.pos.z))} NM`; if (Math.random() < 0.2) UI._mapView.draw(); }
    if (UI._instr && UI.isOpen('instr')) UI._instr.querySelectorAll('canvas').forEach(cv => { const src = cv.dataset.src === 'pfd' ? FS.Displays.pfd.c : FS.Displays.nd.c; cv.getContext('2d').drawImage(src, 0, 0); });
    // hints ribbon
    const rb = $('#ribbon'); if (FS.S.assists.hints) { const hint = UI.hint(); rb.style.display = hint ? 'block' : 'none'; rb.textContent = hint || ''; } else rb.style.display = 'none';
    // replay slider
    if (FS.Replay.active && UI.isOpen('replay')) { const R = FS.Replay; const s = $('#rp_s'); if (s && R.playing) s.value = R.idx / Math.max(1, R.buf.length - 1) * 1000; }
  };
  UI.hint = function () {
    const f = FS.S.fdm, o = f.o, A = FS.AP, sp = A.speeds; if (!sp) return '';
    const raFt = o.ra / U.FT;
    if (FS.School.active) return '';
    if (o.onGround) {
      if (f.engines.every(e => e.state === 'off')) return 'Engines off — press Ctrl+E to auto-start, or follow the ENGINE START checklist (K).';
      if (f.parkBrake && o.gsKt < 1) return 'Release the parking brake (Ctrl + .) and add thrust (F3) to taxi.';
      if (f.lever[0] > 0.8 && f.flapLever === 0) return 'Set flaps 1 for takeoff (F7)!';
      if (o.ias > sp.vr - 2 && A.phase === 'takeoff') return 'ROTATE — pull back (↓) to about 15° pitch.';
      if (o.gsKt > 30 && A.phase === 'landed' && f.rev[0] === 0 && o.gsKt > 60) return 'Hold F2 for reverse thrust and brake with . (period).';
      return '';
    }
    if (o.vs > 2 && f.gearLever && raFt > 50 && A.phase !== 'approach') return 'Positive climb — gear up (G).';
    if (A.lvrClb) return 'LVR CLB — set climb thrust (Shift + PgDn to the CL detent).';
    if (f.flapLever > 0 && o.ias > sp.S && A.phase !== 'approach' && raFt > 1000) return 'Retract flaps (F6).';
    if (A.phase === 'approach' && f.flapLever < 4 && o.ias < f.t.vfe[f.confIdx + (f.confIdx < 5 ? 1 : 0)] - 5 && raFt < 4000) return 'Next flap setting (F7) — speed is below the next VFE.';
    if (A.phase === 'approach' && !f.gearLever && raFt < 2500) return 'Landing gear down (G).';
    if (A.phase === 'approach' && !f.spoilersArmed && raFt < 2000 && f.gearLever) return 'Arm the ground spoilers (Shift + /).';
    if (raFt < 30 && o.vs < 0 && f.lever[0] > 0.05) return 'Thrust levers to IDLE (F1).';
    if (o.ias > f.t.vmo) return 'OVERSPEED — reduce thrust / extend speedbrake (/).';
    if (o.ias < A.vls - 5 && !o.onGround) return 'Speed low — add thrust.';
    return '';
  };
  // ---------------- messages, lesson banner, landing report ----------------
  UI.msg = function (text, level) { const m = $('#msgs'); const d = el('div', { class: 'msg ' + (level || '') }, text); m.appendChild(d); setTimeout(() => d.classList.add('fade'), 2600); setTimeout(() => d.remove(), 3400); while (m.children.length > 4) m.firstChild.remove(); };
  UI.lesson = function (l, step) {
    const b = $('#lesson'); if (!l) { b.style.display = 'none'; return; }
    b.style.display = 'block'; const st = l.steps[Math.min(step, l.steps.length - 1)];
    const k = Math.min(step + 1, l.steps.length);
    if (b._k === k && b._id === l.id) return; b._k = k; b._id = l.id;
    b.innerHTML = `<div class="lhead">${l.name} · step ${k}/${l.steps.length}</div><div>${st[0]}</div>`;
  };
  UI.showLanding = function (r) {
    UI.toggle('landing'); const b = UI.windows.landing.body;
    b.innerHTML = `<div class="grade g${r.grade}">${r.grade}<small>${r.score}/100</small></div><p><b>${r.verdict}</b></p><table class="spec">
      <tr><td>Touchdown rate</td><td>${r.fpm} ft/min</td></tr><tr><td>G-force</td><td>${r.g} g</td></tr><tr><td>Runway</td><td>${r.airport} ${r.runway}</td></tr>
      ${r.centreline !== undefined ? `<tr><td>From centreline</td><td>${Math.abs(r.centreline)} m ${r.centreline > 0 ? 'right' : 'left'}</td></tr><tr><td>From threshold</td><td>${r.fromThr} m</td></tr>` : ''}
      <tr><td>Airspeed</td><td>${r.ias} kt</td></tr><tr><td>Pitch / bank</td><td>${r.pitch}° / ${r.bank}°</td></tr><tr><td>Crab angle</td><td>${r.crab}°</td></tr><tr><td>Bounces</td><td>${r.bounces}</td></tr>${r.tailStrike ? '<tr><td class="bad">Tail strike</td><td class="bad">yes</td></tr>' : ''}</table>`;
    b.appendChild(el('button', { class: 'btn small', onclick: () => FS.Replay.toggle() }, 'Watch replay'));
  };
  UI.showReplay = function (on) { if (on) UI.toggle('replay'); else UI.close('replay'); };
  UI.showCrash = function (reason) {
    const c = $('#crash'); c.style.display = 'flex'; c.innerHTML = `<div class="crashbox"><h2>Crashed</h2><p>${reason}</p></div>`;
    const bx = c.firstChild;
    bx.append(el('button', { class: 'btn', onclick: () => { c.style.display = 'none'; FS.Main.startFlight(FS.Main.lastOpts); } }, 'Restart flight'), el('button', { class: 'btn', onclick: () => { c.style.display = 'none'; FS.Replay.toggle(); } }, 'Watch replay'), el('button', { class: 'btn', onclick: () => { c.style.display = 'none'; FS.Main.toMenu(); } }, 'Main menu'));
  };
  UI.onCamera = function (m) { document.body.classList.toggle('incockpit', m === 'cockpit'); };
  return UI;
})();

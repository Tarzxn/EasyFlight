// ===== Input: keyboard (rebindable), mouse sidestick, gamepad/joystick, touch =====
FS.Input = (function () {
  const U = FS.U;
  const I = { keys: {}, mouseStick: false, mx: 0, my: 0, gamepadMode: 'auto', gp: null, touch: { active: false, x: 0, y: 0, thr: null }, invertPitch: false, sens: 1 };
  // default bindings: action -> [key codes] (codes as e.code, modifiers prefixed)
  I.defaults = {
    pitchDown: ['ArrowUp', 'Numpad8'], pitchUp: ['ArrowDown', 'Numpad2'], rollLeft: ['ArrowLeft', 'Numpad4'], rollRight: ['ArrowRight', 'Numpad6'],
    yawLeft: ['Numpad0', 'KeyQ'], yawRight: ['NumpadEnter', 'KeyE'],
    thrInc: ['F3', 'PageUp'], thrDec: ['F2', 'PageDown'], thrIdle: ['F1', 'End'], thrToga: ['F4', 'Home'], thrDetUp: ['Shift+PageUp', 'Shift+F3'], thrDetDown: ['Shift+PageDown', 'Shift+F2'],
    flapsUp: ['F6', 'BracketLeft'], flapsDown: ['F7', 'BracketRight'], flapsRetract: ['F5'], flapsFull: ['F8'],
    gear: ['KeyG'], brakes: ['Period'], parkBrake: ['Ctrl+Period', 'Shift+Period'], spoilers: ['Slash'], spoilerArm: ['Shift+Slash'],
    ap: ['KeyZ'], athr: ['KeyX', 'Shift+KeyR'], apDisc: ['Shift+KeyZ'], fcu: ['KeyF'],
    camToggle: ['KeyC'], camNext: ['KeyV'], zoomIn: ['Equal', 'NumpadAdd'], zoomOut: ['Minus', 'NumpadSubtract'],
    pause: ['KeyP'], rateUp: ['Shift+Equal'], rateDown: ['Shift+Minus'], slew: ['KeyY'], lights: ['KeyL'], landingLights: ['Shift+KeyL'],
    mouseStick: ['KeyU'], atc: ['KeyT'], checklist: ['KeyK'], autostart: ['Ctrl+KeyE'], map: ['KeyM'], trimUp: ['Numpad1'], trimDown: ['Numpad7'],
    clearMaster: ['Shift+KeyW'], hud: ['KeyH'], replay: ['Shift+KeyP'], panels: ['KeyJ'], help: ['F9'], menu: ['Escape'],
  };
  I.labels = {
    pitchDown: 'Pitch down (push)', pitchUp: 'Pitch up (pull)', rollLeft: 'Roll left', rollRight: 'Roll right', yawLeft: 'Rudder left', yawRight: 'Rudder right',
    thrInc: 'Thrust increase (hold)', thrDec: 'Thrust decrease / reverse at idle (hold)', thrIdle: 'Thrust idle', thrToga: 'Thrust TOGA', thrDetUp: 'Thrust lever: next detent', thrDetDown: 'Thrust lever: previous detent',
    flapsUp: 'Flaps up one step', flapsDown: 'Flaps down one step', flapsRetract: 'Flaps fully up', flapsFull: 'Flaps FULL', gear: 'Landing gear up/down', brakes: 'Brakes (hold)', parkBrake: 'Parking brake',
    spoilers: 'Speedbrake extend/retract', spoilerArm: 'Arm ground spoilers', ap: 'Autopilot 1 on/off', athr: 'Autothrust on/off', apDisc: 'Autopilot disconnect', fcu: 'Show/hide FCU panel',
    camToggle: 'Cockpit / external view', camNext: 'Next camera', zoomIn: 'Zoom in', zoomOut: 'Zoom out', pause: 'Pause', rateUp: 'Sim rate faster', rateDown: 'Sim rate slower', slew: 'Slew mode',
    lights: 'Toggle all exterior lights', landingLights: 'Landing lights', mouseStick: 'Mouse sidestick mode', atc: 'ATC window', checklist: 'Checklist', autostart: 'Auto-start engines', map: 'Map / flight planner',
    trimUp: 'Pitch trim nose up (direct law)', trimDown: 'Pitch trim nose down (direct law)', clearMaster: 'Clear master warning/caution', hud: 'Show/hide HUD', replay: 'Instant replay', panels: 'Cockpit panels pop-up', help: 'Help / key list', menu: 'Pause menu',
  };
  I.bind = JSON.parse(JSON.stringify(I.defaults));
  try { const s = localStorage.getItem('fs_binds'); if (s) Object.assign(I.bind, JSON.parse(s)); } catch (e) { }
  I.save = function () { try { localStorage.setItem('fs_binds', JSON.stringify(I.bind)); } catch (e) { } };
  function codeOf(e) { let s = ''; if (e.ctrlKey || e.metaKey) s += 'Ctrl+'; if (e.shiftKey && !/^Shift/.test(e.code)) s += 'Shift+'; if (e.altKey) s += 'Alt+'; return s + e.code; }
  I.codeOf = codeOf;
  function actionFor(code) { for (const a in I.bind) if (I.bind[a].includes(code)) return a; return null; }
  const held = new Set(); I.held = held;
  const continuous = new Set(['pitchDown', 'pitchUp', 'rollLeft', 'rollRight', 'yawLeft', 'yawRight', 'thrInc', 'thrDec', 'brakes', 'trimUp', 'trimDown', 'zoomIn', 'zoomOut']);
  I.capture = null; // rebind capture callback
  I.onKeyDown = function (e) {
    if (I.capture) { e.preventDefault(); if (e.code === 'Escape') { I.capture(null); } else if (!/^(Shift|Control|Alt|Meta)/.test(e.code)) I.capture(codeOf(e)); return; }
    const tag = (e.target && e.target.tagName) || ''; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // MCDU typing
    const M = FS.Panels && FS.Panels.mcduState;
    if (M && M.focus && FS.S.running) {
      if (e.code === 'Escape') { M.focus = false; e.preventDefault(); return; }
      if (e.code === 'Backspace' || e.code === 'Delete') { FS.Panels.mcduKey('CLR'); e.preventDefault(); return; }
      if (e.key && e.key.length === 1 && /[a-zA-Z0-9/.\-+]/.test(e.key)) { FS.Panels.mcduKey(e.key.toUpperCase()); e.preventDefault(); return; }
    }
    const code = codeOf(e); let a = actionFor(code);
    if (!a && (e.shiftKey || e.ctrlKey)) a = actionFor(e.code) && continuous.has(actionFor(e.code)) ? actionFor(e.code) : null;
    if (/^F\d+$/.test(e.code) || e.code === 'Slash' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'PageUp' || e.code === 'PageDown' || e.code === 'Home' || e.code === 'End' || (e.ctrlKey && (e.code === 'KeyE' || e.code === 'Period'))) e.preventDefault();
    if (!a) return;
    if (continuous.has(a)) { held.add(a); if (a === 'thrDec') I.revArm = true; return; }
    if (e.repeat) return;
    I.action(a);
  };
  I.onKeyUp = function (e) { const a = actionFor(e.code) || actionFor(codeOf(e)); for (const c of continuous) { if (I.bind[c].some(k => k.endsWith(e.code))) held.delete(c); } if (a === 'thrDec' || e.code === 'F2' || e.code === 'PageDown') { I.revHold = false; } };
  window.addEventListener('blur', () => held.clear());
  // discrete actions
  I.action = function (a) {
    const S = FS.S, f = S.fdm; if (!f) return;
    const AP = FS.AP, Sys = FS.Sys;
    switch (a) {
      case 'thrIdle': f.lever = [0, 0]; f.rev = [0, 0]; break;
      case 'thrToga': f.lever = [1, 1]; f.rev = [0, 0]; break;
      case 'thrDetUp': case 'thrDetDown': { const det = [0, 0.70, 0.85, 1.0]; const cur = Math.max(f.lever[0], f.lever[1]); let i = det.findIndex(d => d > cur + 0.01); if (a === 'thrDetDown') { i = -1; for (let k = det.length - 1; k >= 0; k--) if (det[k] < cur - 0.01) { i = k; break; } } if (i >= 0) f.lever = [det[i], det[i]]; f.rev = [0, 0]; break; }
      case 'flapsUp': f.flapLever = Math.max(0, f.flapLever - 1); FS.Audio.motor(3, 70); break;
      case 'flapsDown': f.flapLever = Math.min(4, f.flapLever + 1); FS.Audio.motor(3, 70); break;
      case 'flapsRetract': f.flapLever = 0; break; case 'flapsFull': f.flapLever = 4; break;
      case 'gear': if (f.o.onGround && f.gearLever) { S.msg('Gear lever locked down on the ground', 'warn'); break; } f.gearLever = !f.gearLever; FS.Audio.clunk(); FS.Audio.motor(8, 55); break;
      case 'parkBrake': f.parkBrake = !f.parkBrake; S.msg('Parking brake ' + (f.parkBrake ? 'SET' : 'RELEASED')); break;
      case 'spoilers': f.spoilersArmed = false; f.sbLever = f.sbLever > 0.1 ? 0 : (f.o.onGround ? 1 : 1); S.msg('Speedbrake ' + (f.sbLever ? 'EXTENDED' : 'RETRACTED')); break;
      case 'spoilerArm': f.spoilersArmed = !f.spoilersArmed; if (f.spoilersArmed) f.sbLever = 0; S.msg('Ground spoilers ' + (f.spoilersArmed ? 'ARMED' : 'DISARMED')); break;
      case 'ap': AP.toggleAP(1); break; case 'athr': AP.toggleATHR(); break; case 'apDisc': AP.disconnectAP(true); break;
      case 'camToggle': FS.Camera.toggleCockpit(); break; case 'camNext': FS.Camera.next(); break;
      case 'pause': S.togglePause(); break; case 'rateUp': S.setRate(S.rate * 2); break; case 'rateDown': S.setRate(S.rate / 2); break;
      case 'slew': f.slew = !f.slew; S.msg('Slew mode ' + (f.slew ? 'ON — arrows move, PgUp/PgDn altitude, Q/E turn' : 'OFF')); if (!f.slew) { f.mode = f.o.onGround ? 'ground' : 'flight'; f.gRef = 0; f.phiHold = 0; } break;
      case 'lights': { const L = Sys.lights; const on = !L.nav; L.nav = on; L.logo = on; L.beacon = on; L.strobe = on ? 'AUTO' : 'OFF'; L.landing = on && !f.o.onGround; L.taxi = on && f.o.onGround ? 'TAXI' : 'OFF'; L.wing = on; S.msg('Exterior lights ' + (on ? 'ON' : 'OFF')); break; }
      case 'landingLights': Sys.lights.landing = !Sys.lights.landing; S.msg('Landing lights ' + (Sys.lights.landing ? 'ON' : 'OFF')); break;
      case 'mouseStick': I.mouseStick = !I.mouseStick; document.body.classList.toggle('mousestick', I.mouseStick); S.msg('Mouse sidestick ' + (I.mouseStick ? 'ON — move the mouse from the screen centre' : 'OFF')); break;
      case 'atc': FS.UI.toggle('atc'); break; case 'checklist': FS.UI.toggle('checklist'); break; case 'map': FS.UI.toggle('map'); break; case 'fcu': FS.UI.toggle('fcu'); break; case 'panels': FS.UI.toggle('panels'); break;
      case 'autostart': S.msg('Auto-start in progress…'); Sys.autoStart(() => S.msg('Engines started')); break;
      case 'clearMaster': Sys.clearMaster(); break; case 'hud': FS.UI.toggleHud(); break; case 'replay': FS.Replay.toggle(); break; case 'help': FS.UI.toggle('help'); break; case 'menu': FS.UI.toggle('pausemenu'); break;
    }
  };
  // ---- continuous update ----
  I.update = function (dt) {
    const f = FS.S.fdm; if (!f) return;
    const h = (a) => held.has(a);
    const spring = (v, target, rate) => U.approach(v, target, rate, dt);
    let pitch = 0, roll = 0, yaw = 0; let analog = false;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
    I.gp = gp;
    if (gp) {
      const dz = (v) => Math.abs(v) < 0.08 ? 0 : (v - Math.sign(v) * 0.08) / 0.92;
      const joystick = I.gamepadMode === 'joystick' || (I.gamepadMode === 'auto' && gp.mapping !== 'standard');
      if (joystick) {
        roll = dz(gp.axes[0] || 0); pitch = dz(gp.axes[1] || 0); yaw = dz(gp.axes[5] !== undefined ? gp.axes[5] : (gp.axes[3] || 0)); analog = true;
        if (gp.axes[2] !== undefined && Math.abs(gp.axes[2]) > 0.001) { const thr = U.clamp((1 - gp.axes[2]) / 2, 0, 1); if (Math.abs(thr - (I._lastThr || -1)) > 0.01) { f.lever = [thr, thr]; I._lastThr = thr; } }
        if (gp.buttons[0] && gp.buttons[0].pressed) { if (!I._b0) FS.AP.disconnectAP(true); I._b0 = true; } else I._b0 = false;
        f.in.brakeL = f.in.brakeR = gp.buttons[1] && gp.buttons[1].pressed ? 1 : f.in.brakeL;
      } else {
        roll = dz(gp.axes[0]); pitch = dz(gp.axes[1]); yaw = dz(gp.axes[2] || 0); analog = Math.abs(roll) + Math.abs(pitch) + Math.abs(yaw) > 0;
        const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
        if (rt > 0.05) { f.lever = f.lever.map(l => U.clamp(l + rt * 0.5 * dt, 0, 1)); f.rev = [0, 0]; }
        if (lt > 0.05) { f.lever = f.lever.map(l => U.clamp(l - lt * 0.5 * dt, 0, 1)); }
        const edge = (i, fn) => { const p = gp.buttons[i] && gp.buttons[i].pressed; I._pb = I._pb || {}; if (p && !I._pb[i]) fn(); I._pb[i] = p; };
        edge(0, () => I.action('gear')); edge(2, () => I.action('flapsDown')); edge(3, () => I.action('flapsUp')); edge(5, () => I.action('ap')); edge(4, () => I.action('athr'));
        edge(8, () => I.action('camToggle')); edge(9, () => I.action('pause')); edge(12, () => I.action('flapsUp')); edge(13, () => I.action('flapsDown')); edge(14, () => I.action('camNext')); edge(15, () => I.action('spoilerArm'));
        I._gpBrake = gp.buttons[1] && gp.buttons[1].pressed;
      }
    }
    // mouse sidestick
    if (I.mouseStick && !FS.UI.anyModal()) { const dzm = (v) => Math.abs(v) < 0.04 ? 0 : v; roll = U.clamp(dzm(I.mx) * 1.6 * I.sens, -1, 1); pitch = U.clamp(dzm(I.my) * 1.6 * I.sens, -1, 1); analog = true; }
    // touch stick
    if (I.touch.active) { roll = U.clamp(I.touch.x, -1, 1); pitch = U.clamp(I.touch.y, -1, 1); analog = true; }
    if (I.invertPitch) pitch = -pitch;
    // keyboard (smoothly ramping)
    if (f.slew) {
      const d = U.dirOf(f.o.hdg); const sp = h('thrInc') ? 400 : 120;
      if (h('pitchDown')) { f.pos.x += d.x * sp * dt; f.pos.z += d.z * sp * dt; }
      if (h('pitchUp')) { f.pos.x -= d.x * sp * dt; f.pos.z -= d.z * sp * dt; }
      if (h('rollLeft')) { f.pos.x += d.z * sp * dt; f.pos.z -= d.x * sp * dt; } if (h('rollRight')) { f.pos.x -= d.z * sp * dt; f.pos.z += d.x * sp * dt; }
      if (h('yawLeft')) f.setAttitude(f.o.hdg - 40 * dt, 0, 0); if (h('yawRight')) f.setAttitude(f.o.hdg + 40 * dt, 0, 0);
      if (FS.Input.held.has('zoomIn')) { }
      const gh = f.groundAt(f.pos.x, f.pos.z) - f.t.gear.main[1];
      if (FS.Input.keys.PageUp) f.pos.y += 60 * dt; if (FS.Input.keys.PageDown) f.pos.y = Math.max(gh, f.pos.y - 60 * dt);
      f.pos.y = Math.max(f.pos.y, gh); const e = f.euler(); f.o.hdg = e.hdg;
      return;
    }
    const kp = (h('pitchUp') ? 1 : 0) - (h('pitchDown') ? 1 : 0), kr = (h('rollRight') ? 1 : 0) - (h('rollLeft') ? 1 : 0), ky = (h('yawRight') ? 1 : 0) - (h('yawLeft') ? 1 : 0);
    I._kp = spring(I._kp || 0, kp * 0.75, kp ? 1.8 : 4); I._kr = spring(I._kr || 0, kr * 0.9, kr ? 2.5 : 5); I._ky = spring(I._ky || 0, ky, ky ? 2.5 : 4);
    f.in.pitch = U.clamp((analog ? pitch : 0) + I._kp, -1, 1);
    f.in.roll = U.clamp((analog ? roll : 0) + I._kr, -1, 1);
    f.in.yaw = U.clamp((analog ? yaw : 0) + I._ky, -1, 1);
    // thrust
    if (h('thrInc')) { if (f.rev[0] || f.rev[1]) f.rev = f.rev.map(r => Math.max(0, r - 1.2 * dt)); else f.lever = f.lever.map(l => U.clamp(l + 0.35 * dt, 0, 1)); }
    if (h('thrDec')) { if (Math.max(...f.lever) <= 0.001) { f.rev = f.rev.map(r => U.clamp(r + 0.8 * dt, 0, 1)); } else f.lever = f.lever.map(l => U.clamp(l - 0.35 * dt, 0, 1)); }
    else if ((f.rev[0] || f.rev[1]) && !h('thrInc') && I._revRelease) f.rev = f.rev.map(r => Math.max(0, r - 1 * dt));
    I._revRelease = true;
    // snap to detents gently
    f.lever = f.lever.map(l => { for (const d of [0.70, 0.85]) if (Math.abs(l - d) < 0.012 && !h('thrInc') && !h('thrDec')) return d; return l; });
    // brakes
    const br = h('brakes') || I._gpBrake || I.touch.brake ? 1 : 0;
    f.in.brakeL = f.in.brakeR = spring(f.in.brakeL, br, 3);
    f.in.trimRate = (h('trimUp') ? 1 : 0) - (h('trimDown') ? 1 : 0);
    if (h('zoomIn')) FS.Camera.zoom(-30 * dt); if (h('zoomOut')) FS.Camera.zoom(30 * dt);
  };
  // raw key tracking for slew altitude etc.
  window.addEventListener('keydown', (e) => { I.keys[e.code] = true; });
  window.addEventListener('keyup', (e) => { I.keys[e.code] = false; });
  return I;
})();

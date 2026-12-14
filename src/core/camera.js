// ===== Cameras: cockpit, chase, orbit, tower, drone, fly-by, wing, cabin =====
FS.Camera = (function () {
  const U = FS.U, V3 = THREE.Vector3;
  const C = { mode: 'cockpit', ext: 'chase', fov: 68, cockpitFov: 68, yaw: 0, pitch: -8, orbitYaw: 200, orbitPitch: 12, orbitDist: 60, drone: null, flyby: null, headOff: new V3(), view: 'main' };
  C.list = ['chase', 'orbit', 'tower', 'flyby', 'drone', 'wing', 'cabin'];
  C.names = { cockpit: 'Cockpit', chase: 'Chase', orbit: 'External', tower: 'Tower', flyby: 'Fly-by', drone: 'Drone', wing: 'Wing view', cabin: 'Cabin window' };
  C.presets = { main: [0, -12, 68], fcu: [0, -24, 42], overhead: [0, 62, 70], pedestal: [0, -60, 58], mcdu: [-14, -56, 40], left: [-88, -4, 70], right: [88, -4, 70], ecam: [0, -34, 40], back: [180, 0, 70] };
  C.init = function (cam) { C.cam = cam; };
  C.toggleCockpit = function () { C.setMode(C.mode === 'cockpit' ? C.ext : 'cockpit'); };
  C.next = function () { const i = C.list.indexOf(C.mode === 'cockpit' ? C.ext : C.mode); C.ext = C.list[(i + 1) % C.list.length]; C.setMode(C.ext); };
  C.setMode = function (m) {
    C.mode = m; if (m !== 'cockpit') C.ext = m;
    if (m === 'drone') { C.drone = { pos: C.cam.position.clone(), yaw: C.orbitYaw, pitch: 0 }; }
    if (m === 'flyby') C.flyby = null;
    if (m === 'orbit') { C.fov = 55; } else if (m === 'cockpit') C.fov = C.cockpitFov; else if (m !== 'tower') C.fov = 60;
    FS.S.msg && FS.S.msg('Camera: ' + C.names[m]);
    FS.UI && FS.UI.onCamera && FS.UI.onCamera(m);
  };
  C.preset = function (name) { const p = C.presets[name]; if (!p) return; C.setMode('cockpit'); C._target = { yaw: p[0], pitch: p[1], fov: p[2] }; C.view = name; };
  C.zoom = function (d) { if (C.mode === 'orbit' || C.mode === 'chase') C.orbitDist = U.clamp(C.orbitDist * (1 + d / 60), 12, 1500); else C.fov = U.clamp(C.fov + d, 8, 100); if (C.mode === 'cockpit') C.cockpitFov = C.fov; };
  C.drag = function (dx, dy) {
    if (C.mode === 'cockpit') { C._target = null; C.yaw = U.clamp(C.yaw - dx * 0.15, -170, 170); C.pitch = U.clamp(C.pitch - dy * 0.15, -75, 80); }
    else if (C.mode === 'drone') { C.drone.yaw -= dx * 0.15; C.drone.pitch = U.clamp(C.drone.pitch - dy * 0.15, -85, 85); }
    else { C.orbitYaw -= dx * 0.3; C.orbitPitch = U.clamp(C.orbitPitch + dy * 0.2, -10, 85); }
  };
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new V3(), _v2 = new V3();
  C.update = function (dt, fdm, model, cockpitGrp) {
    const cam = C.cam, f = fdm; const P = f.pos;
    cam.fov = U.expApproach(cam.fov, C.fov, 8, dt); cam.near = C.mode === 'cockpit' ? 0.05 : 0.5;
    const acQ = model.quaternion;
    if (C._target) { C.yaw = U.expApproach(C.yaw, C._target.yaw, 6, dt); C.pitch = U.expApproach(C.pitch, C._target.pitch, 6, dt); C.fov = C._target.fov; if (Math.abs(C.yaw - C._target.yaw) < 0.2 && Math.abs(C.pitch - C._target.pitch) < 0.2) C._target = null; }
    switch (C.mode) {
      case 'cockpit': {
        // head movement with g-forces
        const gl = f.o.gload, ny = f.o.ny;
        C.headOff.x = U.expApproach(C.headOff.x, U.clamp(-ny * 0.06, -0.05, 0.05), 3, dt);
        C.headOff.y = U.expApproach(C.headOff.y, U.clamp(-(gl - 1) * 0.025, -0.05, 0.04), 4, dt);
        const shake = f.o.onGround ? Math.min(1, f.o.gsKt / 140) * 0.0025 : (FS.Atmo.wx.turb * 0.002 + (FS.Clouds.inCloud * 0.002));
        const eye = cockpitGrp.userData.eye;
        _v.set(eye.x + C.headOff.x + (Math.random() - 0.5) * shake, eye.y + C.headOff.y + (Math.random() - 0.5) * shake, eye.z);
        _v.applyQuaternion(acQ).add(P); cam.position.copy(_v);
        _e.set(C.pitch * U.DEG, C.yaw * U.DEG, 0); _q.setFromEuler(_e); cam.quaternion.copy(acQ).multiply(_q);
        break;
      }
      case 'chase': {
        const hdg = f.o.trk * U.DEG; const back = new V3(-Math.sin(hdg), 0, Math.cos(hdg));
        const dist = Math.max(C.orbitDist, f.t.b * 0.9);
        const want = P.clone().addScaledVector(back, dist).add(new V3(0, dist * 0.22 + 4, 0));
        if (!C._chase) C._chase = want.clone(); C._chase.lerp(want, 1 - Math.exp(-dt * 4));
        const gH = FS.World.groundHeight(C._chase.x, C._chase.z); if (C._chase.y < gH + 3) C._chase.y = gH + 3;
        cam.position.copy(C._chase); cam.lookAt(P.x, P.y + 3, P.z); break;
      }
      case 'orbit': {
        const yaw = (C.orbitYaw + f.o.hdg) * U.DEG, pit = C.orbitPitch * U.DEG, d = Math.max(C.orbitDist, 15);
        _v.set(Math.sin(yaw) * Math.cos(pit) * d, Math.sin(pit) * d, -Math.cos(yaw) * Math.cos(pit) * d).add(P);
        const gH = FS.World.groundHeight(_v.x, _v.z); if (_v.y < gH + 2) _v.y = gH + 2;
        cam.position.copy(_v); cam.lookAt(P); break;
      }
      case 'tower': {
        const ap = FS.Airports.nearest(P.x, P.z); const tc = ap.towerCam;
        cam.position.set(tc.x, tc.y, tc.z); cam.lookAt(P);
        const d = cam.position.distanceTo(P); C.fov = U.clamp(2 * Math.atan(f.t.b * 2.2 / d) * U.RAD, 3, 60); break;
      }
      case 'flyby': {
        const spd = f.vel.length();
        if (!C.flyby || P.distanceTo(C.flyby) > 1200 || (spd > 5 && _v2.copy(C.flyby).sub(P).dot(f.vel) < -spd * 4)) {
          const ahead = f.vel.clone().normalize().multiplyScalar(Math.max(150, spd * 6)); const side = new V3(-ahead.z, 0, ahead.x).normalize().multiplyScalar(40 + f.t.b);
          C.flyby = P.clone().add(spd > 5 ? ahead : new V3(80, 0, 80)).add(side); const gH = FS.World.groundHeight(C.flyby.x, C.flyby.z); C.flyby.y = Math.max(P.y - 10, gH + 2);
        }
        cam.position.copy(C.flyby); cam.lookAt(P); break;
      }
      case 'drone': {
        const d = C.drone; const k = FS.Input.keys; const spd = (k.ShiftLeft ? 120 : 30) * dt;
        const fwd = new V3(Math.sin(d.yaw * U.DEG), 0, -Math.cos(d.yaw * U.DEG)); const right = new V3(-fwd.z, 0, fwd.x);
        if (k.KeyW) d.pos.addScaledVector(fwd, spd); if (k.KeyS) d.pos.addScaledVector(fwd, -spd); if (k.KeyA) d.pos.addScaledVector(right, -spd); if (k.KeyD) d.pos.addScaledVector(right, spd); if (k.KeyR) d.pos.y += spd; if (k.KeyF) d.pos.y -= spd;
        if (C.droneFollow) d.pos.addScaledVector(f.vel, dt);
        cam.position.copy(d.pos); _e.set(d.pitch * U.DEG, -d.yaw * U.DEG, 0); cam.quaternion.setFromEuler(_e); break;
      }
      case 'wing': {
        const t = f.t; _v.set(-t.geom.dia / 2 - 0.3, t.geom.dia * 0.12, t.geom.wingX - 2.5).applyQuaternion(acQ).add(P); cam.position.copy(_v);
        _e.set(-18 * U.DEG, 125 * U.DEG, 0); _q.setFromEuler(_e); cam.quaternion.copy(acQ).multiply(_q); break;
      }
      case 'cabin': {
        const t = f.t; _v.set(-t.geom.dia / 2 + 0.45, t.geom.dia * 0.08, t.geom.wingX + 6).applyQuaternion(acQ).add(P); cam.position.copy(_v);
        _e.set(-12 * U.DEG, 70 * U.DEG, 0); _q.setFromEuler(_e); cam.quaternion.copy(acQ).multiply(_q); break;
      }
    }
    cam.updateProjectionMatrix();
  };
  return C;
})();

// ===== 3D flight deck with live display textures and clickable panels =====
FS.Cockpit = (function () {
  const U = FS.U, D = FS.Displays, P = FS.Panels;
  const C = { group: null, interactive: [], textures: [], eye: new THREE.Vector3() };
  const mat = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r === undefined ? 0.75 : r, metalness: 0.05 });
  function texOf(canvas) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; C.textures.push(t); return t; }
  function screen(canvas, w, h, x, y, z, tiltX, emissive, name, panel) {
    const t = texOf(canvas);
    const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
    if (!emissive) { m.dispose(); }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), emissive ? m : new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 }));
    mesh.position.set(x, y, z); mesh.rotation.x = tiltX || 0; mesh.userData = { panel, name, tex: t, canvas };
    C.group.add(mesh); if (panel) C.interactive.push(mesh);
    // bezel
    const bz = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, h + 0.03, 0.02), mat(0x1c2127)); bz.position.set(x, y, z - 0.012); bz.rotation.x = tiltX || 0; C.group.add(bz);
    return mesh;
  }
  C.build = function (type, parent) {
    if (C.group) { parent.remove(C.group); C.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    C.group = new THREE.Group(); C.interactive = []; C.textures = [];
    const big = type.id === 'a350';
    const g = C.group, panelC = 0x56636e, darkC = 0x3a4550, frameC = 0x2a3138, beige = 0x8f979e;
    const ds = big ? 0.235 : 0.19; // display size
    // ---- main instrument panel ----
    const mp = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.56, 0.06), mat(panelC)); mp.position.set(0, -0.31, -0.86); mp.rotation.x = -0.12; g.add(mp);
    const tilt = -0.12;
    const zS = -0.82, yS = -0.24;
    C.pfdL = screen(D.pfd.c, ds, ds, big ? -0.86 : -0.80, yS, zS, tilt, true, 'PFD', null);
    C.ndL = screen(D.nd.c, ds, ds, big ? -0.58 : -0.56, yS, zS, tilt, true, 'ND', null);
    C.ewd = screen(D.ewd.c, ds, ds, 0, yS + 0.01, zS - 0.005, tilt, true, 'EWD', null);
    C.ndR = screen(D.nd.c, ds, ds, big ? 0.58 : 0.56, yS, zS, tilt, true, 'ND', null);
    C.pfdR = screen(D.pfd.c, ds, ds, big ? 0.86 : 0.80, yS, zS, tilt, true, 'PFD', null);
    // lower centre: SD on pedestal top (A320 SD is below E/WD)
    C.sd = screen(D.sd.c, ds, ds, 0, yS - ds - 0.04, zS + 0.03, tilt - 0.15, true, 'SD', null);
    C.ctr = screen(P.ctr.c, 0.26, 0.2, -0.29, yS - 0.24, zS + 0.03, tilt - 0.1, false, 'CTR', P.ctr);
    // ---- glareshield + FCU ----
    const gs = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.3), mat(darkC)); gs.position.set(0, -0.06, -0.9); g.add(gs);
    C.fcu = screen(P.fcu.c, 1.12, 0.175, 0, -0.085, -0.745, -0.5, false, 'FCU', P.fcu);
    // ---- pedestal ----
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.32, 1.15), mat(darkC)); ped.position.set(0, -0.72, -0.25); g.add(ped);
    C.mcdu = screen(P.mcdu.c, 0.24, 0.32, -0.15, -0.54, -0.62, -1.05, false, 'MCDU', P.mcdu);
    C.mcdu2 = screen(P.mcdu.c, 0.24, 0.32, 0.15, -0.54, -0.62, -1.05, false, 'MCDU', P.mcdu);
    C.ped = screen(P.ped.c, 0.54, 0.34, 0, -0.555, -0.05, -Math.PI / 2 + 0.05, false, 'PED', P.ped);
    // thrust levers & flap/sb levers
    C.levers = [];
    for (let i = 0; i < 2; i++) { const piv = new THREE.Group(); piv.position.set(i ? 0.05 : -0.05, -0.56, -0.36); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.03), mat(0x2a2f34)); arm.position.y = 0.08; const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.05), mat(0x14181c)); h.position.y = 0.17; piv.add(arm, h); g.add(piv); C.levers.push(piv); }
    { const piv = new THREE.Group(); piv.position.set(0.22, -0.56, -0.3); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), mat(0x888888)); arm.position.y = 0.06; const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.03), mat(0xdddddd)); h.position.y = 0.13; piv.add(arm, h); g.add(piv); C.flapLever = piv; }
    { const piv = new THREE.Group(); piv.position.set(-0.22, -0.56, -0.38); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), mat(0x888888)); arm.position.y = 0.06; const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), mat(0x202020)); h.position.y = 0.13; piv.add(arm, h); g.add(piv); C.sbLever = piv; }
    // ---- overhead ----
    const oh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 1.2), mat(darkC)); oh.position.set(0, 0.74, -0.18); oh.rotation.x = 0.28; g.add(oh);
    C.ovh = screen(P.ovh.c, 1.1, 1.1, 0, 0.715, -0.18, Math.PI / 2 + 0.28, false, 'OVH', P.ovh);
    // ---- sidesticks ----
    C.sticks = [];
    for (const sx of [-1, 1]) { const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.4), mat(darkC)); base.position.set(sx * 0.98, -0.5, -0.32); g.add(base); const piv = new THREE.Group(); piv.position.set(sx * 0.98, -0.47, -0.36); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 10), mat(0x111111)); st.position.y = 0.07; const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.05, 4, 8), mat(0x181818)); grip.position.y = 0.15; piv.add(st, grip); g.add(piv); C.sticks.push(piv); }
    // ---- window frame (pillars) ----
    const fm = mat(frameC, 0.6);
    const pillar = (x1, y1, z1, x2, y2, z2, t) => { const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2); const len = a.distanceTo(b); const m = new THREE.Mesh(new THREE.BoxGeometry(t || 0.06, len, t || 0.06), fm); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); };
    // windshield: centre post, two side posts, top & bottom frames
    pillar(0, 0.04, -1.08, 0, 0.56, -0.9, 0.07);
    pillar(-0.78, 0.04, -0.98, -0.66, 0.56, -0.8, 0.09); pillar(0.78, 0.04, -0.98, 0.66, 0.56, -0.8, 0.09);
    pillar(-0.78, 0.56, -0.8, 0.78, 0.56, -0.8, 0.12); pillar(-0.8, 0.05, -1.02, 0.8, 0.05, -1.02, 0.08);
    // side windows: two each side
    for (const sx of [-1, 1]) { pillar(sx * 0.98, 0.0, -0.62, sx * 0.88, 0.52, -0.5, 0.08); pillar(sx * 1.02, 0.0, -0.05, sx * 0.92, 0.5, 0.05, 0.1); pillar(sx * 0.78, 0.56, -0.8, sx * 0.92, 0.5, 0.05, 0.08); pillar(sx * 0.8, 0.0, -1.0, sx * 1.02, 0.0, -0.05, 0.08); pillar(sx * 1.02, -0.05, -0.05, sx * 1.04, -0.05, 0.6, 0.1); }
    // side walls / sills / floor / back wall
    for (const sx of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.8, 1.9), mat(beige)); wall.position.set(sx * 1.06, -0.45, -0.1); g.add(wall);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 1.6), mat(darkC)); sill.position.set(sx * 0.97, -0.05, -0.25); g.add(sill);
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.9), mat(beige)); up.position.set(sx * 1.0, 0.5, 0.45); g.add(up);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 1.5), mat(beige)); roof.position.set(0, 0.86, 0.2); g.add(roof);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 0.05), mat(beige)); back.position.set(0, 0, 0.95); g.add(back);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 2.2), mat(0x2b3036)); floor.position.set(0, -1.0, -0.05); g.add(floor);
    // seats
    for (const sx of [-1, 1]) { const seat = new THREE.Group(); const sb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.75, 0.12), mat(0x30363c)); sb.position.set(0, -0.25, 0.35); const sp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), mat(0x30363c)); sp.position.set(0, -0.62, 0.1); seat.add(sb, sp); seat.position.x = sx * 0.55; g.add(seat); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    // lower everything below the overhead so the pilot's eye sits well above the glareshield
    for (const ch of g.children) { if (ch.position.y < 0.45) { ch.position.y -= 0.2; ch.position.z -= 0.06; } }
    parent.add(g);
    return g;
  };
  // update textures & animated parts
  let t0 = 0;
  C.update = function (st, dt, visible) {
    if (!C.group) return;
    C.group.visible = visible;
    t0 += dt;
    const f = st.fdm;
    // levers
    for (let i = 0; i < 2; i++) C.levers[i].rotation.x = -U.lerp(-0.45, 0.45, f.lever[i]) - (f.rev[i] ? 0.3 : 0);
    C.flapLever.rotation.x = -(-0.4 + f.flapLever * 0.2);
    C.sbLever.rotation.x = -(-0.3 + f.sbLever * 0.6) + (f.spoilersArmed ? 0.05 : 0);
    C.sticks[0].rotation.set(-f.in.pitch * 0.3, 0, -f.in.roll * 0.3);
    C.sticks[1].rotation.set(-f.in.pitch * 0.3, 0, -f.in.roll * 0.3);
  };
  C.needsTex = function () { for (const t of C.textures) t.needsUpdate = true; };
  // raycast helper: returns {mesh, x, y} canvas coords
  const ray = new THREE.Raycaster();
  C.pick = function (ndc, camera) {
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(C.interactive, false);
    if (!hits.length) return null;
    const h = hits[0]; const p = h.object.userData.panel; const uv = h.uv;
    return { panel: p, x: uv.x * p.w, y: (1 - uv.y) * p.h, mesh: h.object };
  };
  return C;
})();

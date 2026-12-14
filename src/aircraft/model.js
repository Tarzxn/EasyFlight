// ===== Procedural exterior aircraft models (A320neo / A350-1000) =====
FS.Model = (function () {
  const U = FS.U, V3 = THREE.Vector3;
  const LIVERIES = {
    harrowline: { name: 'Harrowline', body: '#f4f5f7', belly: '#c9ced6', tail: '#14284f', accent: '#e8a020', text: '#14284f', engine: '#14284f' },
    kestrel: { name: 'Kestrel Air', body: '#f2f2f2', belly: '#f2f2f2', tail: '#b3122e', accent: '#2b2b2b', text: '#b3122e', engine: '#d8d8d8' },
    meridia: { name: 'Meridia', body: '#eef3f6', belly: '#2a6f8f', tail: '#2a6f8f', accent: '#9fd3e6', text: '#2a6f8f', engine: '#2a6f8f' },
    solent: { name: 'Solent Connect', body: '#ffffff', belly: '#ffffff', tail: '#1f8a5b', accent: '#f2c230', text: '#1f8a5b', engine: '#f2c230' },
  };
  // NACA-style thickness distribution
  function thick(x, t) { return 5 * t * (0.2969 * Math.sqrt(x) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x); }
  const AF = 14; // points per surface
  function airfoilLoop(t, camber) {
    const pts = [];
    for (let i = 0; i <= AF; i++) { const x = 1 - (1 - Math.cos(i / AF * Math.PI)) / 2; pts.push([x, thick(x, t) + camber * 4 * x * (1 - x)]); } // upper TE->LE
    for (let i = 1; i < AF; i++) { const x = (1 - Math.cos(i / AF * Math.PI)) / 2; pts.push([x, -thick(x, t) + camber * 4 * x * (1 - x)]); } // lower LE->TE
    return pts;
  }
  // loft a surface through stations {le:V3, chord, t, cant (rad, 0 = horizontal span, PI/2 = vertical), camber}
  function loft(stations, closeTip) {
    const loops = stations.map(s => {
      const af = airfoilLoop(s.t, s.camber || 0);
      const n = new V3(-Math.sin(s.cant), Math.cos(s.cant), 0); // thickness direction
      return af.map(([x, y]) => new V3(s.le.x + n.x * y * s.chord, s.le.y + n.y * y * s.chord, s.le.z + x * s.chord));
    });
    const P = [], I = [], M = loops[0].length;
    loops.forEach(l => l.forEach(p => P.push(p.x, p.y, p.z)));
    for (let s = 0; s < loops.length - 1; s++) for (let i = 0; i < M; i++) {
      const a = s * M + i, b = s * M + (i + 1) % M, c = (s + 1) * M + i, d = (s + 1) * M + (i + 1) % M;
      I.push(a, c, b, b, c, d);
    }
    if (closeTip) { // fan cap
      const base = (loops.length - 1) * M; const cIdx = P.length / 3; const c = loops[loops.length - 1].reduce((acc, p) => acc.add(p), new V3()).multiplyScalar(1 / M); P.push(c.x, c.y, c.z);
      for (let i = 0; i < M; i++) I.push(base + i, base + (i + 1) % M, cIdx);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    return g;
  }
  function mirrorX(g) { const m = g.clone(); m.scale(-1, 1, 1); const idx = m.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } m.computeVertexNormals(); return m; }
  // ----- fuselage -----
  function fuselageGeo(t) {
    const g = t.geom, L = g.len, R = g.dia / 2;
    const z0 = -L * 0.47, z1 = L * 0.53, noseL = g.noseLen, tailL = g.tailLen;
    const stations = [];
    const NS = 70;
    for (let i = 0; i <= NS; i++) {
      const z = z0 + (z1 - z0) * Math.pow(i / NS, 1.0);
      let rx = R, top = R, bot = -R;
      const dn = z - z0;
      if (dn < noseL) { const tt = dn / noseL; const e = Math.sqrt(1 - Math.pow(1 - tt, 2.2)); rx = R * e; top = R * Math.sqrt(1 - Math.pow(1 - tt, 1.6)) * 1.0 - R * 0.12 * (1 - tt); bot = -R * e * 0.95 - R * 0.05 * tt; if (tt < 0.02) { rx = R * 0.12; top = R * 0.02; bot = -R * 0.1; } }
      const dt = z - (z1 - tailL);
      if (dt > 0) { const tt = Math.min(1, dt / tailL); rx = R * (1 - 0.86 * Math.pow(tt, 1.25)); top = R - R * 0.55 * Math.pow(tt, 2.2); bot = -R + R * 1.33 * Math.pow(tt, 1.15); }
      stations.push({ z, rx, top, bot });
    }
    const NR = 36, P = [], UV = [], I = [];
    stations.forEach((s, si) => {
      const cy = (s.top + s.bot) / 2, ry = Math.max(0.05, (s.top - s.bot) / 2);
      for (let k = 0; k <= NR; k++) {
        const th = k / NR * Math.PI * 2; // 0 = right side, PI/2 = top
        P.push(Math.cos(th) * s.rx, cy + Math.sin(th) * ry, s.z); UV.push((s.z - z0) / L, k / NR);
      }
    });
    for (let s = 0; s < stations.length - 1; s++) for (let k = 0; k < NR; k++) {
      const a = s * (NR + 1) + k, b = a + 1, c = a + NR + 1, d = c + 1; I.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I); geo.computeVertexNormals();
    return { geo, z0, z1, R, stations };
  }
  function liveryTexture(t, L, fus) {
    const W = 4096, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const G = t.geom, len = G.len, R = G.dia / 2;
    const vOf = (th) => (th / (Math.PI * 2)) * H; // texture v row
    const uOf = (z) => (z - fus.z0) / len * W;
    g.fillStyle = L.body; g.fillRect(0, 0, W, H);
    // belly (around 3PI/2)
    g.fillStyle = L.belly; g.fillRect(0, vOf(Math.PI * 1.5 - 0.95), W, vOf(1.9));
    // accent stripe along lower fuselage both sides
    g.fillStyle = L.accent;
    const sw = vOf(0.06);
    g.fillRect(uOf(fus.z0 + G.noseLen * 0.9), vOf(Math.PI * 2 - 0.42), W, sw); g.fillRect(uOf(fus.z0 + G.noseLen * 0.9), vOf(Math.PI + 0.36), W, sw);
    // tail colour sweep on rear fuselage (upper)
    g.fillStyle = L.tail; g.beginPath(); const zt = fus.z1 - G.tailLen * 0.85; g.moveTo(uOf(zt), vOf(Math.PI / 2)); g.lineTo(W, vOf(0.2)); g.lineTo(W, vOf(Math.PI - 0.2)); g.closePath(); g.fill();
    // windows
    const nWin = G.windows; const wz0 = fus.z0 + G.noseLen + 1.2, wz1 = fus.z1 - G.tailLen + 1.5; const pitch = (wz1 - wz0) / nWin;
    const thR = Math.asin(0.22), thL = Math.PI - Math.asin(0.22);
    g.fillStyle = '#1b222b';
    const wh = vOf(0.11), ww = Math.max(8, (0.24 / len) * W);
    for (let i = 0; i < nWin; i++) { const z = wz0 + i * pitch; if (Math.abs(z - (G.wingX + 1)) < 1.6 && i % 9 === 4) continue; for (const th of [thR, thL]) { g.beginPath(); const x = uOf(z), y = vOf(th) - wh / 2; if (g.roundRect) g.roundRect(x, y, ww, wh, 6); else g.rect(x, y, ww, wh); g.fill(); } }
    // doors
    g.strokeStyle = 'rgba(60,70,80,0.75)'; g.lineWidth = 3;
    const doorZ = [fus.z0 + G.noseLen + 0.4, G.wingX - 0.5, G.wingX + 2.8, fus.z1 - G.tailLen + 0.6]; if (G.doors > 4) doorZ.splice(1, 0, (doorZ[0] + G.wingX) / 2, G.wingX - (G.wingX - doorZ[0]) * 0.25);
    for (const z of doorZ) for (const th of [thR - 0.05, thL + 0.05]) { const x = uOf(z), y0 = vOf(th) - vOf(0.32); g.strokeRect(x, Math.min(y0, y0 + vOf(0.55)), (1.0 / len) * W, vOf(0.55)); }
    // titles (both sides)
    g.fillStyle = L.text; g.font = `bold ${Math.round(vOf(0.2))}px Arial, sans-serif`; g.textBaseline = 'middle';
    const tz = fus.z0 + G.noseLen + len * 0.08;
    // right side: viewed from right, nose on the right => text must be mirrored along u
    g.save(); g.translate(uOf(tz) + W * 0.22, vOf(0.44)); g.scale(-1, -1); g.textAlign = 'left'; g.fillText(L.name.toUpperCase(), 0, 0); g.restore();
    g.save(); g.translate(uOf(tz), vOf(Math.PI - 0.44)); g.scale(1, -1); g.textAlign = 'left'; g.fillText(L.name.toUpperCase(), 0, 0); g.restore();
    // cockpit windows
    const cz = fus.z0 + G.noseLen * (t.id === 'a350' ? 0.58 : 0.62);
    if (t.id === 'a350') { g.fillStyle = '#0b0d10'; g.beginPath(); g.moveTo(uOf(cz - 1.1), vOf(0.62)); g.lineTo(uOf(cz + 1.0), vOf(0.55)); g.lineTo(uOf(cz + 1.4), vOf(Math.PI - 0.55)); g.lineTo(uOf(cz - 1.1), vOf(Math.PI - 0.62)); g.closePath(); g.fill(); }
    g.fillStyle = '#141a22';
    const cw = [[cz - 0.9, 0.95, 1.35], [cz - 0.1, 0.7, 0.95], [cz + 0.55, 0.62, 0.78]];
    for (const [z, t0, t1] of cw) { g.fillRect(uOf(z), vOf(t0), (0.75 / len) * W, vOf(t1 - t0)); g.fillRect(uOf(z), vOf(Math.PI - t1), (0.75 / len) * W, vOf(t1 - t0)); }
    g.fillRect(uOf(cz - 1.0), vOf(1.25), (0.9 / len) * W, vOf(Math.PI - 2.5)); // windscreen
    // radome (A320 often grey-ish)
    g.fillStyle = 'rgba(120,125,130,0.25)'; g.fillRect(0, 0, uOf(fus.z0 + G.noseLen * 0.28), H);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex;
  }
  function tailTexture(L) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
    g.fillStyle = L.tail; g.fillRect(0, 0, 512, 512);
    // abstract logo: three arcs (original design)
    g.strokeStyle = L.accent; g.lineCap = 'round';
    for (let i = 0; i < 3; i++) { g.lineWidth = 26 - i * 6; g.beginPath(); g.arc(300, 380, 120 + i * 55, Math.PI * 1.1, Math.PI * 1.65); g.stroke(); }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(300, 260, 24, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function fanTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#1a1c1f'; g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    for (let i = 0; i < 18; i++) { g.rotate(Math.PI * 2 / 18); g.fillStyle = '#5b6168'; g.beginPath(); g.moveTo(14, -4); g.quadraticCurveTo(80, -24, 126, -10); g.lineTo(126, 6); g.quadraticCurveTo(80, -6, 14, 6); g.fill(); }
    g.fillStyle = '#c9ccd0'; g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); for (let a = 0; a < 6; a += 0.1) { const r = 2 + a * 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // ----- build -----
  function build(t, liveryKey) {
    const L = LIVERIES[liveryKey] || LIVERIES.harrowline;
    const G = t.geom, R = G.dia / 2;
    const root = new THREE.Group(); root.name = t.id;
    const parts = {};
    const fus = fuselageGeo(t);
    const bodyMat = new THREE.MeshStandardMaterial({ map: liveryTexture(t, L, fus), metalness: 0.25, roughness: 0.38 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.35, roughness: 0.45 });
    const wingMatDark = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.3, roughness: 0.5 });
    const engMat = new THREE.MeshStandardMaterial({ color: L.engine, metalness: 0.3, roughness: 0.35 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xb0b4b8, metalness: 0.85, roughness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x202224, metalness: 0.2, roughness: 0.7 });
    const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    const fuselage = new THREE.Mesh(fus.geo, bodyMat); fuselage.castShadow = true; fuselage.receiveShadow = true; root.add(fuselage); parts.fuselage = fuselage;
    // ----- wings -----
    const half = t.b / 2;
    const leSweep = (G.sweep + 2.5) * U.DEG, dih = G.dihedral * U.DEG;
    const leRootZ = G.wingX - G.wingRootC * 0.55;
    const xKink = R + (half - R) * 0.32;
    const tipLeZ = leRootZ + (half - R) * Math.tan(leSweep);
    const teRootZ = leRootZ + G.wingRootC;
    const teKinkZ = teRootZ + (xKink - R) * 0.06;
    const teTipZ = tipLeZ + G.wingTipC;
    const wingY = (x) => G.wingY + (x - R) * Math.tan(dih);
    const leZ = (x) => leRootZ + (x - R) * Math.tan(leSweep);
    const teZ = (x) => x < xKink ? U.lerp(teRootZ, teKinkZ, (x - R) / (xKink - R)) : U.lerp(teKinkZ, teTipZ, (x - xKink) / (half - xKink));
    const ws = [];
    const NSp = 10;
    for (let i = 0; i <= NSp; i++) { const x = R * 0.7 + (half - R * 0.7) * (i / NSp); const lz = leZ(Math.max(x, R)); ws.push({ le: new V3(x, wingY(Math.max(x, R)), lz), chord: teZ(Math.max(x, R)) - lz, t: U.lerp(0.15, 0.095, i / NSp), cant: dih, camber: 0.02 }); }
    // wingtip device
    const tip = ws[ws.length - 1];
    if (G.tipType === 'sharklet') {
      const hgt = 2.45, n = 6;
      for (let i = 1; i <= n; i++) { const a = i / n; const cant = U.lerp(dih, 78 * U.DEG, Math.min(1, a * 1.6)); const r = 0.9; const x = tip.le.x + r * Math.sin(Math.min(a * 1.6, 1) * Math.PI / 2) * 0.9 + (a > 0.6 ? (a - 0.6) * 0.4 : 0); const y = tip.le.y + (a < 0.6 ? r * (1 - Math.cos(a / 0.6 * Math.PI / 2)) : r + (a - 0.6) / 0.4 * (hgt - r)); ws.push({ le: new V3(x, y, tip.le.z + a * 2.2), chord: U.lerp(tip.chord, 0.75, a), t: 0.08, cant, camber: 0 }); }
    } else { // A350 curved tip
      const n = 7;
      for (let i = 1; i <= n; i++) { const a = i / n; const cant = U.lerp(dih, 55 * U.DEG, a * a); ws.push({ le: new V3(tip.le.x + a * 2.6, tip.le.y + a * a * 2.4, tip.le.z + a * a * 4.2), chord: U.lerp(tip.chord, 0.6, a), t: 0.08, cant, camber: 0.01 }); }
    }
    const wingR = loft(ws, true), wingL = mirrorX(wingR);
    const wR = new THREE.Mesh(wingR, wingMat), wL = new THREE.Mesh(wingL, wingMat); wR.castShadow = wL.castShadow = true; wR.receiveShadow = wL.receiveShadow = true; root.add(wR, wL);
    parts.wingEdge = { half, tipX: tip.le.x, tipY: tip.le.y, tipZ: tip.le.z };
    // wing-body fairing (belly)
    const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), bodyMat); fair.scale.set(R * 1.02, R * 0.55, G.wingRootC * 0.85); fair.position.set(0, -R * 0.6, G.wingX + 0.3); root.add(fair);
    // ----- control surfaces -----
    const surfMat = wingMatDark;
    function panelAt(x0, x1, zFrac0, zFrac1, thickness, mat) {
      // flat panel following wing planform between spanwise x0..x1 and chordwise fractions
      const P = [], I = [];
      const pts = [[x0, zFrac0], [x1, zFrac0], [x1, zFrac1], [x0, zFrac1]];
      for (const s of [1, -1]) for (const [x, f] of pts) { const lz = leZ(x), ch = teZ(x) - lz; P.push(x, wingY(x) + s * thickness * 0.5, lz + ch * f); }
      const quads = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
      for (const q of quads) I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      return g;
    }
    function hinged(geo, hingeA, hingeB, mat, mirror) {
      // pivot group positioned at hingeA, axis along hingeB-hingeA
      let g2 = geo; if (mirror) g2 = mirrorX(geo);
      const a = mirror ? new V3(-hingeA.x, hingeA.y, hingeA.z) : hingeA.clone(), b = mirror ? new V3(-hingeB.x, hingeB.y, hingeB.z) : hingeB.clone();
      g2.translate(-a.x, -a.y, -a.z);
      const m = new THREE.Mesh(g2, mat); m.castShadow = true;
      const piv = new THREE.Group(); piv.position.copy(a); piv.add(m); piv.userData.axis = b.clone().sub(a).normalize(); root.add(piv); return piv;
    }
    const hingePt = (x, f) => { const lz = leZ(x); return new V3(x, wingY(x), lz + (teZ(x) - lz) * f); };
    const spans = { flapIn: [R + 0.3, xKink], flapOut: [xKink + 0.3, R + (half - R) * 0.72], ail: [R + (half - R) * 0.74, R + (half - R) * 0.93] };
    parts.flaps = []; parts.ailerons = []; parts.spoilers = []; parts.slats = [];
    for (const side of [1, -1]) {
      for (const k of ['flapIn', 'flapOut']) { const [x0, x1] = spans[k]; const geo = panelAt(x0, x1, 0.70, 0.99, 0.12, surfMat); const p = hinged(geo, hingePt(x0, 0.7), hingePt(x1, 0.7), surfMat, side < 0); p.userData.side = side; p.userData.base = p.position.clone(); parts.flaps.push(p); }
      { const [x0, x1] = spans.ail; const geo = panelAt(x0, x1, 0.78, 1.0, 0.10, surfMat); const p = hinged(geo, hingePt(x0, 0.78), hingePt(x1, 0.78), surfMat, side < 0); p.userData.side = side; parts.ailerons.push(p); }
      const nSp = 5; for (let i = 0; i < nSp; i++) { const x0 = xKink - 1 + i * (spans.flapOut[1] - xKink + 1) / nSp, x1 = x0 + (spans.flapOut[1] - xKink + 1) / nSp - 0.15; const geo = panelAt(x0, x1, 0.62, 0.74, 0.06, wingMat); geo.translate(0, 0.22 * (1 - i * 0.1) * (side), 0); if (side < 0) geo.translate(0, 0.44 * (1 - i * 0.1), 0); const p = hinged(geo, hingePt(x0, 0.62).add(new V3(0, 0.2, 0)), hingePt(x1, 0.62).add(new V3(0, 0.2, 0)), wingMat, side < 0); p.userData.side = side; p.userData.idx = i; parts.spoilers.push(p); }
      { const x0 = R + 1, x1 = R + (half - R) * 0.95; const geo = panelAt(x0, x1, -0.02, 0.10, 0.2, wingMat); const p = hinged(geo, hingePt(x0, 0.1), hingePt(x1, 0.1), wingMat, side < 0); p.userData.side = side; p.userData.base = p.position.clone(); parts.slats.push(p); }
    }
    parts.flapGeom = { chordAt: (x) => teZ(x) - leZ(x) };
    // ----- engines -----
    parts.fans = [];
    const fanTex = fanTexture();
    for (const side of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(side * t.eng.y, t.eng.yOff, G.engX);
      const rI = G.engR, l = G.engLen;
      const prof = [[rI * 0.78, -l * 0.5], [rI * 0.98, -l * 0.47], [rI * 1.02, -l * 0.42], [rI * 1.03, -l * 0.25], [rI * 0.98, l * 0.05], [rI * 0.86, l * 0.3], [rI * 0.72, l * 0.42], [rI * 0.70, l * 0.45]].map(([r, z]) => new THREE.Vector2(r, z));
      const ng = new THREE.LatheGeometry(prof, 32); ng.rotateX(Math.PI / 2); ng.scale(1, 1, -1); ng.rotateY(0);
      // lathe is around Y; after rotateX(PI/2) axis is Z
      const nac = new THREE.Mesh(ng, engMat); nac.castShadow = true; eg.add(nac);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(rI * 0.8, rI * 0.8, l * 0.5, 24, 1, true), dark); inner.rotation.x = Math.PI / 2; inner.position.z = -l * 0.25; inner.material.side = THREE.DoubleSide; eg.add(inner);
      const fanMat = new THREE.MeshStandardMaterial({ map: fanTex, roughness: 0.6, metalness: 0.4 });
      const fan = new THREE.Mesh(new THREE.CircleGeometry(rI * 0.8, 32), fanMat); fan.position.z = -l * 0.36; fan.rotation.y = Math.PI; eg.add(fan); parts.fans.push(fan);
      const spin = new THREE.Mesh(new THREE.ConeGeometry(rI * 0.22, rI * 0.5, 16), metal); spin.rotation.x = -Math.PI / 2; spin.position.z = -l * 0.36 - rI * 0.25; eg.add(spin);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(rI * 0.5, rI * 0.32, l * 0.45, 20), metal); core.rotation.x = Math.PI / 2; core.position.z = l * 0.6; eg.add(core);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rI * 0.3, rI * 0.8, 16), dark); cone.rotation.x = Math.PI / 2; cone.position.z = l * 0.95; eg.add(cone);
      // pylon
      const wy = wingY(Math.abs(t.eng.y)), wz = leZ(Math.abs(t.eng.y));
      const pyH = wy - t.eng.yOff - rI * 0.85, pyL = l * 0.9 + (G.engX - wz) * 0;
      const py = new THREE.Mesh(new THREE.BoxGeometry(0.45, Math.max(0.5, pyH + 0.4), l * 1.05), wingMat); py.position.set(0, rI * 0.85 + pyH / 2, l * 0.15); py.castShadow = true; eg.add(py);
      root.add(eg); if (side > 0) parts.engR = eg; else parts.engL = eg;
    }
    // ----- tail -----
    const tz0 = fus.z1 - G.tailLen * 0.62;
    const stabRootC = G.wingRootC * 0.62, stabTipC = stabRootC * 0.38, stSw = 32 * U.DEG, stHalf = G.stabSpan / 2;
    const stY = R * 0.15;
    const sst = []; for (let i = 0; i <= 5; i++) { const a = i / 5, x = 0.4 + (stHalf - 0.4) * a; sst.push({ le: new V3(x, stY + x * Math.tan(6 * U.DEG), G.stabX - stabRootC * 0.3 + x * Math.tan(stSw) - 2), chord: U.lerp(stabRootC, stabTipC, a), t: 0.1, cant: 6 * U.DEG, camber: -0.01 }); }
    const sR = loft(sst, true); const stabR = new THREE.Mesh(sR, wingMat), stabL = new THREE.Mesh(mirrorX(sR), wingMat); stabR.castShadow = stabL.castShadow = true; root.add(stabR, stabL);
    parts.elevators = [];
    for (const side of [1, -1]) {
      const s0 = sst[0], s1 = sst[sst.length - 1];
      const P = [], ch0 = s0.chord, ch1 = s1.chord;
      const pts = [new V3(s0.le.x, s0.le.y, s0.le.z + ch0 * 0.72), new V3(s1.le.x, s1.le.y, s1.le.z + ch1 * 0.72), new V3(s1.le.x, s1.le.y, s1.le.z + ch1 * 1.0), new V3(s0.le.x, s0.le.y, s0.le.z + ch0 * 1.0)];
      const geo = new THREE.BufferGeometry(); const arr = []; for (const s of [0.06, -0.06]) for (const p of pts) arr.push(p.x, p.y + s, p.z);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.setIndex([0, 1, 2, 0, 2, 3, 7, 6, 5, 7, 5, 4, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7]); geo.computeVertexNormals();
      const p = hinged(geo, pts[0], pts[1], wingMatDark, side < 0); parts.elevators.push(p);
    }
    // fin
    const finRootC = G.wingRootC * 0.95, finTipC = finRootC * 0.42, finSw = 38 * U.DEG;
    const fst = []; for (let i = 0; i <= 6; i++) { const a = i / 6, y = R * 0.5 + G.finH * a; fst.push({ le: new V3(0, y, G.finX - finRootC * 0.55 + (y - R * 0.5) * Math.tan(finSw) - 1.5), chord: U.lerp(finRootC, finTipC, a), t: 0.11, cant: Math.PI / 2 }); }
    const finG = loft(fst, true);
    // UVs for tail texture (planar projection side view)
    const fp = finG.attributes.position, fuv = []; const zmin = fst[0].le.z, zmax = fst[6].le.z + fst[6].chord; for (let i = 0; i < fp.count; i++) fuv.push((fp.getZ(i) - zmin) / (zmax - zmin), (fp.getY(i) - R * 0.5) / G.finH);
    finG.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
    const finMat = new THREE.MeshStandardMaterial({ map: tailTexture(L), metalness: 0.25, roughness: 0.4 });
    const fin = new THREE.Mesh(finG, finMat); fin.castShadow = true; root.add(fin);
    { const s0 = fst[0], s1 = fst[6]; const pts = [new V3(0, s0.le.y, s0.le.z + s0.chord * 0.7), new V3(0, s1.le.y, s1.le.z + s1.chord * 0.7), new V3(0, s1.le.y, s1.le.z + s1.chord), new V3(0, s0.le.y, s0.le.z + s0.chord)];
      const geo = new THREE.BufferGeometry(); const arr = []; for (const s of [0.07, -0.07]) for (const p of pts) arr.push(p.x + s, p.y, p.z);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6]); geo.computeVertexNormals();
      parts.rudder = hinged(geo, pts[0], pts[1], finMat, false); }
    parts.finTop = new V3(0, fst[6].le.y, fst[6].le.z + fst[6].chord * 0.5);
    // ----- landing gear -----
    const gear = t.gear;
    function wheelSet(n, r, w, spacing) { const g = new THREE.Group(); for (let i = 0; i < n; i++) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), tire); wh.rotation.z = Math.PI / 2; wh.position.x = (i % 2 ? 1 : -1) * spacing; const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 1.02, 12), metal); hub.rotation.z = Math.PI / 2; hub.position.copy(wh.position); g.add(wh, hub); } return g; }
    const nwR = t.id === 'a350' ? 0.6 : 0.38, mwR = t.id === 'a350' ? 0.7 : 0.6;
    // nose
    const ng = new THREE.Group(); const nTop = -R * 0.85;
    const nStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, (nTop - gear.nose[1] - nwR), 10), metal); nStrut.position.y = -(nTop - gear.nose[1] - nwR) / 2; ng.add(nStrut);
    const nw = wheelSet(2, nwR, 0.32, 0.32); nw.position.y = -(nTop - gear.nose[1] - nwR); ng.add(nw);
    const nPiv = new THREE.Group(); nPiv.position.set(0, nTop, gear.nose[2]); nPiv.add(ng); root.add(nPiv); parts.noseGear = nPiv; parts.noseWheels = ng;
    parts.mainGear = [];
    for (const side of [1, -1]) {
      const mg = new THREE.Group(); const top = G.wingY - 0.2;
      const len = top - gear.main[1] - mwR;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, len, 10), metal); st.position.y = -len / 2; mg.add(st);
      if (t.id === 'a350') { const bogie = new THREE.Group(); for (const dz of [-1.6, 0, 1.6]) { const ws = wheelSet(2, mwR, 0.5, 0.55); ws.position.z = dz; bogie.add(ws); } const beam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 3.6), metal); bogie.add(beam); bogie.position.y = -len; mg.add(bogie); }
      else { const ws = wheelSet(2, mwR, 0.4, 0.46); ws.position.y = -len; mg.add(ws); }
      const piv = new THREE.Group(); piv.position.set(side * gear.main[0], top, gear.main[2]); piv.add(mg); piv.userData.side = side; root.add(piv); parts.mainGear.push(piv);
    }
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    // ----- lights -----
    const lights = new THREE.Group(); root.add(lights);
    const mkSprite = (color, size) => { const m = new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }); const s = new THREE.Sprite(m); s.scale.set(size, size, 1); lights.add(s); return s; };
    const wtR = new V3(tip.le.x + 0.2, tip.le.y + 0.1, tip.le.z + 0.5), wtL = wtR.clone(); wtL.x *= -1;
    parts.navR = mkSprite(0x22ff44, 2.2); parts.navR.position.copy(wtR);
    parts.navL = mkSprite(0xff2222, 2.2); parts.navL.position.copy(wtL);
    parts.navT = mkSprite(0xffffff, 1.6); parts.navT.position.set(0, R * 0.2, fus.z1 - 0.2);
    parts.strobeR = mkSprite(0xffffff, 6); parts.strobeR.position.copy(wtR).add(new V3(0, 0, 0.6));
    parts.strobeL = mkSprite(0xffffff, 6); parts.strobeL.position.copy(wtL).add(new V3(0, 0, 0.6));
    parts.strobeT = mkSprite(0xffffff, 5); parts.strobeT.position.set(0, R * 0.25, fus.z1 + 0.2);
    parts.beaconTop = mkSprite(0xff2010, 3.2); parts.beaconTop.position.set(0, R + 0.25, G.wingX);
    parts.beaconBot = mkSprite(0xff2010, 3.2); parts.beaconBot.position.set(0, -R - 0.25, G.wingX + 2);
    parts.landL = mkSprite(0xfff4dd, 5); parts.landL.position.set(-R - 1.5, G.wingY, leZ(R + 1.5) + 0.3);
    parts.landR = mkSprite(0xfff4dd, 5); parts.landR.position.set(R + 1.5, G.wingY, leZ(R + 1.5) + 0.3);
    parts.taxiL = mkSprite(0xffffff, 3); parts.taxiL.position.set(0, nTop - 0.8, gear.nose[2] - 0.3);
    // spot light for landing lights
    const spot = new THREE.SpotLight(0xfff2dd, 0, 1600, 0.22, 0.6, 1.2); spot.position.set(0, nTop, gear.nose[2] - 2); spot.target.position.set(0, -60, gear.nose[2] - 600); root.add(spot, spot.target); parts.spot = spot;
    const logo = new THREE.PointLight(0xffffff, 0, 14, 2); logo.position.set(0, R + 2, fus.z1 - G.tailLen * 0.3); root.add(logo); parts.logo = logo;
    parts.lights = lights; parts.cockpitZ = fus.z0 + G.noseLen * 0.6;
    root.userData.parts = parts; root.userData.fus = fus;
    return root;
  }
  let _glow;
  function glowTex() { if (_glow) return _glow; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); _glow = new THREE.CanvasTexture(c); return _glow; }
  // ----- animate from state -----
  const _q = new THREE.Quaternion();
  function animate(root, st, dt, time, night) {
    const P = root.userData.parts;
    // flaps (Fowler motion): extend aft + rotate down
    const fp = st.flapPos || 0, flapAng = [0, 0, 10, 15, 20, 40][Math.min(5, Math.round(fp))] * U.DEG; // approx per conf
    const flapFrac = fp < 1 ? 0 : (fp - 1) / 4;
    const ang = U.lerp(0, 40 * U.DEG, Math.pow(flapFrac, 1.2)) * (fp >= 2 ? 1 : 0.3);
    for (const f of P.flaps) { const ax = f.userData.axis; f.quaternion.setFromAxisAngle(ax, ang * (f.userData.side > 0 ? 1 : -1) * -1); const ext = Math.min(1, flapFrac * 1.6) * 1.4; f.position.copy(f.userData.base).add(new V3(0, -ext * 0.25, ext)); }
    const slatExt = Math.min(1, fp) ;
    for (const s of P.slats) { s.position.copy(s.userData.base).add(new V3(0, -0.25 * slatExt, -0.45 * slatExt)); s.quaternion.setFromAxisAngle(s.userData.axis, 18 * U.DEG * slatExt * (s.userData.side > 0 ? 1 : -1)); }
    // ailerons (da positive = roll right => right aileron up)
    for (const a of P.ailerons) { const side = a.userData.side; const d = (st.da || 0) * side; a.quaternion.setFromAxisAngle(a.userData.axis, d * (side > 0 ? 1 : -1)); }
    // spoilers
    for (const s of P.spoilers) { const side = s.userData.side; let d = (st.spoilers || 0) * 50 * U.DEG; const rs = st.rollSpoiler || 0; if ((rs > 0 && side > 0) || (rs < 0 && side < 0)) d = Math.max(d, Math.abs(rs) * 35 * U.DEG * (s.userData.idx > 0 ? 1 : 0)); s.quaternion.setFromAxisAngle(s.userData.axis, -d * (side > 0 ? 1 : -1)); }
    // elevators (de positive nose up => trailing edge up)
    for (const e of P.elevators) e.quaternion.setFromAxisAngle(e.userData.axis, -(st.de || 0) * 0.9 * (e.userData.axis.x > 0 ? 1 : -1));
    P.rudder.quaternion.setFromAxisAngle(P.rudder.userData.axis, -(st.dr || 0));
    // gear: retract main inward, nose forward
    const gp = st.gearPos === undefined ? 1 : st.gearPos;
    for (const g of P.mainGear) { g.rotation.z = -(1 - gp) * Math.PI / 2 * g.userData.side; g.visible = gp > 0.02; }
    P.noseGear.rotation.x = -(1 - gp) * Math.PI / 2; P.noseGear.visible = gp > 0.02;
    P.noseWheels.rotation.y = -(st.nws || 0);
    // fans
    const n1 = st.n1 || [0, 0];
    P.fans.forEach((f, i) => { f.rotation.z += (n1[1 - i] || 0) * 0.016 * 60 * dt * (i ? 1 : -1); });
    // lights
    const L = st.lights || {};
    const strobeOn = L.strobe && (time % 1.0 < 0.05 || (time % 1.0 > 0.12 && time % 1.0 < 0.16));
    const beaconOn = L.beacon && (time % 1.2 < 0.12);
    P.navR.visible = P.navL.visible = P.navT.visible = !!L.nav;
    P.strobeR.visible = P.strobeL.visible = P.strobeT.visible = !!strobeOn;
    P.beaconTop.visible = P.beaconBot.visible = !!beaconOn;
    P.landL.visible = P.landR.visible = !!L.landing; P.taxiL.visible = !!L.taxi;
    P.spot.intensity = (L.landing ? 1 : 0) * (L.taxi ? 1.3 : 1) * 4e5 * (0.3 + night) + (L.taxi && !L.landing ? 1.5e5 : 0);
    P.logo.intensity = L.logo ? 60 * night : 0;
    const sc = 0.6 + night * 0.9; P.lights.children.forEach(s => { if (s.material) s.material.opacity = Math.min(1, sc); });
  }
  return { build, animate, LIVERIES };
})();

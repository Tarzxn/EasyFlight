// ===== World: ground queries, water, scenery (trees, buildings, roads, town lights) =====
FS.World = (function () {
  const U = FS.U, Tn = FS.Terrain, AP = FS.Airports;
  const W = {};
  W.groundHeight = function (x, z) {
    const p = AP.pavedAt(x, z);
    if (p) return p.ap.elev + 0.1;
    return Tn.height(x, z);
  };
  W.surfaceType = function (x, z) {
    const p = AP.pavedAt(x, z); if (p) return 'asphalt';
    const h = Tn.height(x, z); return h < 0 ? 'water' : 'grass';
  };
  // ---------- water ----------
  function waterNormalTex() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const img = g.createImageData(S, S);
    const n = FS.Noise.make(31); const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = x / S * Math.PI * 2, b = y / S * Math.PI * 2; let v = 0, amp = 1;
      for (let o = 0; o < 4; o++) { const f = 1.5 * (1 << o); v += amp * n.n2(Math.cos(a) * f + 7 * o, Math.sin(a) * f + Math.cos(b) * f * 1.3 + Math.sin(b) * f); amp *= 0.5; }
      hgt[y * S + x] = v;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const hx = hgt[y * S + (x + 1) % S] - hgt[y * S + (x - 1 + S) % S], hy = hgt[((y + 1) % S) * S + x] - hgt[((y - 1 + S) % S) * S + x];
      let nx = -hx * 2.5, ny = -hy * 2.5, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * S + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  W.initWater = function (scene) {
    const nt = waterNormalTex();
    const mat = new THREE.MeshStandardMaterial({ color: 0x0e3a4a, roughness: 0.12, metalness: 0.0, normalMap: nt, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.88, envMapIntensity: 1.0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = { value: 0 }; W._waterShader = sh;
      sh.fragmentShader = 'uniform float uT;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D( normalMap, vNormalMapUv + vec2(uT*0.004, uT*0.0025) ).xyz * 2.0 - 1.0;
        vec3 mapN2 = texture2D( normalMap, vNormalMapUv * 0.31 + vec2(-uT*0.0017, uT*0.0021) ).xyz * 2.0 - 1.0;
        mapN = normalize(mapN + mapN2 * 0.8);
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );`);
    };
    const geo = new THREE.PlaneGeometry(400000, 400000, 1, 1); geo.rotateX(-Math.PI / 2);
    // uv in world metres / 60 for tiling
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 400000 / 60, uv.getY(i) * 400000 / 60);
    geo.computeTangents && false;
    const m = new THREE.Mesh(geo, mat); m.position.y = 0; m.renderOrder = 0; m.receiveShadow = false;
    scene.add(m); W.water = m; W.waterMat = mat;
  };
  // ---------- trees & buildings (camera-local instancing) ----------
  const CELL = 1000;
  const cells = new Map();
  let scene, treeGeoC, treeGeoD, treeMat, houseGeo, towerGeo, bldgMat;
  W.treeDensity = 1; W.sceneryRadius = 3800;
  function makeGeos() {
    // conifer: trunk + 2 cones
    const parts = [];
    const tr = new THREE.CylinderGeometry(0.25, 0.35, 3, 5); tr.translate(0, 1.5, 0); parts.push(tr);
    const c1 = new THREE.ConeGeometry(2.6, 7, 7); c1.translate(0, 6, 0); parts.push(c1);
    const c2 = new THREE.ConeGeometry(1.8, 5, 7); c2.translate(0, 9.5, 0); parts.push(c2);
    treeGeoC = mergeGeos(parts, [[0.32, 0.22, 0.14], [0.16, 0.28, 0.14], [0.18, 0.32, 0.16]]);
    const tr2 = new THREE.CylinderGeometry(0.3, 0.4, 3.5, 5); tr2.translate(0, 1.75, 0);
    const crown = new THREE.IcosahedronGeometry(3.4, 0); crown.scale(1, 0.9, 1); crown.translate(0, 6.2, 0);
    treeGeoD = mergeGeos([tr2, crown], [[0.35, 0.25, 0.16], [0.26, 0.36, 0.15]]);
    treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // house: box + gable roof
    const hb = new THREE.BoxGeometry(1, 1, 1); hb.translate(0, 0.5, 0);
    const roof = new THREE.CylinderGeometry(0.62, 0.62, 1.04, 3, 1); roof.rotateZ(Math.PI / 2); roof.scale(1, 0.55, 1); roof.translate(0, 1.15, 0); roof.rotateY(Math.PI / 2);
    houseGeo = mergeGeos([hb, roof], [[0.85, 0.82, 0.76], [0.55, 0.25, 0.2]]);
    towerGeo = new THREE.BoxGeometry(1, 1, 1); towerGeo.translate(0, 0.5, 0);
    const cols = []; for (let i = 0; i < towerGeo.attributes.position.count; i++) cols.push(0.7, 0.72, 0.75); towerGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    // window emissive texture
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
    for (let y = 4; y < 64; y += 10) for (let x = 3; x < 64; x += 8) { if (Math.random() < 0.55) { g.fillStyle = Math.random() < 0.7 ? '#ffcf7a' : '#bcd8ff'; g.fillRect(x, y, 4, 5); } }
    const et = new THREE.CanvasTexture(c); et.wrapS = et.wrapT = THREE.RepeatWrapping;
    bldgMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: et });
    W.bldgMat = bldgMat;
  }
  function mergeGeos(list, colors) {
    let pos = [], nor = [], col = [], idx = [], off = 0;
    list.forEach((g, gi) => {
      g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(...colors[gi]); idx.push(off + i); }
      off += p.count;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.setIndex(idx);
    return out;
  }
  W.mergeGeos = mergeGeos;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
  function buildCell(cx, cz) {
    const rnd = U.rng((cx * 73856093) ^ (cz * 19349663));
    const x0 = cx * CELL, z0 = cz * CELL;
    const treesC = [], treesD = [], houses = [], towers = [];
    const nTry = Math.round(900 * W.treeDensity);
    for (let i = 0; i < nTry; i++) {
      const x = x0 + rnd() * CELL, z = z0 + rnd() * CELL;
      const h = Tn.height(x, z); if (h < 1.5) continue;
      if (AP.pavedAt(x, z)) continue;
      const fm = Tn.forestMask(x, z, h, 0);
      const tm = Tn.townMask(x, z);
      if (fm > 0.15 && rnd() < fm) { (h > 400 || rnd() < 0.4 ? treesC : treesD).push([x, h, z, 0.7 + rnd() * 0.7, rnd()]); continue; }
      if (rnd() < 0.012 * (1 - tm)) { treesD.push([x, h, z, 0.6 + rnd() * 0.5, rnd()]); }
      if (tm > 0.15 && rnd() < tm * 0.32) {
        // snap to street grid for an orderly town
        const gx = Math.round(x / 28) * 28, gz = Math.round(z / 24) * 24; const hh = Tn.height(gx, gz);
        if (AP.pavedAt(gx, gz)) continue;
        if (tm > 0.8 && rnd() < 0.08) towers.push([gx, hh, gz, 18 + rnd() * 22, 20 + rnd() * 70]);
        else houses.push([gx, hh, gz, 8 + rnd() * 6, 6 + rnd() * 4, rnd()]);
      }
    }
    const grp = new THREE.Group();
    const mk = (geo, mat, arr, fn) => {
      if (!arr.length) return; const im = new THREE.InstancedMesh(geo, mat, arr.length);
      arr.forEach((a, i) => { fn(a, i, im); }); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = true; im.frustumCulled = true; im.computeBoundingSphere(); grp.add(im);
    };
    mk(treeGeoC, treeMat, treesC, (a, i, im) => { _q.setFromAxisAngle(_p.set(0, 1, 0), a[4] * 6); _s.set(a[3], a[3] * (0.9 + a[4] * 0.4), a[3]); _m.compose(_p.set(a[0], a[1] - 0.3, a[2]), _q, _s); im.setMatrixAt(i, _m); im.setColorAt(i, _c.setHSL(0.28 + a[4] * 0.06, 0.4, 0.75 + a[4] * 0.4)); });
    mk(treeGeoD, treeMat, treesD, (a, i, im) => { _q.setFromAxisAngle(_p.set(0, 1, 0), a[4] * 6); _s.set(a[3], a[3], a[3]); _m.compose(_p.set(a[0], a[1] - 0.3, a[2]), _q, _s); im.setMatrixAt(i, _m); im.setColorAt(i, _c.setHSL(0.18 + a[4] * 0.12, 0.45, 0.8 + a[4] * 0.35)); });
    mk(houseGeo, bldgMat, houses, (a, i, im) => { _q.setFromAxisAngle(_p.set(0, 1, 0), (a[5] > 0.5 ? Math.PI / 2 : 0)); _s.set(a[3], a[4], a[4] * 0.9); _m.compose(_p.set(a[0], a[1] - 0.2, a[2]), _q, _s); im.setMatrixAt(i, _m); im.setColorAt(i, _c.setHSL(0.08, 0.15, 0.85 + a[5] * 0.25)); });
    mk(towerGeo, bldgMat, towers, (a, i, im) => { _q.identity(); _s.set(a[3], a[4], a[3]); _m.compose(_p.set(a[0], a[1] - 0.2, a[2]), _q, _s); im.setMatrixAt(i, _m); im.setColorAt(i, _c.setHSL(0.58, 0.08, 0.75 + (i % 5) * 0.06)); });
    scene.add(grp);
    return grp;
  }
  W.initScenery = function (sc) {
    scene = sc; makeGeos();
    buildRoads(sc); buildTownLights(sc);
  };
  W.updateScenery = function (cam, budget) {
    const agl = cam.y - Tn.height(cam.x, cam.z);
    const R = agl > 3500 ? 0 : W.sceneryRadius;
    const ccx = Math.floor(cam.x / CELL), ccz = Math.floor(cam.z / CELL), rc = Math.ceil(R / CELL);
    const want = new Set();
    let built = 0;
    const cand = [];
    for (let i = -rc; i <= rc; i++) for (let j = -rc; j <= rc; j++) {
      const cx = ccx + i, cz = ccz + j; const dx = (cx + 0.5) * CELL - cam.x, dz = (cz + 0.5) * CELL - cam.z;
      if (Math.hypot(dx, dz) > R + CELL * 0.7) continue;
      const k = cx + ',' + cz; want.add(k);
      if (!cells.has(k)) cand.push([Math.hypot(dx, dz), cx, cz, k]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const c of cand) { if (built >= (budget || 2)) break; cells.set(c[3], buildCell(c[1], c[2])); built++; }
    for (const [k, g] of cells) if (!want.has(k)) { scene.remove(g); g.children.forEach(m => m.dispose && m.dispose()); cells.delete(k); }
  };
  W.clearScenery = function () { for (const [k, g] of cells) { scene.remove(g); } cells.clear(); };
  // ---------- roads ----------
  function buildRoads(sc) {
    const nodes = Tn.towns.map(t => ({ x: t.x, z: t.z })).concat(AP.list.map(a => { const p = a.L(0, a.hub ? 1100 : 800); return { x: p.x, z: p.z }; }));
    // minimum spanning tree (Prim)
    const used = [0], edges = [];
    while (used.length < nodes.length) {
      let best = null;
      for (const i of used) for (let j = 0; j < nodes.length; j++) if (!used.includes(j)) { const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z); if (!best || d < best[2]) best = [i, j, d]; }
      used.push(best[1]); edges.push(best);
    }
    const mat = new THREE.MeshLambertMaterial({ color: 0x3a3a3c });
    const pos = [], idx = []; let n = 0;
    const noise = FS.Noise.make(8);
    for (const [i, j] of edges) {
      const a = nodes[i], b = nodes[j]; const L = Math.hypot(b.x - a.x, b.z - a.z); const steps = Math.ceil(L / 40);
      let prev = null;
      const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps; const wig = Math.sin(t * Math.PI) * noise.fbm(t * 3 + i, j, 2) * L * 0.12;
        const x = a.x + (b.x - a.x) * t - uz * wig, z = a.z + (b.z - a.z) * t + ux * wig;
        const h = Tn.height(x, z);
        if (h < 0.5 || AP.pavedAt(x, z)) { prev = null; continue; }
        if (prev) {
          const dx = x - prev.x, dz = z - prev.z, l = Math.hypot(dx, dz) || 1, px = -dz / l * 4, pz = dx / l * 4;
          pos.push(prev.x + px, prev.h + 0.6, prev.z + pz, prev.x - px, prev.h + 0.6, prev.z - pz, x + px, h + 0.6, z + pz, x - px, h + 0.6, z - pz);
          idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); n += 4;
        }
        prev = { x, z, h };
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; sc.add(m); W.roads = m;
  }
  // ---------- town lights (night) ----------
  function buildTownLights(sc) {
    const pos = [], col = [], size = [], kind = [], ph = [];
    const rnd = U.rng(99);
    for (const t of Tn.towns) {
      const n = Math.round(t.r * t.r / 9000);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * t.r; const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
        if (Tn.townMask(x, z) < 0.2) continue; const h = Tn.height(x, z); if (h < 0.5) continue;
        pos.push(x, h + 6, z); const warm = rnd(); col.push(1, 0.62 + warm * 0.25, 0.3 + warm * 0.3); size.push(2.5 + rnd() * 2); kind.push(0); ph.push(0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)); g.setAttribute('phase', new THREE.Float32BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, AP.lightMat || null); pts.frustumCulled = false; W.townLights = pts; sc.add(pts);
  }
  W.update = function (cam, night, t) {
    if (W._waterShader) W._waterShader.uniforms.uT.value = t;
    if (bldgMat) bldgMat.emissiveIntensity = night * 0.9;
    if (W.townLights) W.townLights.visible = night > 0.05;
    if (AP.terminalMat) AP.terminalMat.emissiveIntensity = night * 1.2;
  };
  return W;
})();

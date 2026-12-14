// ===== Procedural terrain: height function + quadtree LOD meshes =====
FS.Terrain = (function () {
  const U = FS.U;
  const N = FS.Noise.make(1337), N2 = FS.Noise.make(4242), N3 = FS.Noise.make(777);
  const HALF = 80000; // world is 160 x 160 km
  const flats = []; // airport flatten zones {cx, cz, hdg, len, wid, elev, fall}
  const towns = []; // {x,z,r,name}
  const T = {};
  T.HALF = HALF; T.flats = flats; T.towns = towns;

  function coastVal(x, z) {
    let c = (x - z) / 90000 + N.fbm(x / 26000, z / 26000, 4) * 0.42 + 0.33;
    const edge = U.smooth(HALF, HALF - 16000, Math.max(Math.abs(x), Math.abs(z)));
    return U.lerp(-0.6, c, edge);
  }
  T.coastVal = coastVal;
  function rawHeight(x, z) {
    const c = coastVal(x, z);
    if (c < 0) {
      return Math.max(-180, c * 500) + N2.fbm(x / 3000, z / 3000, 2) * 4;
    }
    const land = U.smooth(0, 0.18, c);
    // rolling lowlands
    let h = 3 + land * (55 + 90 * (N.fbm(x / 14000 + 3.1, z / 14000 - 7.3, 5) * 0.5 + 0.5));
    h += N2.fbm(x / 2200, z / 2200, 3) * 14 * land;
    // hills
    const hills = U.smooth(0.15, 0.55, c) * U.smooth(-0.2, 0.5, N3.fbm(x / 22000, z / 22000, 3));
    h += hills * 380 * (N.fbm(x / 6000, z / 6000, 4) * 0.5 + 0.5);
    // mountains (inland, north-east)
    const mm = U.smooth(0.55, 1.05, c + N3.fbm(x / 40000 + 9, z / 40000, 2) * 0.25);
    if (mm > 0) h += mm * (2100 * Math.pow(N.ridged(x / 16000, z / 16000, 6), 1.6) + 250);
    // lakes / river valleys
    const lk = N2.fbm(x / 9000 - 11, z / 9000 + 5, 3);
    if (lk > 0.42 && mm < 0.3) h = U.lerp(h, -6, U.smooth(0.42, 0.52, lk) * (1 - mm));
    // coastal shelf/beach
    if (c < 0.03) h = U.lerp(-2, h, U.smooth(0, 0.03, c));
    return h;
  }
  T.rawHeight = rawHeight;
  // airports flattening
  function flatten(x, z, h) {
    for (let i = 0; i < flats.length; i++) {
      const f = flats[i];
      const dx = x - f.cx, dz = z - f.cz;
      if (dx * dx + dz * dz > f.r2) continue;
      // local coords along runway axis
      const lx = dx * f.ux + dz * f.uz, ly = -dx * f.uz + dz * f.ux;
      const ex = Math.max(0, Math.abs(lx) - f.len / 2), ey = Math.max(0, Math.abs(ly) - f.wid / 2);
      const d = Math.hypot(ex, ey);
      const w = 1 - U.smooth(0, f.fall, d);
      if (w > 0) h = U.lerp(h, f.elev, w);
    }
    return h;
  }
  const corridors = []; T.corridors = corridors;
  T.addCorridor = function (thrX, thrZ, hdgApproach, elev) { const d = FS.U.dirOf(hdgApproach); corridors.push({ x: thrX, z: thrZ, ux: -d.x, uz: -d.z, elev }); };
  function clearApproaches(x, z, h) {
    for (let i = 0; i < corridors.length; i++) {
      const c = corridors[i]; const dx = x - c.x, dz = z - c.z;
      const along = dx * c.ux + dz * c.uz; if (along < 0 || along > 30000) continue;
      const lat = Math.abs(-dx * c.uz + dz * c.ux); const w = 700 + along * 0.12; if (lat > w + 3000) continue;
      const allowed = c.elev + along * 0.0524 * 0.55 - 15 + Math.max(0, lat - w) * 0.45;
      if (h > allowed) h = allowed + (h - allowed) * 0.08;
    }
    return h;
  }
  T.height = function (x, z) { return flatten(x, z, clearApproaches(x, z, rawHeight(x, z))); };
  T.addFlat = function (cx, cz, hdg, len, wid, elev, fall) {
    const d = U.dirOf(hdg); // along axis (x=sin, z=-cos)
    const r = Math.hypot(len / 2, wid / 2) + fall + 10;
    flats.push({ cx, cz, ux: d.x, uz: d.z, len, wid, elev, fall, r2: r * r });
  };
  T.forestMask = function (x, z, h, slope) {
    if (h < 4) return 0;
    const f = N3.fbm(x / 5000 + 40, z / 5000 - 20, 4);
    const tm = T.townMask(x, z);
    let m = U.smooth(0.05, 0.3, f) * (1 - U.smooth(1500, 1800, h)) * (1 - tm);
    for (let i = 0; i < flats.length; i++) { const fl = flats[i]; const dx = x - fl.cx, dz = z - fl.cz; if (dx * dx + dz * dz < fl.r2 * 1.1) return 0; }
    return m;
  };
  T.townMask = function (x, z) {
    let m = 0;
    for (let i = 0; i < towns.length; i++) { const t = towns[i]; const d = Math.hypot(x - t.x, z - t.z); if (d < t.r * 1.3) m = Math.max(m, 1 - U.smooth(t.r * 0.35, t.r, d + N.n2(x / 700, z / 700) * t.r * 0.25)); }
    return m;
  };
  // ---- colours ----
  const C = {
    deep: [0.10, 0.18, 0.22], sand: [0.72, 0.66, 0.50], grass1: [0.30, 0.42, 0.18], grass2: [0.42, 0.48, 0.22], field1: [0.55, 0.52, 0.30], field2: [0.36, 0.45, 0.20], field3: [0.48, 0.40, 0.26],
    forest: [0.13, 0.23, 0.10], rock: [0.42, 0.40, 0.37], rock2: [0.30, 0.29, 0.28], snow: [0.93, 0.95, 0.98], town: [0.44, 0.42, 0.40], dirt: [0.40, 0.33, 0.24],
  };
  T.snowLine = 1450;
  function colorAt(x, z, h, slope, out) {
    let r, g, b;
    if (h < 1.0) { const t = U.clamp(-h / 25, 0, 1); r = U.lerp(0.55, C.deep[0], t); g = U.lerp(0.53, C.deep[1], t); b = U.lerp(0.42, C.deep[2], t); }
    else {
      // field patchwork
      const cellX = Math.floor((x + N.n2(z / 900, 1) * 120) / 420), cellZ = Math.floor((z + N.n2(x / 900, 2) * 120) / 360);
      const hv = U.hash2(cellX, cellZ);
      const base = hv < 0.33 ? C.field1 : hv < 0.66 ? C.field2 : (hv < 0.85 ? C.grass2 : C.field3);
      const gn = N2.n2(x / 1800, z / 1800) * 0.5 + 0.5;
      const fieldiness = U.smooth(-0.1, 0.4, N.n2(x / 15000 + 5, z / 15000)) * (1 - U.smooth(350, 700, h));
      r = U.lerp(U.lerp(C.grass1[0], C.grass2[0], gn), base[0], fieldiness);
      g = U.lerp(U.lerp(C.grass1[1], C.grass2[1], gn), base[1], fieldiness);
      b = U.lerp(U.lerp(C.grass1[2], C.grass2[2], gn), base[2], fieldiness);
      // beach
      const beach = 1 - U.smooth(1, 6, h);
      if (beach > 0 && coastVal(x, z) < 0.06) { r = U.lerp(r, C.sand[0], beach); g = U.lerp(g, C.sand[1], beach); b = U.lerp(b, C.sand[2], beach); }
      // forest
      const fm = T.forestMask(x, z, h, slope);
      if (fm > 0) { const k = fm * 0.92; r = U.lerp(r, C.forest[0], k); g = U.lerp(g, C.forest[1], k); b = U.lerp(b, C.forest[2], k); }
      // town
      const tm = T.townMask(x, z);
      if (tm > 0) { const k = tm * 0.85; r = U.lerp(r, C.town[0], k); g = U.lerp(g, C.town[1], k); b = U.lerp(b, C.town[2], k); }
      // alpine: rock on steep or high, snow on top
      const alp = U.smooth(700, 1300, h);
      const rk = U.clamp(U.smooth(0.45, 0.85, slope) + alp * 0.6, 0, 1);
      if (rk > 0) { const rr = N.n2(x / 400, z / 400) > 0 ? C.rock : C.rock2; r = U.lerp(r, rr[0], rk); g = U.lerp(g, rr[1], rk); b = U.lerp(b, rr[2], rk); }
      const sn = U.smooth(T.snowLine - 150, T.snowLine + 150, h + N.n2(x / 1500, z / 1500) * 180) * (1 - U.smooth(0.65, 0.95, slope) * 0.7);
      const snowBoost = FS.Atmo && FS.Atmo.wx.precip === 'snow' ? U.smooth(-50, 200, h) * 0.85 : 0;
      const s2 = Math.max(sn, snowBoost * (1 - U.smooth(0.6, 0.9, slope)));
      if (s2 > 0) { r = U.lerp(r, C.snow[0], s2); g = U.lerp(g, C.snow[1], s2); b = U.lerp(b, C.snow[2], s2); }
      // airport grass
      for (let i = 0; i < flats.length; i++) { const f = flats[i]; const dx = x - f.cx, dz = z - f.cz; if (dx * dx + dz * dz < f.r2 * 0.7) { r = U.lerp(r, 0.36, 0.5); g = U.lerp(g, 0.47, 0.5); b = U.lerp(b, 0.22, 0.5); } }
    }
    out[0] = r; out[1] = g; out[2] = b;
  }
  T.colorAt = colorAt;

  // ================= LOD meshes =================
  const SEG = 32;
  let scene, material, waterLevelMat;
  const cache = new Map();
  let buildQueue = [];
  T.root = null;
  T.LEAF = 1250;
  T.splitK = 1.7;
  T.stats = { meshes: 0, built: 0 };
  function makeDetailTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); const img = g.createImageData(256, 256);
    const n = FS.Noise.make(5);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      // tileable-ish noise via torus sampling
      const a = x / 256 * Math.PI * 2, b = y / 256 * Math.PI * 2;
      let v = 0, amp = 1, tot = 0;
      for (let o = 0; o < 4; o++) { const f = 2 << o; v += amp * n.n2(Math.cos(a) * f + Math.sin(b) * f * 0.7, Math.sin(a) * f + Math.cos(b) * f * 0.7 + o * 9.1); tot += amp; amp *= 0.55; }
      v = v / tot; const k = 200 + v * 70;
      const i = (y * 256 + x) * 4; img.data[i] = k; img.data[i + 1] = k; img.data[i + 2] = k; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  T.init = function (sc) {
    scene = sc;
    material = new THREE.MeshLambertMaterial({ vertexColors: true, map: makeDetailTexture() });
    material.onBeforeCompile = (sh) => {
      // second, larger-scale detail sample to break tiling
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 texelColor = texture2D( map, vMapUv ) * 0.6 + texture2D( map, vMapUv * 0.137 ) * 0.4;
          diffuseColor *= texelColor * 1.18;
        #endif`);
    };
    T.material = material;
    T.root = { x: 0, z: 0, size: HALF * 2, level: 0, key: '0_0_0', children: null };
  };
  function nodeKey(level, x, z) { return level + '_' + Math.round(x) + '_' + Math.round(z); }
  function buildMesh(node) {
    const size = node.size, x0 = node.x - size / 2, z0 = node.z - size / 2;
    const n = SEG + 1, step = size / SEG;
    const vcount = n * n + 4 * n;
    const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3), uv = new Float32Array(vcount * 2);
    const hs = new Float32Array((n + 2) * (n + 2));
    // heights with a 1-cell border for normals
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) hs[(j + 1) * (n + 2) + (i + 1)] = T.height(x0 + i * step, z0 + j * step);
    const c3 = [0, 0, 0];
    const ox = node.x, oz = node.z; // local origin for precision
    let vi = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const wx = x0 + i * step, wz = z0 + j * step;
      const h = hs[(j + 1) * (n + 2) + (i + 1)];
      const hl = hs[(j + 1) * (n + 2) + i], hr = hs[(j + 1) * (n + 2) + i + 2], hd = hs[j * (n + 2) + i + 1], hu = hs[(j + 2) * (n + 2) + i + 1];
      let nx = (hl - hr), ny = 2 * step, nz = (hd - hu); const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      pos[vi * 3] = wx - ox; pos[vi * 3 + 1] = h; pos[vi * 3 + 2] = wz - oz;
      nor[vi * 3] = nx; nor[vi * 3 + 1] = ny; nor[vi * 3 + 2] = nz;
      colorAt(wx, wz, h, 1 - ny, c3);
      col[vi * 3] = c3[0]; col[vi * 3 + 1] = c3[1]; col[vi * 3 + 2] = c3[2];
      uv[vi * 2] = wx / 90; uv[vi * 2 + 1] = wz / 90;
      vi++;
    }
    // skirts
    const skirtDrop = Math.max(20, size / 40);
    const edges = [[0, 0, 1, 0], [n - 1, 0, 0, 1], [n - 1, n - 1, -1, 0], [0, n - 1, 0, -1]];
    const skirtStart = vi;
    const edgeIdx = [];
    for (let e = 0; e < 4; e++) {
      const [si, sj, di, dj] = edges[e]; const arr = [];
      for (let k = 0; k < n; k++) {
        const i = si + di * k, j = sj + dj * k, src = j * n + i;
        pos[vi * 3] = pos[src * 3]; pos[vi * 3 + 1] = pos[src * 3 + 1] - skirtDrop; pos[vi * 3 + 2] = pos[src * 3 + 2];
        nor[vi * 3] = nor[src * 3]; nor[vi * 3 + 1] = nor[src * 3 + 1]; nor[vi * 3 + 2] = nor[src * 3 + 2];
        col[vi * 3] = col[src * 3]; col[vi * 3 + 1] = col[src * 3 + 1]; col[vi * 3 + 2] = col[src * 3 + 2];
        uv[vi * 2] = uv[src * 2]; uv[vi * 2 + 1] = uv[src * 2 + 1];
        arr.push([src, vi]); vi++;
      }
      edgeIdx.push(arr);
    }
    const idx = [];
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    for (const arr of edgeIdx) for (let k = 0; k < arr.length - 1; k++) {
      const [t0, s0] = arr[k], [t1, s1] = arr[k + 1];
      idx.push(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0); // double-sided skirt
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(ox, 0, oz);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.frustumCulled = true;
    T.stats.built++;
    return mesh;
  }
  function entry(node) {
    let e = cache.get(node.key);
    if (!e) { e = { mesh: null, used: 0, queued: false, node }; cache.set(node.key, e); }
    return e;
  }
  function ensureChildren(node) {
    if (node.children) return node.children;
    const s = node.size / 2, q = s / 2, L = node.level + 1;
    node.children = [[-q, -q], [q, -q], [-q, q], [q, q]].map(([dx, dz]) => ({ x: node.x + dx, z: node.z + dz, size: s, level: L, key: nodeKey(L, node.x + dx, node.z + dz), children: null }));
    return node.children;
  }
  let camX = 0, camZ = 0, camH = 0, frameNo = 0;
  function wantSplit(node) {
    if (node.size <= T.LEAF) return false;
    const dx = Math.max(0, Math.abs(camX - node.x) - node.size / 2), dz = Math.max(0, Math.abs(camZ - node.z) - node.size / 2);
    const d = Math.hypot(dx, dz, Math.max(0, camH - 600) * 0.6);
    return d < node.size * T.splitK;
  }
  // returns true if fully renderable
  function readyRec(node) {
    if (wantSplit(node)) { const ch = ensureChildren(node); let all = true; for (const c of ch) if (!readyRec(c)) all = false; return all; }
    const e = entry(node); return !!e.mesh;
  }
  const visible = new Set();
  function request(node, prio) { const e = entry(node); if (!e.mesh && !e.queued) { e.queued = true; buildQueue.push({ node, prio }); } }
  function collect(node) {
    if (wantSplit(node)) {
      const ch = ensureChildren(node);
      let all = true; for (const c of ch) if (!readyRec(c)) all = false;
      if (all) { for (const c of ch) collect(c); return; }
      // children not ready: show this node if possible, request children
      for (const c of ch) requestTree(c);
      const e = entry(node);
      if (e.mesh) { show(e); return; }
      for (const c of ch) collect(c); // partial
      request(node, -1);
      return;
    }
    const e = entry(node);
    if (e.mesh) show(e); else request(node, distTo(node));
  }
  function requestTree(node) {
    if (wantSplit(node)) { for (const c of ensureChildren(node)) requestTree(c); }
    else request(node, distTo(node));
  }
  function distTo(node) { return Math.hypot(camX - node.x, camZ - node.z) / node.size; }
  function show(e) { visible.add(e); e.used = frameNo; }
  T.update = function (cam, budgetMs, sync) {
    frameNo++;
    camX = cam.x; camZ = cam.z; camH = cam.y - T.height(cam.x, cam.z);
    visible.clear();
    collect(T.root);
    // build
    buildQueue.sort((a, b) => a.prio - b.prio);
    const t0 = performance.now();
    let built = 0;
    while (buildQueue.length && (sync || performance.now() - t0 < budgetMs || built === 0)) {
      const it = buildQueue.shift(); const e = entry(it.node);
      if (!e.mesh) { e.mesh = buildMesh(it.node); scene.add(e.mesh); e.mesh.visible = false; }
      e.queued = false; built++;
      if (sync && buildQueue.length === 0) { visible.clear(); collect(T.root); }
    }
    // stale queue entries
    if (buildQueue.length > 400) { for (const it of buildQueue.splice(400)) entry(it.node).queued = false; }
    // visibility
    let count = 0;
    for (const [k, e] of cache) {
      if (!e.mesh) continue;
      const v = visible.has(e); e.mesh.visible = v; if (v) count++;
      if (!v && frameNo - e.used > 900 && cache.size > 500) { scene.remove(e.mesh); e.mesh.geometry.dispose(); e.mesh = null; cache.delete(k); }
    }
    T.stats.meshes = count; T.stats.queue = buildQueue.length;
    return buildQueue.length;
  };
  T.pending = () => buildQueue.length;
  T.preload = function (cam) { let guard = 0; while (guard++ < 40) { T.update(cam, 1e9, true); if (buildQueue.length === 0) break; } };
  return T;
})();

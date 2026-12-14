// ===== Airports: data, pavement, markings, buildings, lights =====
FS.Airports = (function () {
  const U = FS.U, Tn = FS.Terrain;
  // fictional airports (positions chosen for flat ground)
  const defs = [
    { icao: 'EGHF', name: 'Harrowfield International', city: 'Harrowfield', x: 0, z: 0, hdg: 90, hub: true,
      runways: [{ off: -700, len: 3500, wid: 60, ils: [true, true] }, { off: 700, len: 3200, wid: 45, ils: [true, true] }],
      freqs: { atis: 128.075, del: 121.975, gnd: 121.700, twr: 118.500, app: 119.725, dep: 120.525 }, vor: { id: 'HRF', freq: 114.70 } },
    { icao: 'EGKB', name: 'Kingsbay', city: 'Kingsbay', x: -36000, z: -21500, hdg: 80,
      runways: [{ off: 0, len: 2800, wid: 45, ils: [true, true] }], freqs: { atis: 127.425, gnd: 121.800, twr: 119.200, app: 125.350 }, vor: { id: 'KBY', freq: 113.30 } },
    { icao: 'EGHM', name: 'Highmoor', city: 'Highmoor', x: 23000, z: -56000, hdg: 40,
      runways: [{ off: 0, len: 2600, wid: 45, ils: [true, false] }], freqs: { atis: 126.275, gnd: 121.650, twr: 118.150, app: 123.450 }, vor: { id: 'HMR', freq: 112.15 } },
    { icao: 'EGWC', name: 'Westcliff', city: 'Westcliff', x: -37500, z: -52500, hdg: 0,
      runways: [{ off: 0, len: 2500, wid: 45, ils: [true, true] }], freqs: { atis: 128.650, gnd: 121.900, twr: 118.900, app: 126.700 }, vor: { id: 'WCL', freq: 116.40 } },
    { icao: 'EGNG', name: 'Northgate', city: 'Northgate', x: 7000, z: -63000, hdg: 160,
      runways: [{ off: 0, len: 3000, wid: 45, ils: [true, true] }], freqs: { atis: 127.750, gnd: 121.750, twr: 119.650, app: 124.150 }, vor: { id: 'NGT', freq: 115.25 } },
    { icao: 'EGAV', name: 'Ashford Vale', city: 'Ashford', x: 27500, z: 36500, hdg: 40,
      runways: [{ off: 0, len: 2600, wid: 45, ils: [true, true] }], freqs: { atis: 126.925, gnd: 121.825, twr: 118.425, app: 127.200 }, vor: { id: 'AVL', freq: 113.85 } },
  ];
  const A = { list: [], byIcao: {}, paved: [], meshes: [], lightGroups: [], papis: [] };
  let ilsFreq = 108.1;
  function nextIls() { const f = ilsFreq; ilsFreq = +(ilsFreq + 0.2).toFixed(2); if (Math.round(ilsFreq * 10) % 2 === 0) ilsFreq = +(ilsFreq + 0.1).toFixed(2); if (ilsFreq > 111.95) ilsFreq = 108.15; return +f.toFixed(2); }
  function desig(h) { let n = Math.round(U.wrap360(h) / 10); if (n === 0) n = 36; return U.pad(n, 2); }

  // ---------- layout (data only; needed by physics & nav before rendering) ----------
  A.setup = function () {
    for (const d of defs) {
      const ap = { icao: d.icao, name: d.name, city: d.city, x: d.x, z: d.z, hdg: d.hdg, freqs: d.freqs, runways: [], ends: [], stands: [], hub: !!d.hub, rects: [] };
      const dir = U.dirOf(d.hdg), rgt = { x: -dir.z, z: dir.x };
      // elevation: mean raw height over runway area
      let sum = 0, n = 0;
      const maxLen = Math.max(...d.runways.map(r => r.len));
      for (let t = -maxLen / 2; t <= maxLen / 2; t += 200) for (const r of d.runways) { sum += Tn.rawHeight(d.x + dir.x * t + rgt.x * r.off, d.z + dir.z * t + rgt.z * r.off); n++; }
      ap.elev = Math.round(sum / n);
      const lateralSpan = d.hub ? 2600 : 1300;
      const latC = d.hub ? 0 : 250;
      Tn.addFlat(d.x + rgt.x * latC, d.z + rgt.z * latC, d.hdg, maxLen + 900, lateralSpan, ap.elev, 1800);
      const two = d.runways.length > 1;
      d.runways.forEach((r, ri) => {
        const cx = d.x + rgt.x * r.off, cz = d.z + rgt.z * r.off;
        const suffix = two ? (ri === 0 ? ['L', 'R'] : ['R', 'L']) : ['', ''];
        // ri 0 is the left runway when facing d.hdg (off negative = left)
        const s0 = two ? (r.off < 0 ? 'L' : 'R') : '', s1 = two ? (r.off < 0 ? 'R' : 'L') : '';
        const rw = { cx, cz, hdg: d.hdg, len: r.len, wid: r.wid, ap, ends: [] };
        const mk = (sign, sfx, ilsOn) => {
          const h = U.wrap360(d.hdg + (sign > 0 ? 0 : 180)); const dd = U.dirOf(h);
          const thrX = cx - dd.x * r.len / 2, thrZ = cz - dd.z * r.len / 2;
          const end = { id: desig(h) + sfx, hdg: h, thrX, thrZ, rw, ap, elev: ap.elev, len: r.len, wid: r.wid,
            ils: ilsOn ? { freq: nextIls(), ident: 'I' + d.icao.slice(2) + desig(h).slice(-1) + (sfx || ''), gs: 3.0, course: h } : null };
          // touchdown aiming point & glideslope origin 300 m past threshold
          end.gsX = thrX + dd.x * 300; end.gsZ = thrZ + dd.z * 300;
          end.locX = cx + dd.x * (r.len / 2 + 300); end.locZ = cz + dd.z * (r.len / 2 + 300);
          return end;
        };
        rw.ends.push(mk(1, s0, r.ils[0]), mk(-1, s1, r.ils[1]));
        for (const en of rw.ends) Tn.addCorridor(en.thrX, en.thrZ, en.hdg, ap.elev);
        ap.runways.push(rw); ap.ends.push(...rw.ends);
        // paved rect: runway (+ stopways)
        ap.rects.push({ cx, cz, hdg: d.hdg, len: r.len + 120, wid: r.wid + 15, type: 'rwy' });
      });
      // taxiways / apron layout in local frame (along = dir, lat = rgt)
      ap.dir = dir; ap.rgt = rgt;
      const L = (a, l) => ({ x: d.x + dir.x * a + rgt.x * l, z: d.z + dir.z * a + rgt.z * l });
      ap.L = L;
      if (d.hub) {
        ap.twys = [{ lat: -520, len: 3500 }, { lat: 520, len: 3200 }];
        ap.apron = { a0: -900, a1: 900, l0: -360, l1: 360 };
        ap.terminal = { a0: -600, a1: 600, l0: -60, l1: 60 };
        ap.connectors = [-1750, -1100, -450, 450, 1100, 1700].map(a => ({ a, l0: -700, l1: 700 }));
        // stands on both sides of the terminal
        for (let i = 0; i < 10; i++) { const a = -540 + i * 120; ap.stands.push({ id: 'A' + (i + 1), a, l: -175, face: 1 }, { id: 'B' + (i + 1), a, l: 175, face: -1 }); }
        ap.towerPos = L(980, 0); ap.hangars = [L(-1150, -250), L(-1150, 250)];
      } else {
        ap.twys = [{ lat: 190, len: d.runways[0].len }];
        ap.apron = { a0: -420, a1: 420, l0: 300, l1: 520 };
        ap.terminal = { a0: -330, a1: 330, l0: 580, l1: 650 };
        ap.connectors = [-d.runways[0].len / 2 + 30, -300, 300, d.runways[0].len / 2 - 30].map(a => ({ a, l0: 0, l1: 330 }));
        for (let i = 0; i < 6; i++) ap.stands.push({ id: String(i + 1), a: -300 + i * 120, l: 480, face: -1 });
        ap.towerPos = L(480, 640); ap.hangars = [L(-560, 450)];
      }
      for (const t of ap.twys) ap.rects.push({ ...poly(L, -t.len / 2 - 40, t.len / 2 + 40, t.lat - 12, t.lat + 12), type: 'twy' });
      for (const c of ap.connectors) ap.rects.push({ ...poly(L, c.a - 13, c.a + 13, c.l0, c.l1), type: 'twy' });
      const apr = ap.apron; ap.rects.push({ ...poly(L, apr.a0, apr.a1, apr.l0, apr.l1), type: 'apron' });
      for (const s of ap.stands) { const p = L(s.a, s.l); s.x = p.x; s.z = p.z; s.hdg = U.wrap360(d.hdg + (s.face > 0 ? 90 : -90)); }
      // stand heading: nose toward terminal (for parking start we use pushback-facing = toward terminal)
      for (const s of ap.stands) { s.hdgOut = U.wrap360(s.hdg + 180); }
      A.list.push(ap); A.byIcao[ap.icao] = ap;
    }
    // towns near airports + some extra
    const extraTowns = [[-12000, 9000, 2600, 'Pinner Cross'], [16000, -14000, 2200, 'Elmstead'], [-22000, -40000, 1800, 'Marlow Fen'], [42000, 8000, 2000, 'Stanbridge'], [-8000, -30000, 1500, 'Oakhurst'], [12000, 20000, 1700, 'Hatchford']];
    for (const ap of A.list) { const tx = ap.x + ap.rgt.x * -3500 + ap.dir.x * 2500, tz = ap.z + ap.rgt.z * -3500 + ap.dir.z * 2500; if (Tn.rawHeight(tx, tz) > 3) Tn.towns.push({ x: tx, z: tz, r: ap.hub ? 4200 : 2200, name: ap.city }); }
    for (const t of extraTowns) if (Tn.rawHeight(t[0], t[1]) > 3) Tn.towns.push({ x: t[0], z: t[1], r: t[2], name: t[3] });
    // paved index
    for (const ap of A.list) for (const r of ap.rects) A.paved.push({ ...r, ap });
  };
  function poly(L, a0, a1, l0, l1) { // returns rect center/hdg/len/wid in world for the local box
    const c = L((a0 + a1) / 2, (l0 + l1) / 2); return { cx: c.x, cz: c.z, hdgLocal: true, a0, a1, l0, l1, len: a1 - a0, wid: l1 - l0 };
  }
  A.pavedAt = function (x, z) {
    for (const r of A.paved) {
      const ap = r.ap; const dx = x - r.cx, dz = z - r.cz;
      if (Math.abs(dx) > 4000 || Math.abs(dz) > 4000) continue;
      const la = dx * ap.dir.x + dz * ap.dir.z, ll = dx * ap.rgt.x + dz * ap.rgt.z;
      if (Math.abs(la) <= r.len / 2 && Math.abs(ll) <= r.wid / 2) return r;
    }
    return null;
  };
  A.nearest = function (x, z) { let b = null, bd = 1e12; for (const ap of A.list) { const d = Math.hypot(ap.x - x, ap.z - z); if (d < bd) { bd = d; b = ap; } } return b; };
  A.findEnd = function (icao, id) { const ap = A.byIcao[icao]; return ap ? ap.ends.find(e => e.id === id) : null; };
  // best runway end for wind
  A.bestEnd = function (ap, ilsOnly) {
    const wx = FS.Atmo.wx; let best = null, bs = -1e9;
    for (const e of ap.ends) { if (ilsOnly && !e.ils) continue; const hw = Math.cos((wx.windDir - e.hdg) * U.DEG) * wx.windKt; const s = hw + e.len / 1000 + (e.ils ? 1.5 : 0); if (s > bs) { bs = s; best = e; } }
    return best || ap.ends[0];
  };

  // ---------- rendering ----------
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    return t;
  }
  function noiseFill(g, w, h, base, amp, seed) {
    const img = g.createImageData(w, h), r = U.rng(seed);
    for (let i = 0; i < w * h; i++) { const v = base + (r() - 0.5) * amp + (r() < 0.02 ? -25 : 0); img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v * 1.02; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
  }
  let mats;
  function materials() {
    if (mats) return mats;
    const asphalt = canvasTex(256, 256, (g, w, h) => { noiseFill(g, w, h, 78, 26, 3); g.fillStyle = 'rgba(0,0,0,0.08)'; for (let i = 0; i < 40; i++) { g.fillRect(Math.random() * w, 0, 2 + Math.random() * 3, h); } }, true);
    const concrete = canvasTex(256, 256, (g, w, h) => { noiseFill(g, w, h, 150, 22, 4); g.strokeStyle = 'rgba(60,60,60,0.35)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); } }, true);
    mats = {
      asphalt: new THREE.MeshLambertMaterial({ map: asphalt, color: 0xffffff }),
      concrete: new THREE.MeshLambertMaterial({ map: concrete, color: 0xffffff }),
      white: new THREE.MeshLambertMaterial({ color: 0xe8e8e8 }),
      yellow: new THREE.MeshLambertMaterial({ color: 0xe0b020 }),
      skid: new THREE.MeshLambertMaterial({ color: 0x151515, transparent: true, opacity: 0.35, depthWrite: false }),
      terminal: null, glass: new THREE.MeshPhongMaterial({ color: 0x223340, specular: 0x88aacc, shininess: 80, emissive: 0x000000 }),
      bldg: new THREE.MeshLambertMaterial({ color: 0xb8b8b0 }), roof: new THREE.MeshLambertMaterial({ color: 0x707478 }),
      hangar: new THREE.MeshLambertMaterial({ color: 0x9aa4ad }), red: new THREE.MeshLambertMaterial({ color: 0xc03020 }),
      sock: new THREE.MeshLambertMaterial({ color: 0xff6a10, side: THREE.DoubleSide }),
    };
    mats.terminal = new THREE.MeshLambertMaterial({ map: canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, w, h); g.fillStyle = '#2c3e4c'; g.fillRect(0, 22, w, 70);
      g.fillStyle = 'rgba(160,190,210,0.35)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 22, 2, 70);
      g.fillStyle = '#9aa0a6'; g.fillRect(0, 92, w, 6);
    }, true), emissive: 0x000000, emissiveMap: canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd890'; for (let x = 0; x < w; x += 16) if (Math.random() < 0.8) g.fillRect(x + 3, 26, 11, 62); }, true) });
    mats.terminal.emissive = new THREE.Color(0xffffff); mats.terminal.emissiveIntensity = 0; A.terminalMat = mats.terminal;
    return mats;
  }
  // geometry builder for flat quads in airport local frame
  function QuadBuilder(ap) {
    this.ap = ap; this.pos = []; this.uv = []; this.idx = []; this.n = 0;
  }
  QuadBuilder.prototype.rect = function (a0, a1, l0, l1, y, uvs) {
    const L = this.ap.L; const p = [L(a0, l0), L(a1, l0), L(a1, l1), L(a0, l1)];
    const ox = this.ap.x, oz = this.ap.z;
    for (const q of p) { this.pos.push(q.x - ox, y, q.z - oz); this.uv.push(q.x / (uvs || 30), q.z / (uvs || 30)); }
    const n = this.n; this.idx.push(n, n + 2, n + 1, n, n + 3, n + 2); this.n += 4;
  };
  // rect in a runway-end local frame (along from threshold, lateral)
  QuadBuilder.prototype.rectEnd = function (end, a0, a1, l0, l1, y) {
    const d = U.dirOf(end.hdg), r = { x: -d.z, z: d.x };
    const P = (a, l) => ({ x: end.thrX + d.x * a + r.x * l, z: end.thrZ + d.z * a + r.z * l });
    const p = [P(a0, l0), P(a1, l0), P(a1, l1), P(a0, l1)], ox = this.ap.x, oz = this.ap.z;
    for (const q of p) { this.pos.push(q.x - ox, y, q.z - oz); this.uv.push(0, 0); }
    const n = this.n; this.idx.push(n, n + 2, n + 1, n, n + 3, n + 2); this.n += 4;
  };
  QuadBuilder.prototype.mesh = function (mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.position.set(this.ap.x, 0, this.ap.z); m.receiveShadow = true; return m;
  };
  function designatorTex(txt) {
    return canvasTex(256, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = '#efefef'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const num = txt.replace(/[LRC]/, ''), let_ = txt.replace(/[0-9]/g, '');
      g.font = 'bold 230px Arial Narrow, Arial, sans-serif';
      g.save(); g.translate(w / 2, let_ ? h * 0.66 : h / 2); g.scale(0.95, 1.6); g.fillText(num, 0, 0); g.restore();
      if (let_) { g.save(); g.translate(w / 2, h * 0.2); g.scale(1, 1.4); g.fillText(let_, 0, 0); g.restore(); }
    });
  }
  // ---------- light points shader ----------
  const lightVS = `
    attribute vec3 color; attribute float size; attribute float kind; attribute float phase;
    uniform float uNight; uniform float uTime; uniform float uScale;
    varying vec3 vC; varying float vA;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){
      vec4 mv = modelViewMatrix * vec4(position,1.0);
      float d = -mv.z;
      float a = uNight;
      // kind: 0 steady, 1 strobe (rabbit), 2 papi(color driven), 3 always-visible
      if (kind > 0.5 && kind < 1.5) { float f = fract(uTime*2.0 - phase); a = f < 0.06 ? 1.0 : 0.0; }
      if (kind > 1.5) a = max(a, 0.85);
      vA = a;
      vC = color;
      gl_PointSize = clamp(size * uScale / d, 1.5, 28.0) * (0.6 + 0.4*a);
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`;
  const lightFS = `
    varying vec3 vC; varying float vA;
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      vec2 p = gl_PointCoord - 0.5; float r = length(p);
      float core = smoothstep(0.5, 0.0, r);
      float a = core * core * vA;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vC * (1.0 + core*1.5), a);
    }`;
  A.lightMat = null;
  function lightMaterial() {
    if (A.lightMat) return A.lightMat;
    A.lightMat = new THREE.ShaderMaterial({ uniforms: { uNight: { value: 1 }, uTime: { value: 0 }, uScale: { value: 600 } }, vertexShader: lightVS, fragmentShader: lightFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    return A.lightMat;
  }
  function LightSet() { this.p = []; this.c = []; this.s = []; this.k = []; this.ph = []; }
  LightSet.prototype.add = function (x, y, z, col, size, kind, phase) { this.p.push(x, y, z); this.c.push(col[0], col[1], col[2]); this.s.push(size || 1); this.k.push(kind || 0); this.ph.push(phase || 0); return this.p.length / 3 - 1; };
  LightSet.prototype.points = function (ox, oz) {
    const g = new THREE.BufferGeometry();
    const P = new Float32Array(this.p.length); for (let i = 0; i < this.p.length; i += 3) { P[i] = this.p[i] - ox; P[i + 1] = this.p[i + 1]; P[i + 2] = this.p[i + 2] - oz; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(this.s, 1));
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 1));
    g.setAttribute('phase', new THREE.Float32BufferAttribute(this.ph, 1));
    const pts = new THREE.Points(g, lightMaterial()); pts.position.set(ox, 0, oz); pts.frustumCulled = false; pts.renderOrder = 5;
    return pts;
  };
  const WHITE = [1, 0.95, 0.8], YEL = [1, 0.8, 0.3], RED = [1, 0.12, 0.08], GRN = [0.2, 1, 0.4], BLU = [0.25, 0.4, 1];

  A.build = function (scene) {
    const M = materials();
    for (const ap of A.list) {
      const grp = new THREE.Group(); grp.name = ap.icao;
      const yP = ap.elev + 0.10, yM = ap.elev + 0.16;
      const rw = new QuadBuilder(ap), tw = new QuadBuilder(ap), apr = new QuadBuilder(ap), wm = new QuadBuilder(ap), ym = new QuadBuilder(ap), sk = new QuadBuilder(ap);
      const LS = new LightSet();
      // runways
      for (const r of ap.runways) {
        const off = (r.cx - ap.x) * ap.rgt.x + (r.cz - ap.z) * ap.rgt.z;
        rw.rect(-r.len / 2 - 60, r.len / 2 + 60, off - r.wid / 2 - 7, off + r.wid / 2 + 7, yP, 25);
        for (const e of r.ends) {
          const W = r.wid, hw = W / 2;
          // threshold stripes
          const nStr = W >= 60 ? 16 : 12; const sw = 1.8, gap = (W - 6 - nStr * sw) / (nStr - 1 + 2);
          for (let i = 0; i < nStr; i++) { const half = nStr / 2; const l = (i < half ? -hw + 3 + i * (sw + gap) : hw - 3 - (nStr - 1 - i) * (sw + gap) - sw); wm.rectEnd(e, 6, 36, l, l + sw, yM); }
          // threshold bar & edge lines & centreline
          wm.rectEnd(e, 0, 1.8, -hw, hw, yM);
          wm.rectEnd(e, 0, r.len / 2, -hw, -hw + 0.9, yM); wm.rectEnd(e, 0, r.len / 2, hw - 0.9, hw, yM);
          for (let a = 80; a < r.len / 2 - 15; a += 50) wm.rectEnd(e, a, a + 30, -0.45, 0.45, yM);
          // aiming point (400 m) and TDZ markings
          wm.rectEnd(e, 400, 445, -hw + 6, -hw + 16, yM); wm.rectEnd(e, 400, 445, hw - 16, hw - 6, yM);
          const tdz = [[150, 3], [300, 3], [600, 2], [750, 2], [900, 1]];
          for (const [a, n] of tdz) for (let k = 0; k < n; k++) { const l0 = 3.5 + k * 3.2; wm.rectEnd(e, a, a + 22.5, -hw + l0 + 3, -hw + l0 + 4.8, yM); wm.rectEnd(e, a, a + 22.5, hw - l0 - 4.8, hw - l0 - 3, yM); }
          // skid marks
          for (let k = 0; k < 6; k++) { const a = 330 + k * 60 + Math.random() * 40; sk.rectEnd(e, a, a + 70 + Math.random() * 60, -7 - Math.random() * 2, -3.5, yP + 0.03); sk.rectEnd(e, a + 5, a + 75 + Math.random() * 60, 3.5, 7 + Math.random() * 2, yP + 0.03); }
          // designator
          const tex = designatorTex(e.id);
          const dg = new THREE.PlaneGeometry(14, 30); dg.rotateX(-Math.PI / 2);
          const dm = new THREE.Mesh(dg, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false }));
          const dd = U.dirOf(e.hdg); const cx = e.thrX + dd.x * 60, cz = e.thrZ + dd.z * 60;
          dm.position.set(cx, yM + 0.01, cz); dm.rotation.y = -e.hdg * U.DEG + Math.PI; dm.renderOrder = 2; grp.add(dm);
          // ---- lights ----
          const P = (a, l, y) => ({ x: e.thrX + dd.x * a - dd.z * l, z: e.thrZ + dd.z * a + dd.x * l, y: (y || 0) + ap.elev + 0.4 });
          // edge lights (60 m)
          for (let a = 0; a <= r.len / 2; a += 60) { for (const s of [-1, 1]) { const p = P(a, s * (hw + 1.5)); LS.add(p.x, p.y, p.z, WHITE, 2.2); } }
          // centreline (15 m): last 900 alt red/white, last 300 red — handled from the opposite end's perspective
          for (let a = 7.5; a <= r.len / 2; a += 15) { const p = P(a, 0, -0.25); const fromEnd = r.len - a; const col = fromEnd < 300 ? RED : (fromEnd < 900 && Math.round(a / 15) % 2 ? RED : WHITE); LS.add(p.x, p.y, p.z, col, 1.6); }
          // threshold (green) / end (red) bars
          for (let l = -hw; l <= hw; l += 3) { const p = P(-1, l); LS.add(p.x, p.y, p.z, GRN, 2.2); const q = P(-3, l); LS.add(q.x, q.y, q.z, RED, 1.6); }
          // TDZ
          for (let a = 60; a <= 900; a += 30) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const p = P(a, s * (9 + k * 1.5), -0.25); LS.add(p.x, p.y, p.z, WHITE, 1.3); }
          // approach lights (900 m) with sequenced strobes
          if (e.ils) {
            for (let a = 30; a <= 900; a += 30) {
              for (let l = -2; l <= 2; l += 1) { const p = P(-a, l * 1.2, 0.5 + a * 0.003); LS.add(p.x, p.y, p.z, WHITE, 2.4, 3); }
              const p = P(-a, 0, 1.2 + a * 0.003); LS.add(p.x, p.y, p.z, [1, 1, 1], 4, 1, 1 - a / 900 * 0.5);
              if (a === 300) for (let l = -15; l <= 15; l += 1.5) { const q = P(-a, l, 0.6 + a * 0.003); LS.add(q.x, q.y, q.z, WHITE, 2.4, 3); }
              if (a <= 270 && a >= 60) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const q = P(-a, s * (9 + k * 1.5), 0.5); LS.add(q.x, q.y, q.z, RED, 2.0, 3); }
            }
          }
          // PAPI: 4 units left side at 300 m
          const papi = { end: e, idx: [], ang: [3.5, 3.17, 2.83, 2.5], pos: [] };
          for (let k = 0; k < 4; k++) { const p = P(300, -(hw + 15 + k * 9), 0.3); papi.idx.push(LS.add(p.x, p.y, p.z, WHITE, 3.2, 2)); papi.pos.push(p); }
          A.papis.push(papi); papi.lightSet = LS; papi.ap = ap;
        }
      }
      // taxiways
      for (const t of ap.twys) {
        tw.rect(-t.len / 2 - 40, t.len / 2 + 40, t.lat - 12, t.lat + 12, yP, 25);
        ym.rect(-t.len / 2 - 40, t.len / 2 + 40, t.lat - 0.15, t.lat + 0.15, yM);
        for (let a = -t.len / 2; a <= t.len / 2; a += 30) { const p = ap.L(a, t.lat); LS.add(p.x, ap.elev + 0.3, p.z, GRN, 1.0); for (const s of [-1, 1]) { const q = ap.L(a, t.lat + s * 13); LS.add(q.x, ap.elev + 0.4, q.z, BLU, 1.0); } }
      }
      for (const c of ap.connectors) {
        tw.rect(c.a - 13, c.a + 13, c.l0, c.l1, yP, 25);
        ym.rect(c.a - 0.15, c.a + 0.15, c.l0, c.l1, yM);
        for (let l = c.l0; l <= c.l1; l += 30) { const p = ap.L(c.a, l); LS.add(p.x, ap.elev + 0.3, p.z, GRN, 1.0); }
        // holding points (yellow bars) near each runway
        for (const r of ap.runways) {
          const off = (r.cx - ap.x) * ap.rgt.x + (r.cz - ap.z) * ap.rgt.z;
          if (off > c.l0 - 1 && off < c.l1 + 1) {
            for (const s of [-1, 1]) { const hl = off + s * 75; if (hl > c.l0 && hl < c.l1) { ym.rect(c.a - 12, c.a + 12, hl - 0.4, hl + 0.4, yM); ym.rect(c.a - 12, c.a + 12, hl + s * 1.2 - 0.3, hl + s * 1.2 + 0.3, yM); } }
          }
        }
      }
      // apron
      const ar = ap.apron; apr.rect(ar.a0, ar.a1, ar.l0, ar.l1, yP - 0.01, 40);
      for (const s of ap.stands) {
        // lead-in line
        const l1 = s.l + (ap.hub ? (s.face > 0 ? -150 : 150) : -150);
        ym.rect(s.a - 0.15, s.a + 0.15, Math.min(s.l, l1), Math.max(s.l, l1), yM);
        ym.rect(s.a - 4, s.a + 4, s.l - 0.25 + (s.face > 0 ? -0 : 0), s.l + 0.25, yM);
        const p = ap.L(s.a, s.l + (s.face > 0 ? -20 : 20)); LS.add(p.x, ap.elev + 8, p.z, [1, 0.85, 0.6], 8, 0);
      }
      const rwm = rw.mesh(M.asphalt), twm = tw.mesh(M.asphalt), apm = apr.mesh(M.concrete);
      [rwm, twm, apm].forEach(m => { m.renderOrder = 1; grp.add(m); });
      const wmm = wm.mesh(M.white), ymm = ym.mesh(M.yellow), skm = sk.mesh(M.skid); wmm.renderOrder = 2; ymm.renderOrder = 2; skm.renderOrder = 2;
      grp.add(wmm, ymm, skm);
      // buildings
      buildBuildings(ap, grp, M, LS);
      const pts = LS.points(ap.x, ap.z); grp.add(pts);
      ap.lightPoints = pts; ap.group = grp;
      scene.add(grp);
    }
  };
  function box(w, h, d, mat, x, y, z, rotY) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); m.rotation.y = rotY || 0; m.castShadow = true; m.receiveShadow = true; return m; }
  function buildBuildings(ap, grp, M, LS) {
    const rot = -ap.hdg * U.DEG; const t = ap.terminal; const y = ap.elev;
    const tc = ap.L((t.a0 + t.a1) / 2, (t.l0 + t.l1) / 2);
    const term = box(t.a1 - t.a0, ap.hub ? 24 : 16, t.l1 - t.l0, M.terminal, tc.x, y, tc.z, rot + Math.PI / 2);
    grp.add(term);
    const roof = box(t.a1 - t.a0 + 6, 1.5, t.l1 - t.l0 + 6, M.roof, tc.x, y + (ap.hub ? 24 : 16), tc.z, rot + Math.PI / 2); grp.add(roof);
    // jet bridges
    for (const s of ap.stands) {
      if (!ap.hub && Math.abs(s.a) > 250) continue;
      const lEdge = ap.hub ? (s.face > 0 ? -60 : 60) : t.l0;
      const len = Math.abs(s.l - lEdge) - 28; if (len < 5) continue;
      const mid = ap.L(s.a + 14, lEdge + Math.sign(s.l - lEdge) * len / 2);
      const jb = box(3.2, 3.2, len, M.bldg, mid.x, y + 4.2, mid.z, rot); grp.add(jb);
      const leg = ap.L(s.a + 14, lEdge + Math.sign(s.l - lEdge) * (len - 2)); grp.add(box(1, 4.2, 1, M.roof, leg.x, y, leg.z, rot));
    }
    // tower
    const tp = ap.towerPos; const th = ap.hub ? 62 : 34;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.5, th, 12), M.bldg); shaft.position.set(tp.x, y + th / 2, tp.z); shaft.castShadow = true; grp.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(8, 6.5, 6, 10), M.glass); cab.position.set(tp.x, y + th + 3, tp.z); grp.add(cab);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.2, 10), M.roof); cap.position.set(tp.x, y + th + 6.6, tp.z); grp.add(cap);
    LS.add(tp.x, y + th + 9, tp.z, RED, 6, 3);
    ap.towerCam = { x: tp.x, y: y + th + 4, z: tp.z };
    // hangars
    for (const hp of ap.hangars) {
      const hg = box(90, 26, 70, M.hangar, hp.x, y, hp.z, rot); grp.add(hg);
      const rg = new THREE.CylinderGeometry(35, 35, 90, 16, 1, false, 0, Math.PI); rg.rotateZ(Math.PI / 2); rg.scale(1, 0.3, 1);
      const rf = new THREE.Mesh(rg, M.roof); rf.position.set(hp.x, y + 26, hp.z); rf.rotation.y = rot; rf.castShadow = true;
      grp.add(rf);
    }
    // windsock near the first threshold
    const e = ap.ends[0]; const dd = U.dirOf(e.hdg); const sx = e.thrX + dd.x * 250 + dd.z * 120, sz = e.thrZ + dd.z * 250 - dd.x * 120;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 6), M.bldg); pole.position.set(sx, y + 3.5, sz); grp.add(pole);
    const sg = new THREE.ConeGeometry(0.5, 4, 10, 1, true); sg.rotateX(-Math.PI / 2); sg.translate(0, 0, 2);
    const sock = new THREE.Mesh(sg, M.sock); sock.position.set(sx, y + 6.8, sz); grp.add(sock);
    ap.windsock = sock;
    // fuel farm / misc
    for (let i = 0; i < 3; i++) { const p = ap.L(ap.hub ? 1300 + i * 30 : -620 + i * 25, ap.hub ? -300 : 620); const tk = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 12, 16), M.bldg); tk.position.set(p.x, y + 6, p.z); grp.add(tk); }
  }
  // per-frame: PAPI colours, light intensity, windsock
  const _tmp = new THREE.Vector3();
  A.update = function (cam, night, time, wind) {
    if (A.lightMat) { A.lightMat.uniforms.uNight.value = night; A.lightMat.uniforms.uTime.value = time; A.lightMat.uniforms.uScale.value = FS.Render ? FS.Render.pointScale : 600; }
    for (const pp of A.papis) {
      const dx = cam.x - pp.pos[0].x, dz = cam.z - pp.pos[0].z; const d = Math.hypot(dx, dz);
      if (d > 30000) continue;
      const ang = Math.atan2(cam.y - pp.pos[0].y, d) * U.RAD;
      const col = pp.ap.lightPoints.geometry.attributes.color;
      for (let k = 0; k < 4; k++) { const c = ang > pp.ang[k] ? WHITE : RED; col.setXYZ(pp.idx[k], c[0], c[1], c[2]); }
      col.needsUpdate = true;
    }
    for (const ap of A.list) if (ap.windsock) {
      const w = wind; const spd = Math.hypot(w.x, w.z); const ang = Math.atan2(w.x, w.z);
      ap.windsock.rotation.set(0, 0, 0); ap.windsock.rotation.order = 'YXZ'; ap.windsock.rotation.y = ang; ap.windsock.rotation.x = U.lerp(1.3, 0.05, U.clamp(spd / 8, 0, 1));
    }
  };
  return A;
})();

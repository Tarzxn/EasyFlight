// ===== Clouds: instanced billboard cumulus + stratus/overcast layers =====
FS.Clouds = (function () {
  const U = FS.U;
  const C = { inCloud: 0, quality: 1, belowOvercast: false, aboveOvercast: false };
  const TILE = 36000;
  let scene, mesh, geo, mat, layerTop, layerBot, clouds = [], maxPuffs = 0, puffs = [];
  function puffTexture() {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const img = g.createImageData(S, S);
    const n = FS.Noise.make(55);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2); const r = Math.sqrt(dx * dx + dy * dy);
      const nn = n.fbm(x / 22, y / 22, 4) * 0.5 + 0.5;
      let a = U.clamp(1 - r, 0, 1); a = Math.pow(a, 1.2) * (0.55 + 0.75 * nn); a = U.clamp(a * 1.4, 0, 1);
      const i = (y * S + x) * 4; img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); return t;
  }
  const vs = `
    attribute vec3 offset; attribute vec2 sz; attribute float shade;
    uniform vec3 uCam; uniform float uFogD;
    varying vec2 vUv; varying float vShade; varying float vFog; varying float vNear; varying float vSunF;
    uniform vec3 uSun;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){
      vUv = uv; vShade = shade;
      vec4 mvC = viewMatrix * vec4(offset, 1.0);
      vec2 corner = position.xy * sz;
      vec4 mv = mvC + vec4(corner, 0.0, 0.0);
      float d = length(mvC.xyz);
      vFog = 1.0 - exp(-pow(uFogD * d * 0.55, 2.0));
      vNear = smoothstep(sz.x*0.25, sz.x*1.1, d);
      vec3 toCam = normalize(uCam - offset);
      vSunF = max(dot(-toCam, uSun), 0.0);
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`;
  const fs = `
    uniform sampler2D map; uniform vec3 uLit; uniform vec3 uDark; uniform vec3 uFogC; uniform float uOpacity;
    varying vec2 vUv; varying float vShade; varying float vFog; varying float vNear; varying float vSunF;
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      vec4 t = texture2D(map, vUv);
      float a = t.a * uOpacity * vNear;
      if (a < 0.01) discard;
      float lit = clamp(vShade + (vUv.y-0.5)*0.35, 0.0, 1.0);
      vec3 c = mix(uDark, uLit, lit);
      c += uLit * pow(vSunF, 8.0) * 0.35 * (1.0 - t.a);
      c = mix(c, uFogC, vFog);
      gl_FragColor = vec4(c, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  C.init = function (sc) {
    scene = sc;
    maxPuffs = 9000;
    const base = new THREE.PlaneGeometry(1, 1);
    geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('uv', base.attributes.uv);
    geo.setAttribute('offset', new THREE.InstancedBufferAttribute(new Float32Array(maxPuffs * 3), 3));
    geo.setAttribute('sz', new THREE.InstancedBufferAttribute(new Float32Array(maxPuffs * 2), 2));
    geo.setAttribute('shade', new THREE.InstancedBufferAttribute(new Float32Array(maxPuffs), 1));
    geo.instanceCount = 0;
    mat = new THREE.ShaderMaterial({ uniforms: { map: { value: puffTexture() }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLit: { value: new THREE.Color(1, 1, 1) }, uDark: { value: new THREE.Color(0.5, 0.55, 0.62) }, uFogC: { value: new THREE.Color() }, uFogD: { value: 0.00003 }, uOpacity: { value: 0.85 } },
      vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: false });
    mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 8; scene.add(mesh);
    // overcast layers
    const lg = new THREE.PlaneGeometry(240000, 240000, 1, 1); lg.rotateX(-Math.PI / 2);
    const lvs = `varying vec3 vW; varying float vD;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mv = viewMatrix*w; vD = -mv.z; gl_Position = projectionMatrix*mv;
      #include <logdepthbuf_vertex>
      }`;
    const lfs = `uniform float uCover; uniform vec3 uLit; uniform vec3 uDark; uniform vec3 uFogC; uniform float uFogD; uniform float uTop; uniform float uT;
      varying vec3 vW; varying float vD;
      #include <logdepthbuf_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=a*n(p); p*=2.03; a*=0.5;} return s; }
      void main(){
        #include <logdepthbuf_fragment>
        vec2 p = vW.xz/2600.0 + vec2(uT*0.0004, uT*0.0002);
        float f = fbm(p);
        float a = smoothstep(1.0-uCover-0.12, 1.0-uCover+0.18, f);
        if (a < 0.01) discard;
        float shade = mix(0.55, 1.0, smoothstep(0.3,0.9,f));
        vec3 c = mix(uDark, uLit, uTop > 0.5 ? shade : shade*0.75);
        float fog = 1.0 - exp(-pow(uFogD*vD*0.6, 2.0));
        c = mix(c, uFogC, fog*0.9);
        gl_FragColor = vec4(c, a*0.97);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    const mkL = (top) => new THREE.Mesh(lg, new THREE.ShaderMaterial({ uniforms: { uCover: { value: 0.8 }, uLit: { value: new THREE.Color(1, 1, 1) }, uDark: { value: new THREE.Color(0.5, 0.52, 0.56) }, uFogC: { value: new THREE.Color() }, uFogD: { value: 0.00003 }, uTop: { value: top ? 1 : 0 }, uT: { value: 0 } }, vertexShader: lvs, fragmentShader: lfs, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    layerTop = mkL(true); layerBot = mkL(false); layerTop.renderOrder = 7; layerBot.renderOrder = 7; scene.add(layerTop, layerBot);
    C.generate(FS.Atmo.wx);
  };
  // generate a tile of cumulus clouds from weather
  C.generate = function (wx) {
    clouds = [];
    const cov = wx.cloudType === 'stratus' ? 0 : wx.cloudCover;
    const n = Math.round(cov * 260 * C.quality);
    const r = U.rng(Math.round(wx.cloudBase * 7 + cov * 1000));
    const thick = Math.max(300, wx.cloudTop - wx.cloudBase);
    for (let i = 0; i < n; i++) {
      const size = 500 + r() * 1400 * (wx.cloudType === 'cb' ? 1.8 : 1);
      const h = Math.min(thick, size * (0.45 + r() * 0.5)) * (wx.cloudType === 'cb' && r() < 0.3 ? 4 : 1);
      clouds.push({ x: r() * TILE, z: r() * TILE, y: wx.cloudBase + r() * 120, w: size, h, seed: r() * 1000 });
    }
    // puffs
    puffs = [];
    for (const c of clouds) {
      const pr = U.rng(Math.floor(c.seed * 1000));
      const np = Math.round(8 + c.w / 120);
      for (let k = 0; k < np; k++) {
        const a = pr() * Math.PI * 2, rr = Math.sqrt(pr()) * c.w * 0.5; const hy = Math.pow(pr(), 1.4) * c.h;
        const taper = 1 - hy / c.h * 0.6;
        const s = (c.w * 0.32 + pr() * c.w * 0.25) * (0.7 + taper * 0.4);
        puffs.push({ cx: c, ox: Math.cos(a) * rr * taper, oy: hy + s * 0.25, oz: Math.sin(a) * rr * taper, s, shade: 0.35 + 0.65 * (hy / c.h) });
      }
      // flat dark base
      for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; puffs.push({ cx: c, ox: Math.cos(a) * c.w * 0.22, oy: c.w * 0.08, oz: Math.sin(a) * c.w * 0.22, s: c.w * 0.55, shade: 0.2 }); }
    }
    if (puffs.length > maxPuffs) puffs.length = maxPuffs;
    geo.instanceCount = puffs.length;
    const st = wx.cloudType === 'stratus' || wx.cloudCover > 0.75;
    layerBot.visible = layerTop.visible = st && wx.cloudCover > 0.05;
    const cv = U.clamp(wx.cloudType === 'stratus' ? wx.cloudCover : (wx.cloudCover - 0.6) / 0.4, 0, 1);
    layerBot.material.uniforms.uCover.value = layerTop.material.uniforms.uCover.value = 0.35 + cv * 0.75;
    C.layerCover = cv; C.layered = layerBot.visible;
    C._sortT = 0;
  };
  const _v = new THREE.Vector3();
  C.update = function (dt, cam, t, sky, wx) {
    if (!mesh) return;
    const off = geo.attributes.offset.array, sz = geo.attributes.sz.array, sh = geo.attributes.shade.array;
    // wrap cloud tile around camera (clouds drift with wind)
    const drift = FS.Atmo.windAt(wx.cloudBase, 0, 0, t);
    C.driftX = (C.driftX || 0) + drift.x * dt; C.driftZ = (C.driftZ || 0) + drift.z * dt;
    const baseX = cam.x - TILE / 2, baseZ = cam.z - TILE / 2;
    // in-cloud detection
    let inC = 0;
    for (const c of clouds) {
      let x = c.x + C.driftX - baseX; x = ((x % TILE) + TILE) % TILE + baseX;
      let z = c.z + C.driftZ - baseZ; z = ((z % TILE) + TILE) % TILE + baseZ;
      c.wx = x; c.wz = z;
      const dx = (cam.x - x) / (c.w * 0.45), dz = (cam.z - z) / (c.w * 0.45), dy = (cam.y - (c.y + c.h * 0.45)) / (c.h * 0.55);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1.1) inC = Math.max(inC, U.smooth(1.1, 0.6, d));
    }
    // layer in/out
    const st = layerBot.visible;
    const lb = wx.cloudBase, lt = wx.cloudType === 'stratus' || wx.cloudCover > 0.75 ? Math.max(wx.cloudTop, lb + 200) : lb;
    if (st) {
      layerBot.position.set(Math.round(cam.x / 1000) * 1000, lb, Math.round(cam.z / 1000) * 1000);
      layerTop.position.set(layerBot.position.x, lt, layerBot.position.z);
      if (cam.y > lb && cam.y < lt) inC = Math.max(inC, U.clamp(C.layerCover * 1.4, 0, 1) * U.smooth(0, 60, Math.min(cam.y - lb, lt - cam.y)));
      layerTop.material.uniforms.uT.value = layerBot.material.uniforms.uT.value = t;
    }
    C.aboveOvercast = st && C.layerCover > 0.6 && cam.y > lt;
    C.belowOvercast = st && C.layerCover > 0.6 && cam.y < lb;
    C.inCloud = U.expApproach(C.inCloud, inC, 3, dt);
    // fill instance buffers (sorted back-to-front every few frames)
    C._sortT -= dt;
    if (C._sortT <= 0) {
      C._sortT = 0.12;
      for (const p of puffs) { const x = p.cx.wx + p.ox, y = p.cx.y + p.oy, z = p.cx.wz + p.oz; p.x = x; p.y = y; p.z = z; p.d = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2; }
      puffs.sort((a, b) => b.d - a.d);
    } else for (const p of puffs) { p.x = p.cx.wx + p.ox; p.y = p.cx.y + p.oy; p.z = p.cx.wz + p.oz; }
    for (let i = 0; i < puffs.length; i++) { const p = puffs[i]; off[i * 3] = p.x; off[i * 3 + 1] = p.y; off[i * 3 + 2] = p.z; sz[i * 2] = p.s; sz[i * 2 + 1] = p.s; sh[i] = p.shade; }
    geo.attributes.offset.needsUpdate = true; geo.attributes.sz.needsUpdate = true; geo.attributes.shade.needsUpdate = true;
    // lighting
    const day = U.smooth(-0.1, 0.25, sky.sunDir.y), dusk = U.smooth(-0.14, 0.02, sky.sunDir.y) * (1 - U.smooth(0.02, 0.3, sky.sunDir.y));
    const lit = mat.uniforms.uLit.value.setRGB(0.05 + 0.95 * day, 0.055 + 0.92 * day, 0.07 + 0.9 * day);
    if (dusk > 0) lit.lerp(new THREE.Color(1, 0.6, 0.4), dusk * 0.6);
    const dark = wx.precip === 'storm' ? 0.25 : (wx.precip === 'rain' ? 0.4 : 0.55);
    mat.uniforms.uDark.value.setRGB(lit.r * dark, lit.g * dark * 1.03, lit.b * dark * 1.1);
    mat.uniforms.uSun.value.copy(sky.sunDir); mat.uniforms.uCam.value.copy(cam);
    mat.uniforms.uFogC.value.copy(sky.fogColor || new THREE.Color(0.7, 0.75, 0.8)); mat.uniforms.uFogD.value = Math.min(scene.fog.density, 1 / 4000);
    for (const L of [layerTop, layerBot]) { const u = L.material.uniforms; u.uLit.value.copy(lit); u.uDark.value.copy(mat.uniforms.uDark.value); u.uFogC.value.copy(mat.uniforms.uFogC.value); u.uFogD.value = mat.uniforms.uFogD.value; }
    if (FS.Weather && FS.Weather.flash > 0) { lit.addScalar(FS.Weather.flash * 1.5); }
  };
  return C;
})();

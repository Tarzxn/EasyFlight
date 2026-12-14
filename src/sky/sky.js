// ===== Sky dome, sun/moon/stars, lighting, fog, time of day =====
FS.Sky = (function () {
  const U = FS.U;
  const S = { hour: 11, doy: 348, lat: 51.5, sunDir: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3(), night: 0, sunElev: 30, timeScale: 1 };
  let scene, renderer, dome, stars, moon, sunLight, hemi, amb, pmrem, envRT, skyScene, skyCopy, lastEnvKey = '';
  const vs = `
    varying vec3 vDir;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){ vDir = normalize((modelMatrix * vec4(position,1.0)).xyz - cameraPosition); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p;
    #include <logdepthbuf_vertex>
    }`;
  const fs = `
    uniform vec3 uSun; uniform float uOvercast; uniform float uNight; uniform vec3 uFog; uniform float uHaze; uniform float uAboveClouds;
    varying vec3 vDir;
    #include <logdepthbuf_pars_fragment>
    vec3 skyCol(vec3 d){
      float se = uSun.y;
      float h = max(d.y, 0.0);
      float day = smoothstep(-0.12, 0.25, se);
      float dusk = smoothstep(-0.15, 0.02, se) * (1.0 - smoothstep(0.02, 0.32, se));
      vec3 zen = mix(vec3(0.004,0.008,0.022), vec3(0.11,0.30,0.72), day);
      vec3 hor = mix(vec3(0.02,0.03,0.06), vec3(0.62,0.76,0.92), day);
      float sd = max(dot(d, uSun), 0.0);
      vec3 duskC = vec3(1.0,0.45,0.18);
      hor = mix(hor, duskC * (0.45 + 0.8*pow(sd,3.0)), dusk * (0.35 + 0.65*pow(sd,2.0)));
      vec3 c = mix(hor, zen, pow(h, 0.42));
      // high-altitude darkening of zenith
      c = mix(c, c*vec3(0.55,0.6,0.85), uHaze * pow(h,0.6));
      // mie glow & sun disc
      float glow = pow(sd, 6.0)*0.25 + pow(sd, 64.0)*0.6;
      c += vec3(1.0,0.85,0.65) * glow * (day*0.8+dusk);
      float disc = smoothstep(0.99955, 0.99975, sd);
      c += vec3(30.0,26.0,20.0) * disc * smoothstep(-0.02, 0.02, se) * (1.0 - uOvercast*0.97);
      // below horizon: blend to fog / ground haze
      float below = smoothstep(0.02, -0.12, d.y);
      c = mix(c, uFog, below);
      // overcast greying
      vec3 grey = mix(vec3(0.03,0.035,0.045), vec3(0.58,0.61,0.65), day) * (0.8 + 0.2*h);
      c = mix(c, grey, uOvercast * (1.0 - uAboveClouds));
      return c;
    }
    void main(){
      #include <logdepthbuf_fragment>
      vec3 d = normalize(vDir);
      gl_FragColor = vec4(skyCol(d), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  function makeDome() {
    const g = new THREE.SphereGeometry(1, 48, 24);
    const m = new THREE.ShaderMaterial({ uniforms: { uSun: { value: S.sunDir }, uOvercast: { value: 0 }, uNight: { value: 0 }, uFog: { value: new THREE.Color() }, uHaze: { value: 0 }, uAboveClouds: { value: 0 } }, vertexShader: vs, fragmentShader: fs, side: THREE.BackSide, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.scale.setScalar(150000);
    return mesh;
  }
  function makeStars() {
    const n = 2600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), kind = new Float32Array(n), ph = new Float32Array(n);
    const r = U.rng(7);
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      pos[i * 3] = s * Math.cos(th) * 140000; pos[i * 3 + 1] = Math.abs(u) * 140000; pos[i * 3 + 2] = s * Math.sin(th) * 140000;
      const b = Math.pow(r(), 3); const t = r(); col[i * 3] = 0.8 + t * 0.2; col[i * 3 + 1] = 0.85; col[i * 3 + 2] = 1.0 - t * 0.15;
      size[i] = 700000 + b * 2200000; kind[i] = 0; ph[i] = 0;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 1)); g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { uNight: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec3 color; attribute float size; uniform float uNight; varying vec3 vC; varying float vA;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vC=color; vA=uNight; gl_PointSize = clamp(size/(-mv.z)*0.004, 1.0, 3.5); gl_Position = projectionMatrix*mv;
        #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        #include <logdepthbuf_pars_fragment>
        void main(){
        #include <logdepthbuf_fragment>
        float r = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,r)*vA; if(a<0.01) discard; gl_FragColor = vec4(vC, a); }` });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -9; return p;
  }
  function makeMoon() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,240,0.25)'); gr.addColorStop(1, 'rgba(255,255,240,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#f4f1e4'; g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(160,160,150,0.5)'; [[58, 58, 5], [70, 66, 4], [62, 72, 3], [72, 54, 3]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
    const t = new THREE.CanvasTexture(c); const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }); const s = new THREE.Sprite(m); s.scale.set(9000, 9000, 1); s.renderOrder = -8; return s;
  }
  S.init = function (sc, rend) {
    scene = sc; renderer = rend;
    dome = makeDome(); scene.add(dome);
    stars = makeStars(); scene.add(stars);
    moon = makeMoon(); scene.add(moon);
    sunLight = new THREE.DirectionalLight(0xffffff, 3); sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048); const sc2 = sunLight.shadow.camera; sc2.left = -90; sc2.right = 90; sc2.top = 90; sc2.bottom = -90; sc2.near = 10; sc2.far = 3000;
    sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.6;
    scene.add(sunLight, sunLight.target);
    hemi = new THREE.HemisphereLight(0xbdd6ff, 0x4a4a3a, 0.8); scene.add(hemi);
    amb = new THREE.AmbientLight(0x404a60, 0.1); scene.add(amb);
    scene.fog = new THREE.FogExp2(0xaabbcc, 0.00003);
    pmrem = new THREE.PMREMGenerator(renderer);
    skyScene = new THREE.Scene(); skyCopy = makeDome(); skyCopy.material = dome.material; skyCopy.scale.setScalar(100); skyScene.add(skyCopy);
    S.dome = dome; S.sunLight = sunLight; S.hemi = hemi;
  };
  S.computeSun = function () {
    const doy = S.doy, lat = S.lat * U.DEG;
    const dec = -23.44 * U.DEG * Math.cos(2 * Math.PI / 365 * (doy + 10));
    const H = (S.hour - 12) * 15 * U.DEG;
    const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI; // from north, clockwise
    S.sunElev = el * U.RAD; S.sunAz = U.wrap360(az * U.RAD);
    const d = U.dirOf(S.sunAz); S.sunDir.set(d.x * Math.cos(el), Math.sin(el), d.z * Math.cos(el)).normalize();
    // moon roughly 150 deg behind the sun, slightly higher
    const mAz = U.wrap360(S.sunAz + 165), mEl = -el * 0.85 + 0.25; const md = U.dirOf(mAz); S.moonDir.set(md.x * Math.cos(mEl), Math.sin(mEl), md.z * Math.cos(mEl)).normalize();
  };
  const _c1 = new THREE.Color(), _c2 = new THREE.Color();
  S.update = function (dt, cam, focus, wx, inCloud, overcastBelow) {
    S.hour = (S.hour + dt * S.timeScale / 3600) % 24;
    S.computeSun();
    const se = S.sunDir.y;
    const day = U.smooth(-0.1, 0.22, se), dusk = U.smooth(-0.14, 0.02, se) * (1 - U.smooth(0.02, 0.3, se));
    S.night = 1 - U.smooth(-0.12, 0.05, se);
    const alt = cam.y;
    const above = overcastBelow ? 1 : 0;
    const ov = wx.cloudCover > 0.75 && wx.cloudType !== 'cumulus' ? U.clamp((wx.cloudCover - 0.6) / 0.35, 0, 1) : wx.cloudCover * 0.25;
    const ovEff = ov * (1 - above);
    dome.position.copy(cam); stars.position.copy(cam);
    dome.material.uniforms.uOvercast.value = ovEff;
    dome.material.uniforms.uHaze.value = U.clamp(alt / 14000, 0, 1);
    dome.material.uniforms.uAboveClouds.value = above;
    // fog colour ~ horizon colour
    _c1.setRGB(0.02, 0.03, 0.055).lerp(_c2.setRGB(0.66, 0.74, 0.84), day);
    if (dusk > 0) _c1.lerp(_c2.setRGB(0.85, 0.55, 0.38), dusk * 0.6);
    _c1.lerp(_c2.setRGB(0.55 * day + 0.03, 0.58 * day + 0.035, 0.62 * day + 0.045), ovEff * 0.85);
    let vis = wx.visKm * 1000;
    if (wx.precip === 'rain') vis = Math.min(vis, 9000); if (wx.precip === 'storm') vis = Math.min(vis, 4000); if (wx.precip === 'snow') vis = Math.min(vis, 3500);
    const visEff = vis * (1 + Math.max(0, alt - 600) / 1800) * (above ? 2.5 : 1);
    let dens = 1.6 / Math.max(80, visEff);
    if (inCloud > 0) { dens = U.lerp(dens, 1 / 70, inCloud); _c1.lerp(_c2.setRGB(0.7 * day + 0.05, 0.72 * day + 0.05, 0.76 * day + 0.06), inCloud); }
    scene.fog.density = dens; scene.fog.color.copy(_c1);
    dome.material.uniforms.uFog.value.copy(_c1);
    S.fogColor = _c1;
    // sun light
    const sunVis = U.smooth(-0.04, 0.08, se) * (1 - ovEff * 0.85) * (1 - inCloud * 0.8);
    _c2.setRGB(1, 0.96, 0.9).lerp(new THREE.Color(1, 0.55, 0.3), U.clamp(1 - se * 4, 0, 1) * day);
    sunLight.color.copy(_c2); sunLight.intensity = 3.2 * sunVis + 0.0;
    // moonlight when night
    if (se < -0.05) { sunLight.position.copy(S.moonDir).multiplyScalar(1500).add(focus); sunLight.color.setRGB(0.55, 0.62, 0.85); sunLight.intensity = 0.18 * Math.max(0, S.moonDir.y) * (1 - ovEff); }
    else sunLight.position.copy(S.sunDir).multiplyScalar(1500).add(focus);
    sunLight.target.position.copy(focus); sunLight.target.updateMatrixWorld();
    hemi.intensity = 0.15 + 1.1 * day + 0.25 * ovEff * day; hemi.color.setRGB(0.6 + 0.2 * day, 0.72 + 0.1 * day, 0.95); hemi.groundColor.setRGB(0.3, 0.28, 0.22);
    amb.intensity = 0.25 + S.night * 0.35; amb.color.setRGB(0.25, 0.3, 0.45);
    // stars & moon
    stars.material.uniforms.uNight.value = U.clamp((S.night - 0.4) / 0.6, 0, 1) * (1 - ovEff) * (1 - U.clamp(inCloud, 0, 1));
    moon.position.copy(cam).addScaledVector(S.moonDir, 120000); moon.visible = S.moonDir.y > -0.05 && ovEff < 0.8;
    moon.material.opacity = 0.35 + S.night * 0.65;
    // exposure
    if (renderer) renderer.toneMappingExposure = U.lerp(1.6, 0.62, day) * (1 - 0.15 * ovEff) + dusk * 0.1;
    // environment map (refresh when sky changes noticeably)
    const key = Math.round(se * 60) + '_' + Math.round(ovEff * 10) + '_' + above;
    if (key !== lastEnvKey && renderer) {
      lastEnvKey = key; skyCopy.position.set(0, 0, 0);
      const saved = dome.position.clone();
      if (envRT) envRT.dispose();
      envRT = pmrem.fromScene(skyScene, 0, 0.1, 1000);
      scene.environment = envRT.texture;
    }
  };
  S.setTime = function (h) { S.hour = h; lastEnvKey = ''; };
  return S;
})();

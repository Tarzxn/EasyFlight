// ===== Weather presets, precipitation, lightning, windshield rain =====
FS.Weather = (function () {
  const U = FS.U, wx = FS.Atmo.wx;
  const W = { flash: 0 };
  W.presets = {
    clear: { label: 'Clear skies', windDir: 270, windKt: 6, gustKt: 0, turb: 0.05, visKm: 60, cloudCover: 0.0, cloudBase: 1500, cloudTop: 2000, cloudType: 'cumulus', precip: 'none', qnh: 1022, tempC: 14, lightning: false },
    fewclouds: { label: 'Few clouds', windDir: 240, windKt: 10, gustKt: 0, turb: 0.12, visKm: 40, cloudCover: 0.3, cloudBase: 1100, cloudTop: 2200, cloudType: 'cumulus', precip: 'none', qnh: 1016, tempC: 12, lightning: false },
    scattered: { label: 'Scattered clouds', windDir: 230, windKt: 14, gustKt: 6, turb: 0.2, visKm: 30, cloudCover: 0.55, cloudBase: 900, cloudTop: 2400, cloudType: 'cumulus', precip: 'none', qnh: 1012, tempC: 11, lightning: false },
    overcast: { label: 'Overcast', windDir: 210, windKt: 16, gustKt: 4, turb: 0.2, visKm: 15, cloudCover: 0.95, cloudBase: 700, cloudTop: 2100, cloudType: 'stratus', precip: 'none', qnh: 1006, tempC: 9, lightning: false },
    rain: { label: 'Rain', windDir: 200, windKt: 18, gustKt: 8, turb: 0.3, visKm: 8, cloudCover: 0.98, cloudBase: 450, cloudTop: 3200, cloudType: 'stratus', precip: 'rain', qnh: 998, tempC: 8, lightning: false },
    storm: { label: 'Thunderstorms', windDir: 220, windKt: 25, gustKt: 15, turb: 0.6, visKm: 5, cloudCover: 0.9, cloudBase: 420, cloudTop: 9000, cloudType: 'cb', precip: 'storm', qnh: 989, tempC: 16, lightning: true, shear: 0.3 },
    snow: { label: 'Snow', windDir: 30, windKt: 12, gustKt: 4, turb: 0.2, visKm: 3, cloudCover: 0.98, cloudBase: 500, cloudTop: 2600, cloudType: 'stratus', precip: 'snow', qnh: 1004, tempC: -3, lightning: false },
    fog: { label: 'Fog', windDir: 180, windKt: 2, gustKt: 0, turb: 0.0, visKm: 0.4, cloudCover: 0.6, cloudBase: 150, cloudTop: 450, cloudType: 'stratus', precip: 'none', qnh: 1025, tempC: 4, lightning: false },
  };
  W.apply = function (name, custom) {
    const p = Object.assign({ shear: 0 }, W.presets[name] || {}, custom || {});
    Object.assign(wx, p); wx.preset = name;
    if (FS.Clouds && FS.Clouds.generate) FS.Clouds.generate(wx);
    FS.Terrain.snowLine = wx.tempC < 0 ? 200 : 1450;
    if (FS.Events) FS.Events.emit('weather', wx);
  };
  // ---- precipitation particles ----
  let scene, rain, snow, rainPos, snowPos, overlay, octx;
  const NR = 6000, NS = 5000, BOX = 140;
  W.init = function (sc) {
    scene = sc;
    rainPos = new Float32Array(NR * 6);
    for (let i = 0; i < NR; i++) { const x = (Math.random() - 0.5) * BOX, y = (Math.random() - 0.5) * BOX, z = (Math.random() - 0.5) * BOX; rainPos.set([x, y, z, x, y - 1, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0.35, depthWrite: false })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);
    snowPos = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) snowPos.set([(Math.random() - 0.5) * BOX, (Math.random() - 0.5) * BOX, (Math.random() - 0.5) * BOX], i * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, transparent: true, opacity: 0.85, depthWrite: false })); snow.frustumCulled = false; snow.visible = false; scene.add(snow);
    // windshield overlay canvas
    overlay = document.getElementById('rainOverlay'); if (overlay) octx = overlay.getContext('2d');
    W.drops = [];
  };
  let lastCam = null, thunderQ = [];
  W.update = function (dt, cam, vel, cockpit, t, agl) {
    const p = wx.precip, raining = (p === 'rain' || p === 'storm');
    const belowBase = cam.y < wx.cloudBase + 300;
    rain.visible = raining && belowBase; snow.visible = p === 'snow' && belowBase;
    const wind = FS.Atmo.windAt(Math.max(agl, 10), cam.x, cam.z, t);
    // relative motion of the air mass w.r.t. camera
    const rvx = wind.x - (vel ? vel.x : 0), rvz = wind.z - (vel ? vel.z : 0), rvy = -(vel ? vel.y : 0);
    if (rain.visible) {
      const fall = 9, len = 0.06;
      const dx = rvx * dt, dy = (rvy - fall) * dt, dz = rvz * dt;
      for (let i = 0; i < NR; i++) {
        let x = rainPos[i * 6] + dx, y = rainPos[i * 6 + 1] + dy, z = rainPos[i * 6 + 2] + dz;
        const h = BOX / 2; if (x > h) x -= BOX; if (x < -h) x += BOX; if (y < -h) y += BOX; if (y > h) y -= BOX; if (z > h) z -= BOX; if (z < -h) z += BOX;
        rainPos[i * 6] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z;
        rainPos[i * 6 + 3] = x - rvx * len; rainPos[i * 6 + 4] = y - (rvy - fall) * len; rainPos[i * 6 + 5] = z - rvz * len;
      }
      rain.geometry.attributes.position.needsUpdate = true; rain.position.copy(cam);
      rain.material.opacity = p === 'storm' ? 0.45 : 0.3;
    }
    if (snow.visible) {
      const fall = 1.4;
      for (let i = 0; i < NS; i++) {
        let x = snowPos[i * 3] + (rvx + Math.sin(t + i) * 0.6) * dt, y = snowPos[i * 3 + 1] + (rvy - fall) * dt, z = snowPos[i * 3 + 2] + (rvz + Math.cos(t * 0.7 + i) * 0.6) * dt;
        const h = BOX / 2; if (x > h) x -= BOX; if (x < -h) x += BOX; if (y < -h) y += BOX; if (y > h) y -= BOX; if (z > h) z -= BOX; if (z < -h) z += BOX;
        snowPos[i * 3] = x; snowPos[i * 3 + 1] = y; snowPos[i * 3 + 2] = z;
      }
      snow.geometry.attributes.position.needsUpdate = true; snow.position.copy(cam);
    }
    // lightning
    W.flash = Math.max(0, W.flash - dt * 4);
    if (wx.lightning && Math.random() < dt * 0.12) {
      W.flash = 1; const dist = 1500 + Math.random() * 12000; thunderQ.push({ t: dist / 343, gain: U.clamp(4000 / dist, 0.15, 1) });
      if (Math.random() < 0.3) setTimeout(() => { W.flash = 0.8; }, 120);
    }
    for (let i = thunderQ.length - 1; i >= 0; i--) { thunderQ[i].t -= dt; if (thunderQ[i].t <= 0) { FS.Audio && FS.Audio.thunder(thunderQ[i].gain); thunderQ.splice(i, 1); } }
    // windshield drops
    if (octx) {
      const show = cockpit && (raining || p === 'snow') && belowBase;
      overlay.style.display = show ? 'block' : 'none';
      if (show) drawDrops(dt, vel ? vel.length() : 0, p);
      else if (W.drops.length) W.drops.length = 0;
    }
  };
  function drawDrops(dt, spd, p) {
    const w = overlay.width = overlay.clientWidth, h = overlay.height = overlay.clientHeight;
    octx.clearRect(0, 0, w, h);
    const rate = (p === 'storm' ? 90 : 45) * (0.5 + Math.min(1, spd / 60));
    for (let i = 0; i < rate * dt; i++) if (W.drops.length < 500) W.drops.push({ x: Math.random() * w, y: Math.random() * h * 0.75, r: 1 + Math.random() * (p === 'snow' ? 3 : 2.2), life: 2 + Math.random() * 3, vy: 0, vx: 0 });
    const streak = Math.min(1, spd / 50);
    for (let i = W.drops.length - 1; i >= 0; i--) {
      const d = W.drops[i]; d.life -= dt;
      // airflow pushes drops outward/upward at speed
      d.vx += (d.x - w / 2) / w * streak * 600 * dt; d.vy += (streak > 0.2 ? -streak * 500 : 60) * dt;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.life <= 0 || d.y < -10 || d.y > h || d.x < -10 || d.x > w + 10) { W.drops.splice(i, 1); continue; }
      octx.fillStyle = p === 'snow' ? 'rgba(255,255,255,0.7)' : 'rgba(200,215,230,0.35)';
      octx.beginPath(); octx.ellipse(d.x, d.y, d.r, d.r * (1 + Math.abs(d.vy) / 300), 0, 0, Math.PI * 2); octx.fill();
      if (p !== 'snow') { octx.strokeStyle = 'rgba(255,255,255,0.25)'; octx.lineWidth = 0.6; octx.stroke(); }
    }
  }
  return W;
})();

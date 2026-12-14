// ===== ISA atmosphere, wind & turbulence =====
FS.Atmo = (function () {
  const U = FS.U;
  const R = 287.053, g0 = 9.80665, T0 = 288.15, P0 = 101325, L = 0.0065;
  // weather state (set by weather module / menus)
  const wx = {
    preset: 'fewclouds', windDir: 240, windKt: 10, gustKt: 0, turb: 0.15, // turb 0..1
    qnh: 1013.25, tempC: 12, visKm: 40, cloudBase: 1200, cloudTop: 2400, cloudCover: 0.35,
    cloudType: 'cumulus', precip: 'none', precipRate: 0, lightning: false, shear: 0,
  };
  // ISA with temperature offset; h in metres (geopotential approx)
  function state(h) {
    const dT = (wx.tempC - 15);
    h = Math.max(-500, h);
    let T, P;
    if (h < 11000) { T = T0 - L * h; P = P0 * Math.pow(T / T0, g0 / (L * R)); }
    else { const T11 = T0 - L * 11000; const P11 = P0 * Math.pow(T11 / T0, g0 / (L * R)); T = T11; P = P11 * Math.exp(-g0 * (h - 11000) / (R * T11)); }
    P *= (wx.qnh * 100) / P0;
    const Ta = T + dT;
    const rho = P / (R * Ta);
    const a = Math.sqrt(1.4 * R * Ta);
    return { T: Ta, P, rho, a, sigma: rho / 1.225, delta: P / P0 };
  }
  // pressure altitude from true altitude (used for STD / FL display)
  function pressureAlt(h) { // returns metres
    const dq = (wx.qnh - 1013.25) * 8.43; // ~27ft/hPa = 8.23m
    return h - dq;
  }
  // wind vector at altitude h (m) world {x,z} m/s (blows FROM windDir)
  const turbState = { u: 0, v: 0, w: 0, t: 0 };
  const noise = FS.Noise.make(99);
  function windAt(h, x, z, t) {
    // wind increases with altitude (power law), veers 30deg by 3000m, jet-stream-ish above FL250
    const hAgl = Math.max(h, 2);
    let spd = wx.windKt * U.KT * Math.pow(Math.min(hAgl, 600) / 10, 0.14) / Math.pow(60, 0.14) * 1.0;
    if (h > 600) spd = wx.windKt * U.KT * (1 + (h - 600) / 9000 * 1.6);
    if (h > 7600) spd += (h - 7600) / 3000 * 15;
    const veer = U.clamp(h / 3000, 0, 1) * 30;
    const dir = (wx.windDir + veer) * U.DEG;
    let gx = 0, gz = 0;
    if (wx.gustKt > 0) {
      const gf = Math.max(0, noise.n2(t * 0.25, 3.7)) * wx.gustKt * U.KT;
      gx = gf; gz = gf;
    }
    // FROM direction -> blowing toward dir+180
    const sx = -Math.sin(dir), sz = Math.cos(dir);
    return { x: sx * (spd + gx * 0.7), z: sz * (spd + gz * 0.7), y: 0 };
  }
  // turbulence: filtered noise, returns body-ish velocity perturbation in world frame and rotational gusts
  function turbulence(h, agl, t, V) {
    let inten = wx.turb;
    if (wx.precip === 'storm') inten = Math.max(inten, 0.6);
    // inside cumulus is bumpier
    if (FS.Clouds && FS.Clouds.inCloud > 0.3 && wx.cloudType !== 'stratus') inten += 0.25 * FS.Clouds.inCloud;
    // thermals/mechanical turbulence low level
    if (agl < 600) inten += 0.08 * (wx.windKt / 20);
    const s = inten * 2.2; // m/s rms
    const f = 0.35 + V / 300;
    const u = noise.fbm(t * f, 10.1, 3) * s, v = noise.fbm(t * f, 20.7, 3) * s, w = noise.fbm(t * f * 1.3, 31.3, 3) * s * 1.2;
    // wind shear (microburst-ish) on approach if configured
    let sh = 0; if (wx.shear > 0 && agl < 400 && agl > 20) sh = -wx.shear * 6 * Math.sin(agl / 400 * Math.PI);
    return { x: u, y: w + sh, z: v };
  }
  function oatC(h) { return state(h).T - 273.15; }
  return { wx, state, windAt, turbulence, pressureAlt, oatC };
})();

// ===== 6-DOF flight dynamics, Airbus-style fly-by-wire and landing gear =====
FS.FDM = (function () {
  const U = FS.U, V3 = THREE.Vector3, Q = THREE.Quaternion;
  const _v = new V3(), _v2 = new V3(), _v3 = new V3(), _q = new Q(), _qi = new Q();

  function FDM(type) {
    this.t = type;
    this.pos = new V3(0, 1000, 0); this.vel = new V3(0, 0, -120); this.quat = new Q();
    this.p = 0; this.q = 0; this.r = 0; // aero body rates (roll right, pitch up, yaw right)
    this.payload = type.defaultPax * type.paxMass + type.defaultCargo;
    this.fuel = type.defaultFuel; this.mass = type.oew + this.payload + this.fuel;
    // pilot inputs
    this.in = { pitch: 0, roll: 0, yaw: 0, brakeL: 0, brakeR: 0, tiller: 0 };
    this.parkBrake = false;
    this.lever = [0, 0]; this.rev = [0, 0];
    this.flapLever = 0; this.flapPos = 0; this.flapTarget = 0; this.confIdx = 0;
    this.sbLever = 0; this.spoilersArmed = false; this.spoilers = 0; this.gsDeployed = false;
    this.gearLever = true; this.gearPos = 1; this.gearDoors = 0;
    this.autobrake = 0; // 0 off 1 LO 2 MED 3 MAX
    this.abActive = false;
    // surfaces
    this.de = 0; this.da = 0; this.dr = 0; this.ths = 0.02; this.rollSpoiler = 0;
    this.law = 'normal'; this.mode = 'ground'; this.flightBlend = 0; this.airTimer = 0; this.groundTimer = 0;
    this.gRef = 0; this.phiHold = 0; this.thetaRef = 0; this.qI = 0; this.pI = 0; this.flareNose = 0;
    this.protAlpha = false; this.alphaFloor = false; this.stickNeutralT = 0;
    this.engines = [new FS.Engine(type.eng, 0), new FS.Engine(type.eng, 1)];
    this.n1Cmd = [0, 0];
    // outputs
    this.o = { ias: 0, tas: 0, gs: 0, mach: 0, alpha: 0, beta: 0, vs: 0, nz: 1, ny: 0, ra: 0, agl: 0, hdg: 0, trk: 0,
      pitch: 0, bank: 0, gamma: 0, wow: [false, false, false], onGround: true, thrust: 0, qbar: 0, rho: 1.225, alt: 0, oat: 15,
      wind: { x: 0, z: 0 }, windSpdKt: 0, windDirDeg: 0, iasTrend: 0, gload: 1, gsKt: 0, tdVs: 0, lastTouch: null };
    this.contacts = []; this.crash = null; this.crashEnabled = true; this.hardLanding = 0;
    this.time = 0; this.ap = null; // set by autopilot module (gamma/phi commands)
    this.extForce = new V3(); this.slew = false; this.unlimitedFuel = false;
    this.computeInertia();
    this.groundAt = (x, z) => (FS.World ? FS.World.groundHeight(x, z) : 0);
    this.surfaceAt = (x, z) => (FS.World && FS.World.surfaceType ? FS.World.surfaceType(x, z) : 'asphalt');
    this._prevIas = 0;
  }
  FDM.prototype.computeInertia = function () {
    const I = this.t.I0, s = this.mass / I.mass;
    this.Ixx = I.xx * s; this.Iyy = I.yy * s; this.Izz = I.zz * s;
  };
  // ---- orientation helpers ----
  FDM.prototype.euler = function () {
    // returns heading (deg true), pitch (rad), bank (rad)
    const fwd = _v.set(0, 0, -1).applyQuaternion(this.quat);
    const right = _v2.set(1, 0, 0).applyQuaternion(this.quat);
    const up = _v3.set(0, 1, 0).applyQuaternion(this.quat);
    const pitch = Math.asin(U.clamp(fwd.y, -1, 1));
    const hdg = U.hdgOf(fwd.x, fwd.z);
    // bank: angle of right wing below horizon, sign so right wing down = positive
    const bank = Math.atan2(-right.y, up.y);
    return { hdg, pitch, bank };
  };
  FDM.prototype.setAttitude = function (hdgDeg, pitchRad, bankRad) {
    // yaw about world Y (heading clockwise from north -> negative rotation), then pitch about local X, then roll about local Z (-bank)
    const qy = new Q().setFromAxisAngle(new V3(0, 1, 0), -hdgDeg * U.DEG);
    const qp = new Q().setFromAxisAngle(new V3(1, 0, 0), pitchRad);
    const qr = new Q().setFromAxisAngle(new V3(0, 0, 1), -bankRad);
    this.quat.copy(qy).multiply(qp).multiply(qr);
  };
  FDM.prototype.confFromLever = function () {
    const L = this.flapLever, gs = this.o.ias;
    if (L === 0) return 0;
    if (L === 1) { // 1+F for takeoff / approach below 100 kt or on ground; 1 in flight above 210 or after retraction
      if (this.o.onGround) return 2;
      if (this.confIdx === 2 && gs < 210) return 2;
      return 1;
    }
    return L + 1; // 2->3, 3->4, 4->5
  };
  // conf interpolation table
  FDM.prototype.confData = function (fp) {
    const c = this.t.aero.conf, i = Math.min(4, Math.floor(fp)), f = fp - i, a = c[i], b = c[Math.min(5, i + 1)];
    return [U.lerp(a[0], b[0], f), U.lerp(a[1], b[1], f), U.lerp(a[2], b[2], f), U.lerp(a[3], b[3], f)];
  };

  // ======================= main step =======================
  FDM.prototype.step = function (dt, env) {
    const t = this.t, A = t.aero, o = this.o;
    this.time += dt;
    if (this.slew) { this.vel.set(0, 0, 0); this.p = this.q = this.r = 0; return; }
    // ---- environment ----
    const h = this.pos.y;
    const atm = FS.Atmo.state(h);
    const gH = Math.max(this.groundAt(this.pos.x, this.pos.z), env && env.water === false ? -1e9 : 0);
    o.agl = h - gH; o.ra = o.agl + t.gear.main[1] - 0.0;
    const wind = FS.Atmo.windAt(o.agl, this.pos.x, this.pos.z, this.time);
    const turb = (o.agl > 3) ? FS.Atmo.turbulence(h, o.agl, this.time, this.vel.length()) : { x: 0, y: 0, z: 0 };
    const gnd = Math.min(1, Math.max(0, o.agl / 30));
    _v.set(this.vel.x - wind.x * gnd - turb.x, this.vel.y - turb.y, this.vel.z - wind.z * gnd - turb.z); // air-relative (wind fades near ground for stability)
    _qi.copy(this.quat).invert();
    const vb = _v.clone().applyQuaternion(_qi);
    const u = -vb.z, v = vb.x, w = -vb.y;
    const V = Math.max(0.01, Math.sqrt(u * u + v * v + w * w));
    const alpha = V > 3 ? Math.atan2(w, Math.max(u, 0.5)) : 0;
    const beta = V > 3 ? Math.asin(U.clamp(v / V, -1, 1)) : 0;
    const qbar = 0.5 * atm.rho * V * V;
    const mach = V / atm.a;
    const Vd = Math.max(V, 25);
    // ---- surfaces & config animation ----
    this.confIdx = this.confFromLever();
    const flapRate = this.t.id === 'a350' ? 0.11 : 0.14;
    this.flapPos = U.approach(this.flapPos, this.confIdx, flapRate, dt);
    const hydOK = env && env.hyd ? env.hyd : { g: true, b: true, y: true };
    const gearTarget = this.gearLever ? 1 : 0;
    if (!(gearTarget === 0 && this.anyWow())) {
      if (hydOK.g || (gearTarget === 1 && env && env.gravityExt)) this.gearPos = U.approach(this.gearPos, gearTarget, gearTarget ? 0.1 : 0.12, dt);
    }
    // speedbrakes / ground spoilers
    this.updateSpoilers(dt);
    // ---- fly-by-wire ----
    this.flightControl(dt, { V, alpha, beta, qbar, mach, atm });
    // ---- aero coefficients ----
    const cd = this.confData(this.flapPos);
    const CL0 = cd[0], aStall0 = cd[1];
    const sweepF = 1 / Math.sqrt(Math.max(0.3, 1 - Math.pow(Math.min(mach, 0.9) * 0.83, 2)));
    const CLa = A.CLa * Math.min(sweepF, 1.45);
    const aStall = aStall0 * (1 - 0.55 * U.clamp(mach - 0.55, 0, 0.35));
    const CLmax = CL0 + CLa * aStall;
    let CL;
    if (alpha > aStall) CL = Math.max(CLmax - 3.2 * (alpha - aStall), 1.05 * Math.sin(2 * alpha));
    else if (alpha < -0.26) CL = Math.min(CL0 + CLa * -0.26 + 2.0 * (alpha + 0.26), 1.05 * Math.sin(2 * alpha));
    else CL = CL0 + CLa * alpha;
    CL += 0.35 * this.de + 5.5 * this.q * t.c / (2 * Vd);
    const sp = this.spoilers;
    CL -= sp * (this.o.onGround ? 0.75 : 0.42) * Math.max(0.3, CL / 1.5);
    // ground effect
    const hb = Math.max(0.02, (o.agl - 2) / t.b);
    const geInd = (16 * hb) * (16 * hb) / (1 + (16 * hb) * (16 * hb));
    CL *= 1 + 0.12 * Math.max(0, 1 - hb * 2.5);
    const k = 1 / (Math.PI * t.e * t.AR);
    const Mcrit = A.Mdd - 0.108;
    const CDw = mach > Mcrit ? 20 * Math.pow(mach - Mcrit, 4) : 0;
    const stallDrag = alpha > aStall ? 1.2 * Math.pow(Math.sin(alpha - aStall), 1) : 0;
    let CD = A.CD0 + cd[2] + 0.021 * this.gearPos + 0.055 * sp + k * CL * CL * geInd + CDw + 0.35 * beta * beta + stallDrag;
    // engine-out windmill/ reverser drag handled by thrust
    const CY = A.CYb * beta + A.CYdr * this.dr;
    const L = qbar * t.S * CL, D = qbar * t.S * CD, Y = qbar * t.S * CY;
    // force in aero body axes
    const ux = u / V, vy = v / V, wz = w / V;
    let Fx = -D * ux + L * Math.sin(alpha);
    let Fy = -D * vy + Y;
    let Fz = -D * wz - L * Math.cos(alpha);
    // ---- engines ----
    let T = 0, Tl = 0, Tr = 0;
    const sys = env && env.sys;
    for (let i = 0; i < 2; i++) {
      const e = this.engines[i];
      const fuelAvail = this.fuel > 1 && (!sys || sys.fuelAvailable(i));
      const th = e.update(dt, this.n1Cmd[i], this.rev[i], { atm, mach, bleed: sys ? sys.bleedPsi(i) : 40, fuelAvail, speedup: sys ? sys.startSpeedup : 1 });
      if (i === 0) Tl = th; else Tr = th; T += th;
    }
    Fx += T;
    // ---- moments (aero body) ----
    const bv = t.b / (2 * Vd), cv = t.c / (2 * Vd);
    const Cl = A.Clb * beta + A.Clp * this.p * bv + A.Clr * this.r * bv + A.Clda * this.da + A.Clsp * this.rollSpoiler;
    const Cm = cd[3] + A.CmA * alpha + A.Cmq * this.q * cv + A.Cmde * this.de + A.Cmths * this.ths - 0.015 * sp;
    const Cn = A.Cnb * beta + A.Cnr * this.r * bv + A.Cnp * this.p * bv + A.Cnda * this.da + A.Cndr * this.dr;
    const ey = t.eng.y, ez = -t.eng.yOff;
    let Lm = qbar * t.S * t.b * Cl;
    let Mm = qbar * t.S * t.c * Cm + ez * T * 0.55;
    let Nm = qbar * t.S * t.b * Cn + ey * (Tl - Tr);
    // ---- forces to world ----
    const Fb = new V3(Fy, -Fz, -Fx).applyQuaternion(this.quat); // three body -> world
    const F = Fb; F.y -= this.mass * U.G; F.add(this.extForce);
    // ---- landing gear & contact ----
    const gT = this.groundForces(dt, F);
    // ground torque world -> body aero
    if (gT) {
      const tb = gT.applyQuaternion(_qi);
      Lm += -tb.z; Mm += tb.x; Nm += -tb.y;
    }
    // ---- integrate ----
    const acc = F.multiplyScalar(1 / this.mass);
    this.vel.addScaledVector(acc, dt);
    this.pos.addScaledVector(this.vel, dt);
    const Ixx = this.Ixx, Iyy = this.Iyy, Izz = this.Izz, p = this.p, q = this.q, r = this.r;
    this.p += dt * (Lm - (Izz - Iyy) * q * r) / Ixx;
    this.q += dt * (Mm - (Ixx - Izz) * p * r) / Iyy;
    this.r += dt * (Nm - (Iyy - Ixx) * p * q) / Izz;
    const wx = this.q, wy = -this.r, wzz = -this.p;
    _q.set(wx * 0.5 * dt, wy * 0.5 * dt, wzz * 0.5 * dt, 0);
    const qq = this.quat.clone().multiply(_q);
    this.quat.x += qq.x; this.quat.y += qq.y; this.quat.z += qq.z; this.quat.w += qq.w; this.quat.normalize();
    // ---- fuel ----
    const ff = this.engines[0].ff + this.engines[1].ff + (env && env.apuFF ? env.apuFF : 0); // kg/h
    if (!this.unlimitedFuel) this.fuel = Math.max(0, this.fuel - ff / 3600 * dt);
    this.mass = t.oew + this.payload + this.fuel;
    this.computeInertia();
    if (!isFinite(this.pos.y) || !isFinite(this.vel.x) || !isFinite(this.quat.w)) { if (this._good) this.load(this._good); else { this.vel.set(0, 0, -100); this.quat.set(0, 0, 0, 1); } this.p = this.q = this.r = 0; return; }
    if ((this._gc = (this._gc || 0) + 1) % 240 === 0) this._good = this.serialize();
    // ---- outputs ----
    const e = this.euler();
    o.hdg = e.hdg; o.pitch = e.pitch; o.bank = e.bank; o.alpha = alpha; o.beta = beta; o.qbar = qbar; o.mach = mach; o.rho = atm.rho; o.oat = atm.T - 273.15;
    o.tas = V / U.KT; o.ias = Math.sqrt(2 * qbar / 1.225) / U.KT * (1 + 0.0) ;
    // compressibility correction to CAS (approx)
    o.ias = this.casFromTas(V, atm) / U.KT;
    const gsv = Math.hypot(this.vel.x, this.vel.z); o.gs = gsv; o.gsKt = gsv / U.KT;
    o.trk = gsv > 1 ? U.hdgOf(this.vel.x, this.vel.z) : e.hdg;
    o.vs = this.vel.y; o.gamma = Math.atan2(this.vel.y, Math.max(1, gsv));
    o.alt = h; o.thrust = T;
    o.nz = -(Fz + (gT ? 0 : 0)) / (this.mass * U.G); // aero load factor (body z, positive up)
    // total load factor incl ground (for g-meter)
    const accB = acc.clone(); accB.y += U.G; accB.applyQuaternion(_qi); o.gload = accB.y / U.G; o.ny = accB.x / U.G;
    o.wind.x = wind.x; o.wind.z = wind.z; o.windSpdKt = Math.hypot(wind.x, wind.z) / U.KT; o.windDirDeg = U.wrap360(U.hdgOf(-wind.x, -wind.z));
    const trend = (o.ias - this._prevIas) / Math.max(dt, 1e-3); this._prevIas = o.ias;
    o.iasTrend = U.expApproach(o.iasTrend, trend * 10, 1.5, dt); // kt in 10 s
    this.alpha = alpha; this.V = V; this.atm = atm;
    this.cl = CL; this.cd = CD; this.aStall = aStall;
  };
  FDM.prototype.casFromTas = function (V, atm) {
    // CAS from TAS via impact pressure
    const M = V / atm.a; const qc = atm.P * (Math.pow(1 + 0.2 * M * M, 3.5) - 1);
    return 340.294 * Math.sqrt(5 * (Math.pow(qc / 101325 + 1, 2 / 7) - 1));
  };
  FDM.prototype.anyWow = function () { return this.o.wow[1] || this.o.wow[2] || this.o.wow[0]; };

  // ---- spoilers ----
  FDM.prototype.updateSpoilers = function (dt) {
    const o = this.o;
    const levIdle = this.lever[0] < 0.05 && this.lever[1] < 0.05;
    const revAny = this.rev[0] > 0 || this.rev[1] > 0;
    const mainWow = o.wow[1] && o.wow[2];
    if (this.spoilersArmed || revAny) {
      if (mainWow && o.gsKt > 60 && (levIdle || revAny)) this.gsDeployed = true;
    }
    if (this.gsDeployed && (!levIdle && !revAny)) this.gsDeployed = false;
    if (this.gsDeployed && o.gsKt < 20 && !this.spoilersArmed) this.gsDeployed = false;
    let target = this.gsDeployed ? 1 : this.sbLever * (o.onGround ? 1 : 0.6);
    // speedbrake inhibition with flaps FULL or alpha prot
    if (!this.gsDeployed && (this.confIdx === 5 || this.protAlpha)) target = 0;
    this.spoilers = U.approach(this.spoilers, target, 0.9, dt);
  };

  // ---- flight control laws ----
  FDM.prototype.flightControl = function (dt, s) {
    const t = this.t, A = t.aero, o = this.o, inp = this.in;
    const V = s.V, Vd = Math.max(V, 30), qbar = Math.max(s.qbar, 200);
    const e = { pitch: o.pitch, bank: o.bank };
    const mainWow = o.wow[1] || o.wow[2];
    // mode transitions
    if (mainWow) { this.groundTimer += dt; this.airTimer = 0; } else { this.airTimer += dt; this.groundTimer = 0; }
    if (this.mode === 'ground' && this.airTimer > 0.4) { this.mode = 'flight'; this.gRef = o.gamma; this.phiHold = o.bank; this.qI = 0; }
    if (this.mode === 'flight' && o.ra < 50 * U.FT && o.vs < 0 && this.airTimer > 5) { this.mode = 'flare'; this.thetaRef = o.pitch; this.flareNose = 0; }
    if (this.mode === 'flare' && o.ra > 100 * U.FT) { this.mode = 'flight'; this.gRef = o.gamma; }
    if ((this.mode === 'flight' || this.mode === 'flare') && this.groundTimer > 0.6) { this.mode = 'ground'; }
    this.flightBlend = U.approach(this.flightBlend, this.mode === 'ground' ? 0 : 1, this.mode === 'ground' ? 0.5 : 0.25, dt);
    const ap = this.ap && this.ap.active ? this.ap : null;
    const ctrlDead = (x) => Math.abs(x) < 0.04 ? 0 : x;
    const sP = ctrlDead(inp.pitch), sR = ctrlDead(inp.roll);
    // dynamic-inversion effectiveness
    const Ep = qbar * t.S * t.c * A.Cmde / this.Iyy;
    const cd = this.confData(this.flapPos);
    const cv = t.c / (2 * Vd), bv = t.b / (2 * Vd);
    // ===== pitch =====
    let deCmd;
    const direct = this.law === 'direct';
    const deDirect = U.clamp(sP * 0.52 * (o.onGround ? 1 : 0.8), -0.52, 0.52);
    if (direct || this.flightBlend < 0.01) {
      deCmd = deDirect;
      if (direct && !o.onGround) this.ths = U.clamp(this.ths + (inp.trimRate || 0) * 0.008 * dt, -0.07, 0.235);
      this.qI = 0;
      if (o.onGround) this.gRef = o.gamma; // keep in sync
    } else {
      let qCmd;
      const g = U.G;
      const phiC = U.clamp(e.bank, -33 * U.DEG, 33 * U.DEG);
      const qTurn = g / Vd * Math.sin(phiC) * Math.tan(phiC) + (Math.abs(e.bank) > 33 * U.DEG ? 0 : 0);
      if (this.mode === 'flare' && !ap) {
        if (o.ra < 30 * U.FT) this.flareNose = Math.min(this.flareNose + (2 * U.DEG / 8) * dt, 2 * U.DEG);
        if (Math.abs(sP) > 0.02) this.thetaRef = o.pitch + sP * 0.02;
        qCmd = 1.4 * (this.thetaRef - this.flareNose - o.pitch) + sP * 0.11;
      } else {
        if (ap) {
          this.gRef = U.approach(this.gRef, ap.gammaCmd, (ap.gammaRate || 1.5) * U.DEG, dt);
          if (ap.thetaCmd !== undefined && ap.thetaCmd !== null) this.gRef = o.gamma + (ap.thetaCmd - o.pitch);
        } else if (sP !== 0) {
          const dn = sP > 0 ? sP * 1.5 : sP * 2.0;
          this.gRef += dn * g / Vd * dt;
          this.gRef = U.clamp(this.gRef, o.gamma - 4 * U.DEG, o.gamma + 4 * U.DEG);
        }
        this.gRef = U.clamp(this.gRef, -25 * U.DEG, 25 * U.DEG);
        qCmd = 1.1 * (this.gRef - o.gamma) + qTurn;
        if (!ap && sP !== 0) qCmd += (sP > 0 ? sP * 1.5 : sP * 2.0) * g / Vd;
      }
      // pitch attitude protection
      if (this.law === 'normal') {
        if (o.pitch > 25 * U.DEG) qCmd = Math.min(qCmd, (30 * U.DEG - o.pitch) * 1.2);
        if (o.pitch < -12 * U.DEG) qCmd = Math.max(qCmd, (-15 * U.DEG - o.pitch) * 1.2);
        // alpha protection
        const aProt = this.aStall - 3.3 * U.DEG, aMax = this.aStall - 1.2 * U.DEG;
        const al = s.alpha;
        if (!o.onGround && this.airTimer > 3 && (al > aProt || (this.protAlpha && sP > -0.5))) {
          this.protAlpha = al > aProt - 1 * U.DEG || sP > 0.05;
          const aT = aProt + Math.max(0, sP) * (aMax - aProt);
          const qLim = 1.6 * (aT - al) + qTurn;
          if (qCmd > qLim) { qCmd = qLim; this.gRef = o.gamma; }
        } else this.protAlpha = false;
        this.alphaFloor = !o.onGround && this.airTimer > 3 && al > aProt + 0.5 * (aMax - aProt) && o.ra > 100 * U.FT;
        // high speed protection
        const vmo = t.vmo, ias = o.ias;
        if (ias > vmo + 6) { qCmd += (ias - vmo - 6) * 0.0035; if (this.gRef < o.gamma) this.gRef = o.gamma; }
        if (o.mach > t.mmo + 0.01) { qCmd += (o.mach - t.mmo - 0.01) * 2.5; }
      }
      // inversion
      const thrustM = -t.eng.yOff * o.thrust * 0.55 / (qbar * t.S * t.c);
      const CmStatic = cd[3] + A.CmA * s.alpha + A.Cmths * this.ths + A.Cmq * this.q * cv + thrustM - 0.015 * this.spoilers;
      const de0 = -CmStatic / A.Cmde;
      const err = qCmd - this.q;
      this.qI = U.clamp(this.qI + err * 1.2 * dt, -0.3, 0.3);
      deCmd = de0 + (3.0 * err + this.qI) / Math.max(Ep, 0.3);
      deCmd = U.lerp(deDirect, deCmd, this.flightBlend);
      // auto trim (THS) offloads elevator, frozen in flare / below 50 ft / alpha prot
      if (this.mode === 'flight' && !this.protAlpha && this.law !== 'direct') {
        this.ths = U.clamp(this.ths + U.clamp(deCmd * 0.6, -0.3 * U.DEG, 0.3 * U.DEG) * dt * 3, -0.07, 0.235);
      }
    }
    if (o.onGround && this.flightBlend < 0.5) {
      // takeoff trim set from CG
      this.ths = U.approach(this.ths, 0.035, 0.01, dt);
    }
    deCmd = U.clamp(deCmd, -0.52, 0.52);
    this.de = U.approach(this.de, deCmd, 0.7, dt);
    // ===== roll =====
    let daCmd;
    const daDirect = sR * 0.44;
    if (direct || this.flightBlend < 0.01 || this.mode === 'ground') {
      daCmd = daDirect * (o.onGround ? 0.6 : 1);
      this.phiHold = e.bank; this.pI = 0;
    } else {
      let pCmd;
      const maxBank = this.protAlpha ? 45 * U.DEG : 67 * U.DEG;
      if (ap && ap.phiCmd !== undefined) {
        pCmd = U.clamp(1.0 * (ap.phiCmd - e.bank), -(ap.rollRate || 5) * U.DEG, (ap.rollRate || 5) * U.DEG);
        this.phiHold = e.bank;
      } else if (sR !== 0) {
        pCmd = sR * 15 * U.DEG;
        this.phiHold = U.clamp(e.bank, -33 * U.DEG, 33 * U.DEG);
        if (e.bank > maxBank && pCmd > 0) pCmd = -(e.bank - maxBank) * 2;
        if (e.bank < -maxBank && pCmd < 0) pCmd = (-maxBank - e.bank) * 2;
      } else {
        pCmd = U.clamp(1.2 * (this.phiHold - e.bank), -7 * U.DEG, 7 * U.DEG);
      }
      if (this.law === 'alternate') pCmd = sR * 15 * U.DEG;
      const Er = qbar * t.S * t.b / this.Ixx;
      const errp = pCmd - this.p;
      this.pI = U.clamp(this.pI + errp * 1.0 * dt, -0.2, 0.2);
      const ClNeed = (3.5 * errp + this.pI) / Math.max(Er, 0.3);
      const ClNat = A.Clb * s.beta + A.Clp * this.p * bv + A.Clr * this.r * bv;
      daCmd = (ClNeed - ClNat) / A.Clda;
      daCmd = U.lerp(daDirect, daCmd, this.flightBlend);
    }
    daCmd = U.clamp(daCmd, -0.6, 0.6);
    const daSurf = U.clamp(daCmd, -0.44, 0.44);
    this.rollSpoiler = U.clamp((Math.abs(daCmd) - 0.2) / 0.4, 0, 1) * Math.sign(daCmd);
    this.da = U.approach(this.da, daSurf, 1.0, dt);
    // ===== yaw =====
    const iasKt = o.ias;
    const rMax = U.lerp(30, 3.5, U.clamp((iasKt - 160) / 220, 0, 1)) * U.DEG;
    let drCmd = this.in.yaw * rMax;
    if (!direct && this.mode !== 'ground' && this.flightBlend > 0.5) {
      const rc = U.G * Math.sin(e.bank) * Math.cos(e.pitch) / Vd;
      const Ey = qbar * t.S * t.b / this.Izz;
      const CnNeed = 2.2 * (rc - this.r) / Math.max(Ey, 0.3);
      const thrAsym = t.eng.y * (this.engines[0].thrust - this.engines[1].thrust) / (qbar * t.S * t.b);
      const CnNat = A.Cnr * this.r * bv + A.Cnp * this.p * bv + A.Cnda * this.da + thrAsym * 0.85;
      drCmd += (CnNeed - CnNat) / A.Cndr - this.ap_rollout(0);
      if (ap && ap.rudderCmd !== undefined) drCmd += ap.rudderCmd;
    } else if (ap && ap.rudderCmd !== undefined) drCmd += ap.rudderCmd;
    drCmd = U.clamp(drCmd, -rMax, rMax);
    this.dr = U.approach(this.dr, drCmd, 0.7, dt);
  };
  FDM.prototype.ap_rollout = function () { return 0; };

  // ---- ground contact: gear + structure ----
  FDM.prototype.contactPoints = function () {
    if (this._cp) return this._cp;
    const t = this.t, g = t.geom, L = g.len, R = g.dia / 2;
    const noseZ = -L * 0.47, tailZ = L * 0.53;
    const tipZ = g.wingX + Math.tan(g.sweep * U.DEG) * t.b / 2 + 1;
    this._cp = [
      { n: 'nose', p: [0, -R * 0.6, noseZ + 1.2] }, { n: 'belly', p: [0, -R, -2] },
      { n: 'tail', p: [0, t.gear.main[1] + (tailZ - 3 - t.gear.main[2]) * Math.tan(t.gear.tailAngle * U.DEG) - 0.3, tailZ - 3] },
      { n: 'tailcone', p: [0, Math.max(0, t.gear.main[1] + (tailZ - t.gear.main[2]) * Math.tan((t.gear.tailAngle + 1.5) * U.DEG)), tailZ] }, { n: 'lwing', p: [-t.b / 2, g.wingY + t.b / 2 * Math.tan(g.dihedral * U.DEG), tipZ] },
      { n: 'rwing', p: [t.b / 2, g.wingY + t.b / 2 * Math.tan(g.dihedral * U.DEG), tipZ] },
      { n: 'leng', p: [-t.eng.y, t.eng.yOff - g.engR * 0.95, g.engX] }, { n: 'reng', p: [t.eng.y, t.eng.yOff - g.engR * 0.95, g.engX] },
      { n: 'top', p: [0, R + g.finH, tailZ - 6] },
    ];
    return this._cp;
  };
  FDM.prototype.groundForces = function (dt, F) {
    const t = this.t, o = this.o, G = t.gear;
    const torque = new V3();
    let any = false;
    const up = new V3(0, 1, 0);
    const fwd = new V3(0, 0, -1).applyQuaternion(this.quat); fwd.y = 0; fwd.normalize();
    const right = new V3(-fwd.z, 0, fwd.x);
    const wWorld = new V3(this.q, -this.r, -this.p).applyQuaternion(this.quat);
    const gears = [{ p: G.nose, nose: true }, { p: [-G.main[0], G.main[1], G.main[2]] }, { p: [G.main[0], G.main[1], G.main[2]] }];
    const surface = this.surfaceAt(this.pos.x, this.pos.z);
    const wet = FS.Atmo.wx.precip === 'rain' || FS.Atmo.wx.precip === 'storm';
    const muB = surface === 'grass' ? 0.25 : (wet ? 0.32 : 0.55);
    const muLat = surface === 'grass' ? 0.4 : (wet ? 0.45 : 0.7);
    const roll = surface === 'grass' ? 0.06 : 0.012;
    const massShare = [0.1, 0.45, 0.45];
    let touched = false;
    // autobrake
    let ab = 0;
    if (this.autobrake && this.gsDeployed && o.gsKt > 5) {
      this.abActive = true;
      const dec = [0, 1.7, 3.0, 6.0][this.autobrake];
      const cur = -(this.vel.dot(fwd));
      this._abI = (this._abI || 0);
      const accNow = this._lastGs !== undefined ? (this._lastGs - o.gs) / dt : 0;
      this._abI = U.clamp(this._abI + (dec - accNow) * 0.15 * dt, 0, 1);
      ab = U.clamp(this._abI + (dec - accNow) * 0.08, 0, 1);
      if (this.in.brakeL > 0.6 || this.in.brakeR > 0.6) { this.autobrake = 0; this.abActive = false; }
    } else { this.abActive = false; this._abI = 0; }
    this._lastGs = o.gs;
    for (let i = 0; i < 3; i++) {
      o.wow[i] = false;
      if (this.gearPos < 0.98) continue;
      const g = gears[i];
      const rB = new V3(g.p[0], g.p[1], g.p[2]).applyQuaternion(this.quat);
      const P = rB.clone().add(this.pos);
      const hg = this.groundAt(P.x, P.z);
      const pen = hg - P.y;
      if (pen <= 0) continue;
      o.wow[i] = true; any = true;
      const vp = this.vel.clone().add(wWorld.clone().cross(rB));
      if (!this._wasOnGround && i > 0 && !touched) { touched = true; this.onTouchdown(vp.y); }
      const c = G.c * (i === 0 ? 0.5 : 1);
      let Fn = Math.max(0, G.k * (i === 0 ? 0.6 : 1) * Math.min(pen, 0.8) - c * vp.y);
      if (pen > 0.8) Fn += (pen - 0.8) * G.k * 20;
      // wheel frame
      let wf = fwd, wr = right;
      if (g.nose) {
        const steerMax = G.nwsMax * U.DEG;
        const pedalSteer = 6 * U.DEG;
        const kSpd = U.clamp((o.gsKt - 15) / 40, 0, 1);
        let st = this.in.tiller * steerMax + this.in.yaw * U.lerp(steerMax * 0.85, pedalSteer, kSpd);
        if (this.ap && this.ap.active && this.ap.nwsCmd !== undefined) st += this.ap.nwsCmd;
        st = U.clamp(st, -steerMax, steerMax);
        this.nwsAngle = st;
        const cs = Math.cos(st), sn = Math.sin(st);
        wf = new V3(fwd.x * cs + right.x * sn, 0, fwd.z * cs + right.z * sn);
        wr = new V3(-wf.z, 0, wf.x);
      }
      const vl = vp.dot(wf), vt = vp.dot(wr);
      let brake = 0;
      if (!g.nose) {
        brake = Math.max(i === 1 ? this.in.brakeL : this.in.brakeR, this.parkBrake ? 1 : 0, ab);
      }
      const mu = roll + muB * brake;
      const Fl = -mu * Fn * U.clamp(vl / 0.35, -1, 1);
      const Ft = -muLat * Fn * U.clamp(vt / 0.25, -1, 1);
      const Fg = new V3().addScaledVector(up, Fn).addScaledVector(wf, Fl).addScaledVector(wr, Ft);
      F.add(Fg);
      torque.add(rB.clone().cross(Fg));
    }
    this._wasOnGround = o.wow[1] || o.wow[2] || o.wow[0];
    o.onGround = this._wasOnGround;
    // structural contacts
    const cps = this.contactPoints();
    for (const c of cps) {
      const rB = new V3(c.p[0], c.p[1], c.p[2]).applyQuaternion(this.quat);
      const P = rB.clone().add(this.pos);
      let hg = this.groundAt(P.x, P.z);
      const water = hg < 0;
      if (water) hg = 0;
      const pen = hg - P.y;
      if (pen <= 0) continue;
      const vp = this.vel.clone().add(wWorld.clone().cross(rB));
      if (this.crashEnabled && !this.crash) {
        const spd = vp.length();
        if (water && this.vel.length() > 15) this.crash = 'Ditched in the water';
        else if (c.n === 'belly' || c.n === 'nose') { if (this.gearPos < 0.98 || vp.y < -3 || spd > 8) this.crash = c.n === 'belly' ? 'Belly landing / fuselage hit the ground' : 'Nose struck the ground'; }
        else if (c.n === 'tail') { if (!this.tailStrike && FS.Events) FS.Events.emit('message', { text: 'TAIL STRIKE', level: 'warn' }); this.tailStrike = true; if (vp.y < -4) this.crash = 'Severe tail strike'; }
        else if (spd > 5) this.crash = 'Collision: ' + ({ lwing: 'left wing', rwing: 'right wing', leng: 'left engine', reng: 'right engine', top: 'fin', tailcone: 'tail cone' }[c.n] || c.n) + ' hit the ground';
      }
      const Fn = Math.max(0, 3e5 * (this.mass / 60000) * Math.min(pen, 1.5) - 8e4 * (this.mass / 60000) * vp.y);
      const Fg = new V3(0, Fn, 0);
      const vh = vp.clone(); vh.y = 0; if (vh.length() > 0.1) Fg.addScaledVector(vh.normalize(), -0.6 * Fn);
      F.add(Fg); torque.add(rB.clone().cross(Fg)); any = true;
      o.onGround = true;
    }
    return any ? torque : null;
  };
  FDM.prototype.onTouchdown = function (vy) {
    const fpm = vy / U.FPM;
    this.o.tdVs = fpm;
    this.o.lastTouch = { fpm, time: this.time, x: this.pos.x, z: this.pos.z, g: this.o.gload, ias: this.o.ias, pitch: this.o.pitch, bank: this.o.bank, beta: this.o.beta };
    if (fpm < -600) this.hardLanding = Math.max(this.hardLanding, -fpm);
    if (this.crashEnabled && fpm < -1500 && !this.crash) this.crash = 'Landing gear collapsed — touchdown at ' + Math.round(-fpm) + ' ft/min';
    if (FS.Events) FS.Events.emit('touchdown', this.o.lastTouch);
  };
  // place on ground at x,z with heading
  FDM.prototype.placeOnGround = function (x, z, hdg) {
    const h = this.groundAt(x, z);
    const G = this.t.gear;
    const avgY = (G.main[1] * 2 + G.nose[1]) / 3;
    const nosePitch = Math.atan2(G.main[1] - G.nose[1], G.main[2] - G.nose[2]);
    const compress = 0.25;
    this.pos.set(x, h - G.main[1] - compress, z);
    this.setAttitude(hdg, -nosePitch * 0.5, 0);
    this.vel.set(0, 0, 0); this.p = this.q = this.r = 0;
    this.mode = 'ground'; this.flightBlend = 0; this.gearPos = 1; this.gearLever = true;
    this.o.onGround = true; this._wasOnGround = true; this.o.wow = [true, true, true]; this.groundTimer = 5;
    this.crash = null; this.tailStrike = false; this.hardLanding = 0;
  };
  FDM.prototype.placeInAir = function (x, y, z, hdg, iasKt, gammaDeg) {
    this.pos.set(x, y, z);
    const atm = FS.Atmo.state(y);
    // TAS from IAS (approx)
    const tas = iasKt * U.KT / Math.sqrt(atm.sigma) * (1 + 0.2 * Math.pow(iasKt / 661, 2));
    const d = U.dirOf(hdg); const g = (gammaDeg || 0) * U.DEG;
    this.vel.set(d.x * tas * Math.cos(g), tas * Math.sin(g), d.z * tas * Math.cos(g));
    // trim alpha estimate
    const qb = 0.5 * atm.rho * tas * tas; const cd = this.confData(this.confFromLever());
    const CLreq = this.mass * U.G / (qb * this.t.S);
    const a = (CLreq - cd[0]) / this.t.aero.CLa;
    this.setAttitude(hdg, a + g, 0);
    this.p = this.q = this.r = 0;
    this.mode = 'flight'; this.flightBlend = 1; this.airTimer = 10; this.groundTimer = 0; this.gRef = g; this.phiHold = 0;
    this.o.onGround = false; this._wasOnGround = false; this.o.wow = [false, false, false];
    this.crash = null; this.flapPos = this.confFromLever();
    if (this.flapLever < 3 || y - this.groundAt(x, z) > 900) { this.gearLever = false; this.gearPos = 0; } else { this.gearLever = true; this.gearPos = 1; }
    // set trim
    const CmS = cd[3] + this.t.aero.CmA * a;
    this.ths = U.clamp(-CmS / this.t.aero.Cmths, -0.07, 0.235); this.de = 0; this.qI = 0;
    this._prevIas = iasKt;
    this.o.ias = iasKt;
  };
  FDM.prototype.serialize = function () {
    return { t: this.t.id, pos: this.pos.toArray(), vel: this.vel.toArray(), quat: this.quat.toArray(), p: this.p, q: this.q, r: this.r,
      fuel: this.fuel, payload: this.payload, lever: this.lever.slice(), flapLever: this.flapLever, flapPos: this.flapPos, gearLever: this.gearLever, gearPos: this.gearPos,
      sbLever: this.sbLever, spoilersArmed: this.spoilersArmed, ths: this.ths, mode: this.mode, flightBlend: this.flightBlend, gRef: this.gRef, phiHold: this.phiHold,
      parkBrake: this.parkBrake, autobrake: this.autobrake, engines: this.engines.map(e => e.serialize()), law: this.law, time: this.time };
  };
  FDM.prototype.load = function (s) {
    this.pos.fromArray(s.pos); this.vel.fromArray(s.vel); this.quat.fromArray(s.quat);
    for (const k of ['p', 'q', 'r', 'fuel', 'payload', 'flapLever', 'flapPos', 'gearLever', 'gearPos', 'sbLever', 'spoilersArmed', 'ths', 'mode', 'flightBlend', 'gRef', 'phiHold', 'parkBrake', 'autobrake', 'law', 'time']) if (s[k] !== undefined) this[k] = s[k];
    this.lever = s.lever.slice(); s.engines.forEach((e, i) => this.engines[i].load(e));
    this.mass = this.t.oew + this.payload + this.fuel; this.computeInertia(); this.crash = null;
    this._wasOnGround = this.mode === 'ground';
  };
  return FDM;
})();

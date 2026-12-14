// ===== Turbofan engine model =====
FS.Engine = (function () {
  const U = FS.U;
  function Engine(def, idx) {
    this.def = def; this.idx = idx;
    this.n1 = 0; this.n2 = 0; this.egt = 0; this.ff = 0; this.oilP = 0; this.thrust = 0;
    this.state = 'off'; // off | starting | running | shutdown
    this.master = false; this.ignition = false; this.starterValve = false;
    this.fire = false; this.failed = false; this.agentUsed = false; this.firePB = false;
    this.startTimer = 0; this.startFault = ''; this.revFrac = 0; // reverser deploy 0..1
    this.n1Target = 0;
  }
  Engine.prototype.ratingN1 = function (rating, atm) {
    // simplified thrust rating N1 by rating name; slight altitude dependence
    switch (rating) { case 'TOGA': return 100; case 'FLX': return 94; case 'MCT': return 95.5; case 'CLB': return 89.5; default: return this.def.idleN1; }
  };
  Engine.prototype.thrustFrac = function (n1) {
    const idle = this.def.idleN1;
    if (n1 <= idle) return Math.max(0, 0.045 * n1 / idle);
    const x = (n1 - idle) / (100 - idle);
    return 0.045 + 0.955 * Math.pow(x, 1.75);
  };
  // n1Cmd: commanded N1 (%) ; rev: commanded reverse 0..1 ; ctx: {atm, mach, bleed (psi), fuelAvail, dt}
  Engine.prototype.update = function (dt, n1Cmd, revCmd, ctx) {
    const d = this.def;
    const idleN2 = 59.5;
    const running = this.state === 'running';
    // ---- fire / failure ----
    if (this.fire && this.firePB && this.agentUsed) { this.fire = false; }
    if ((this.failed || this.firePB || !ctx.fuelAvail) && (running || this.state === 'starting')) { this.state = 'shutdown'; }
    if (!this.master && (running || this.state === 'starting')) this.state = 'shutdown';
    // ---- start sequence ----
    if (this.state === 'off' || this.state === 'shutdown') {
      if (this.master && this.ignition && !this.failed && !this.firePB) {
        if (ctx.bleed > 20) { this.state = 'starting'; this.startTimer = 0; this.startFault = ''; }
        else { this.startTimer += dt; if (this.startTimer > 15) this.startFault = 'START FAULT'; }
      }
    }
    let n2Target = 0, n2Rate = 2.5;
    if (this.state === 'starting') {
      this.startTimer += dt;
      this.starterValve = this.n2 < 50;
      if (ctx.bleed < 15 && this.n2 < 50) { n2Target = this.n2 * 0.98; this.startFault = 'START VALVE'; }
      else if (this.n2 < 22) { n2Target = 26; n2Rate = 1.6; }                  // dry crank
      else { n2Target = idleN2 + 1; n2Rate = 1.35 * (ctx.speedup || 1); }      // light-off & accelerate
      this.n2 = U.approach(this.n2, n2Target, n2Rate * (ctx.speedup || 1), dt);
      // fuel flow and EGT during start
      this.ff = this.n2 >= 16 && ctx.fuelAvail ? U.lerp(120, d.ffIdle, U.clamp((this.n2 - 16) / 40, 0, 1)) : 0;
      if (this.n2 >= 20) this.egt = U.expApproach(this.egt, 380 + (this.n2 < 45 ? 280 : 120) * U.clamp((this.n2 - 20) / 25, 0, 1), 0.6, dt);
      if (this.n2 >= idleN2 - 0.5) { this.state = 'running'; this.starterValve = false; }
      this.n1 = this.n2 > 20 ? U.expApproach(this.n1, (this.n2 - 20) / (idleN2 - 20) * d.idleN1, 1.2, dt) : U.expApproach(this.n1, this.n2 * 0.18, 1.0, dt);
      this.thrust = this.thrustFrac(this.n1) * d.tmax * Math.pow(ctx.atm.sigma, 0.75) * 0.6;
      this.oilP = U.clamp(this.n2 * 0.8, 0, 50);
      return this.thrust;
    }
    if (this.state === 'shutdown' || this.state === 'off') {
      this.starterValve = false;
      // windmilling in flight
      const wind = U.clamp(ctx.mach * 30, 0, 18);
      this.n1 = U.expApproach(this.n1, wind * 0.9, 0.35, dt);
      this.n2 = U.expApproach(this.n2, wind * 0.7, 0.3, dt);
      this.egt = U.expApproach(this.egt, ctx.atm.T - 273.15 + (this.fire ? 900 : 0), 0.08, dt);
      this.ff = 0; this.oilP = U.expApproach(this.oilP, 0, 0.5, dt);
      if (this.state === 'shutdown' && this.n2 < 1) this.state = 'off';
      this.thrust = -this.n1 * 25 * ctx.atm.sigma * (d.tmax / 120000) * (ctx.mach > 0.1 ? 1 : 0); // windmill drag
      this.revFrac = U.approach(this.revFrac, 0, 0.5, dt);
      return this.thrust;
    }
    // ---- running ----
    this.revFrac = U.approach(this.revFrac, revCmd > 0.02 ? 1 : 0, 0.6, dt);
    let tgt = U.clamp(n1Cmd, d.idleN1, 101);
    if (this.revFrac > 0.05) tgt = d.idleN1 + revCmd * (72 - d.idleN1) * (this.revFrac > 0.95 ? 1 : 0);
    // spool: slower from idle
    const k = (0.22 + 0.55 * U.clamp((this.n1 - 15) / 70, 0, 1)) * d.spool * (tgt > this.n1 ? 1 : 1.3);
    this.n1 = U.expApproach(this.n1, tgt, k, dt);
    this.n2 = 50 + 0.49 * this.n1 + (this.n1 < d.idleN1 + 1 ? (59.5 - (50 + 0.49 * d.idleN1)) : 0);
    const amb = ctx.atm.T - 273.15;
    this.egt = U.expApproach(this.egt, 330 + amb * 0.6 + 5.6 * this.n1 + (this.fire ? 400 : 0), 0.5, dt);
    const f = this.thrustFrac(this.n1);
    const lapse = Math.pow(ctx.atm.sigma, 0.75) * (1 - 0.85 * ctx.mach + 0.55 * ctx.mach * ctx.mach);
    let T = f * d.tmax * lapse;
    if (this.revFrac > 0.05) T = -T * 0.42 * this.revFrac + T * (1 - this.revFrac) * 0.1;
    this.thrust = T;
    this.ff = (d.ffIdle + (d.ffMax - d.ffIdle) * (f - 0.045)) * (0.4 + 0.6 * ctx.atm.sigma) * (1 + 0.15 * ctx.mach);
    this.oilP = 40 + this.n2 * 0.3;
    return T;
  };
  Engine.prototype.serialize = function () { const o = {}; for (const k of ['n1', 'n2', 'egt', 'ff', 'oilP', 'state', 'master', 'ignition', 'fire', 'failed', 'agentUsed', 'firePB', 'revFrac']) o[k] = this[k]; return o; };
  Engine.prototype.load = function (o) { Object.assign(this, o); };
  return Engine;
})();

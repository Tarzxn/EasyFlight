// ===== Synthesised audio (WebAudio) =====
FS.Audio = (function () {
  const U = FS.U;
  const A = { enabled: true, volume: 0.7, voice: true, atcVoice: true, ctx: null };
  let ctx, master, inside, outside, engs = [], wind, rumble, apu, rain, crcNode = null, noiseBuf;
  function noise(sec) {
    if (noiseBuf && sec <= 2) return noiseBuf;
    const b = ctx.createBuffer(1, ctx.sampleRate * (sec || 2), ctx.sampleRate); const d = b.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    if (!noiseBuf) noiseBuf = b; return b;
  }
  function loopNoise() { const s = ctx.createBufferSource(); s.buffer = noise(2); s.loop = true; s.start(); return s; }
  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { A.enabled = false; return; }
    A.ctx = ctx;
    master = ctx.createGain(); master.gain.value = A.volume; master.connect(ctx.destination);
    // cockpit filter (muffles engines inside)
    inside = ctx.createBiquadFilter(); inside.type = 'lowpass'; inside.frequency.value = 900; inside.connect(master);
    outside = ctx.createGain(); outside.gain.value = 1; outside.connect(master);
    const bus = ctx.createGain(); A.bus = bus; bus.connect(outside);
    for (let i = 0; i < 2; i++) {
      const n = loopNoise();
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      const gRoar = ctx.createGain(); gRoar.gain.value = 0; const gRum = ctx.createGain(); gRum.gain.value = 0;
      n.connect(bp); bp.connect(gRoar); n.connect(lp); lp.connect(gRum);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; const og = ctx.createGain(); og.gain.value = 0; const of = ctx.createBiquadFilter(); of.type = 'bandpass'; of.Q.value = 6; osc.connect(of); of.connect(og); osc.start();
      const osc2 = ctx.createOscillator(); osc2.type = 'sine'; const og2 = ctx.createGain(); og2.gain.value = 0; osc2.connect(og2); osc2.start();
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (pan.pan) pan.pan.value = i ? 0.35 : -0.35;
      [gRoar, gRum, og, og2].forEach(g => g.connect(pan)); pan.connect(bus);
      engs.push({ bp, gRoar, gRum, osc, og, of, osc2, og2 });
    }
    { const n = loopNoise(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.5; const g = ctx.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(master); wind = { f, g }; }
    { const n = loopNoise(); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120; const g = ctx.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(master); rumble = { f, g }; }
    { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 0; const g = ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(bus); o.start(); const n = loopNoise(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 1; const g2 = ctx.createGain(); g2.gain.value = 0; n.connect(f); f.connect(g2); g2.connect(bus); apu = { o, g, g2 }; }
    { const n = loopNoise(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500; const g = ctx.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(master); rain = { g }; }
  };
  A.setVolume = function (v) { A.volume = v; if (master) master.gain.value = v; };
  A.update = function (dt, st) {
    if (!ctx || !A.enabled) return;
    if (!isFinite(st.ias) || !isFinite(st.gs)) return;
    const t = ctx.currentTime, k = 0.08;
    const isIn = st.cockpit;
    // route bus via inside filter when in cockpit
    if (A._wasIn !== isIn) { try { A.bus.disconnect(); } catch (e) { } A.bus.connect(isIn ? inside : outside); A._wasIn = isIn; }
    const ext = isIn ? 0.55 : 1.0 * st.extAtten;
    st.engines.forEach((e, i) => {
      const E = engs[i]; const n1 = e.n1, n2 = e.n2;
      const a = U.clamp(n2 / 60, 0, 1);
      E.bp.frequency.setTargetAtTime(200 + n1 * 22, t, k);
      E.gRoar.gain.setTargetAtTime((0.02 + Math.pow(n1 / 100, 2) * 0.35) * a * ext, t, k);
      E.gRum.gain.setTargetAtTime((0.05 + Math.pow(n1 / 100, 2.5) * 0.6) * a * ext * (st.behind ? 1.6 : 1), t, k);
      const fanF = 40 + n1 * (st.heavy ? 22 : 28);
      E.osc.frequency.setTargetAtTime(fanF, t, k); E.of.frequency.setTargetAtTime(fanF * 2, t, k);
      E.og.gain.setTargetAtTime(0.02 * U.clamp(n2 / 20, 0, 1) * ext * (st.front ? 1.8 : 1) * (isIn ? 0.4 : 1), t, k);
      E.osc2.frequency.setTargetAtTime(30 + n2 * 9, t, k); E.og2.gain.setTargetAtTime(0.012 * U.clamp(n2 / 15, 0, 1) * ext, t, k);
    });
    const spd = st.ias;
    wind.f.frequency.setTargetAtTime(300 + spd * 4, t, k); wind.g.gain.setTargetAtTime(U.clamp(spd / 350, 0, 1) * (isIn ? 0.22 : 0.12) + (st.gearDown && spd > 120 ? 0.04 : 0) + st.spoilers * 0.05, t, k);
    rumble.g.gain.setTargetAtTime(st.onGround ? U.clamp(st.gs / 60, 0, 1) * 0.5 : 0, t, k); rumble.f.frequency.setTargetAtTime(60 + st.gs * 2, t, k);
    apu.o.frequency.setTargetAtTime(st.apuN * 5, t, 0.3); apu.g.gain.setTargetAtTime(st.apuN > 5 ? 0.02 * (isIn ? 0.3 : 1) : 0, t, 0.3); apu.g2.gain.setTargetAtTime(st.apuN / 100 * 0.04 * (isIn ? 0.2 : 1), t, 0.3);
    rain.g.gain.setTargetAtTime(st.rain ? (isIn ? 0.12 : 0.06) * (st.rain === 'storm' ? 1.6 : 1) : 0, t, 0.5);
  };
  function tone(freq, dur, type, vol, when, dest) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = freq;
    const t0 = ctx.currentTime + (when || 0); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.01); g.gain.setValueAtTime(vol || 0.2, t0 + dur - 0.03); g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  A.click = () => tone(1800, 0.03, 'square', 0.05);
  A.chime = () => { tone(1320, 0.5, 'sine', 0.18); tone(660, 0.5, 'sine', 0.08); };
  A.crc = function (on) {
    if (!ctx) return;
    if (on && !crcNode) { crcNode = setInterval(() => { tone(1500, 0.18, 'triangle', 0.14); tone(1500, 0.18, 'triangle', 0.14, 0.24); }, 520); }
    if (!on && crcNode) { clearInterval(crcNode); crcNode = null; }
  };
  A.cavalry = () => { [0, 0.16, 0.32, 0.48, 0.64, 0.8].forEach((w, i) => tone([784, 988, 1175, 988, 1175, 1568][i], 0.15, 'square', 0.06, w)); };
  A.athrOff = () => { tone(1000, 0.12, 'sine', 0.12); tone(1250, 0.12, 'sine', 0.12, 0.15); };
  A.cricket = () => { if (!ctx || A._cr && ctx.currentTime - A._cr < 0.6) return; A._cr = ctx.currentTime; for (let i = 0; i < 6; i++) tone(4000, 0.03, 'square', 0.05, i * 0.05); };
  A.overspeed = () => { if (!ctx || A._os && ctx.currentTime - A._os < 0.5) return; A._os = ctx.currentTime; tone(1500, 0.18, 'triangle', 0.12); tone(1500, 0.18, 'triangle', 0.12, 0.24); };
  A.touchdown = function (strength) {
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noise(2); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; const g = ctx.createGain(); const t0 = ctx.currentTime;
    g.gain.setValueAtTime(U.clamp(strength, 0.1, 1) * 0.9, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6); s.connect(f); f.connect(g); g.connect(master); s.start(t0); s.stop(t0 + 0.7);
    tone(900, 0.08, 'sawtooth', 0.05 * strength);
  };
  A.thunder = function (gain) {
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noise(2); s.playbackRate.value = 0.4; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180; const g = ctx.createGain(); const t0 = ctx.currentTime;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t0 + 4); s.connect(f); f.connect(g); g.connect(master); s.start(t0); s.stop(t0 + 4.5);
  };
  A.motor = function (dur, f0) { if (!ctx) return; const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f0 || 90; const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 400; const g = ctx.createGain(); const t0 = ctx.currentTime; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.03, t0 + 0.3); g.gain.setValueAtTime(0.03, t0 + dur - 0.5); g.gain.linearRampToValueAtTime(0, t0 + dur); o.connect(flt); flt.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.1); };
  A.clunk = function () { if (!ctx) return; tone(70, 0.25, 'sine', 0.3); };
  A.radioBeep = function () { tone(1000, 0.06, 'sine', 0.06); };
  A.static = function (dur) { if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noise(2); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; const g = ctx.createGain(); g.gain.value = 0.03; s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ctx.currentTime + (dur || 0.25)); };
  // speech
  let voices = [];
  function pickVoice(kind) {
    if (!window.speechSynthesis) return null; if (!voices.length) voices = speechSynthesis.getVoices();
    const en = voices.filter(v => /en[-_]/i.test(v.lang));
    if (kind === 'gpws') return en.find(v => /male|daniel|david|george|alex/i.test(v.name)) || en[0];
    return en.find(v => /GB|UK/i.test(v.lang)) || en[0];
  }
  A.say = function (text, kind) {
    if (!A.enabled || !window.speechSynthesis) return;
    if (kind === 'atc' && !A.atcVoice) return; if (kind !== 'atc' && !A.voice) return;
    try {
      const u = new SpeechSynthesisUtterance(text); u.volume = Math.min(1, A.volume * 1.2);
      if (kind === 'atc') { u.rate = 1.15; u.pitch = 0.95 + Math.random() * 0.2; } else { u.rate = 1.05; u.pitch = 0.7; if (speechSynthesis.speaking && !kind) speechSynthesis.cancel(); }
      const v = pickVoice(kind === 'atc' ? 'atc' : 'gpws'); if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { }
  };
  return A;
})();

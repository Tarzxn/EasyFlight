// ===== Text ATC with optional synthesised voice =====
FS.ATC = (function () {
  const U = FS.U;
  const A = { phase: 'parked', log: [], options: [], callsign: 'Harrowline 123', squawk: '4721', autoTune: true, pending: null };
  const NATO = { A: 'alpha', B: 'bravo', C: 'charlie', D: 'delta', E: 'echo', F: 'foxtrot', G: 'golf', H: 'hotel', I: 'india', J: 'juliet', K: 'kilo', L: 'lima', M: 'mike', N: 'november', O: 'oscar', P: 'papa', Q: 'quebec', R: 'romeo', S: 'sierra', T: 'tango', U: 'uniform', V: 'victor', W: 'whiskey', X: 'x-ray', Y: 'yankee', Z: 'zulu' };
  const spellRwy = (id) => id.split('').map(c => c === 'L' ? ' left' : c === 'R' ? ' right' : c === 'C' ? ' centre' : ' ' + c).join('').trim();
  const S = () => FS.S, F = () => FS.S.fdm, fp = () => FS.Nav.fp;
  function freqFor(ap, unit) { return ap ? (ap.freqs[unit] || ap.freqs.twr) : 118.5; }
  function station(ap, unit) { return (ap ? ap.city : 'London') + ' ' + ({ del: 'Delivery', gnd: 'Ground', twr: 'Tower', app: 'Approach', dep: 'Departure', ctr: 'Control' })[unit]; }
  function tune(f) { if (A.autoTune && FS.Panels) { FS.Panels.rmp.active = f; } }
  function say(from, text, voice) {
    A.log.push({ from, text, t: Date.now() }); if (A.log.length > 60) A.log.shift();
    if (from !== 'You') { FS.Audio.static(0.15); setTimeout(() => FS.Audio.say(voice || text, 'atc'), 180); }
    if (FS.UI) FS.UI.atcUpdated();
  }
  A.metar = function (ap) {
    const wx = FS.Atmo.wx; const t = S().utc; const hh = U.pad(Math.floor(t / 3600) % 24, 2), mm = U.pad(Math.floor(t / 60) % 60, 2);
    const vis = wx.visKm >= 10 ? '9999' : U.pad(Math.round(wx.visKm * 1000), 4);
    const cl = wx.cloudCover < 0.05 ? 'SKC' : (wx.cloudCover < 0.3 ? 'FEW' : wx.cloudCover < 0.55 ? 'SCT' : wx.cloudCover < 0.85 ? 'BKN' : 'OVC') + U.pad(Math.round(wx.cloudBase / U.FT / 100), 3) + (wx.cloudType === 'cb' ? 'CB' : '');
    const pr = wx.precip === 'rain' ? ' RA' : wx.precip === 'storm' ? ' +TSRA' : wx.precip === 'snow' ? ' SN' : (wx.visKm < 1 ? ' FG' : '');
    return `${ap.icao} 14${hh}${mm}Z ${U.pad(Math.round(wx.windDir / 10) * 10 % 360, 3)}${U.pad(Math.round(wx.windKt), 2)}${wx.gustKt ? 'G' + Math.round(wx.windKt + wx.gustKt) : ''}KT ${vis}${pr} ${cl} ${U.pad(Math.round(wx.tempC), 2)}/${U.pad(Math.round(wx.tempC - 5), 2)} Q${Math.round(wx.qnh)}`;
  };
  A.reset = function (phase) { A.phase = phase || 'parked'; A.log = []; A.squawk = String(1000 + Math.floor(Math.random() * 6777)).replace(/[89]/g, '7'); A.callsign = (fp().flightNo || 'HRL123').replace(/^HRL/, 'Harrowline '); };
  A.buildOptions = function () {
    const f = F(), P = fp(), o = f.o; const opts = [];
    const dep = P.origin, arr = P.dest, de = P.depEnd, ae = P.arrEnd;
    const add = (label, fn) => opts.push({ label, fn });
    const ph = A.phase;
    if (ph === 'parked' && dep) add(`Request IFR clearance to ${arr ? arr.name : 'destination'}`, () => {
      say('You', `${dep.city} Delivery, ${A.callsign}, stand, request IFR clearance to ${arr ? arr.icao : ''}.`);
      const first = P.legs[2] || P.legs[1];
      setTimeout(() => { say(station(dep, 'del'), `${A.callsign}, cleared to ${arr ? arr.icao : 'destination'} via ${first ? first.id : 'flight plan route'}, departure runway ${de.id}, climb initially 5000 feet, squawk ${A.squawk}.`); A.phase = 'clearance'; FS.Panels.rmp.squawk = A.squawk; FS.AP.fcu.alt = Math.max(FS.AP.fcu.alt, 5000); }, 1500);
    });
    if (ph === 'clearance') add('Read back clearance', () => { say('You', `Cleared to ${arr ? arr.icao : ''}, runway ${de.id}, climb 5000 feet, squawk ${A.squawk}, ${A.callsign}.`); setTimeout(() => { say(station(dep, 'del'), `${A.callsign}, readback correct, contact Ground ${freqFor(dep, 'gnd').toFixed(3)}.`); tune(freqFor(dep, 'gnd')); A.phase = 'cleared'; }, 1200); });
    if (ph === 'cleared' || (ph === 'parked' && !dep)) add('Request pushback and taxi', () => { const ap = dep || FS.Airports.nearest(f.pos.x, f.pos.z); const end = de || FS.Airports.bestEnd(ap); say('You', `${ap.city} Ground, ${A.callsign}, request pushback and taxi.`); setTimeout(() => { say(station(ap, 'gnd'), `${A.callsign}, pushback and start approved, taxi to holding point runway ${end.id} via taxiway alpha, QNH ${Math.round(FS.Atmo.wx.qnh)}.`, `${A.callsign}, pushback and start approved, taxi to holding point runway ${spellRwy(end.id)} via alpha, Q N H ${Math.round(FS.Atmo.wx.qnh)}.`); A.phase = 'taxi'; }, 1400); });
    if (ph === 'taxi') add('Ready for departure', () => { const ap = dep || FS.Airports.nearest(f.pos.x, f.pos.z); const end = de || FS.Airports.bestEnd(ap); tune(freqFor(ap, 'twr')); say('You', `${ap.city} Tower, ${A.callsign}, holding point runway ${end.id}, ready for departure.`); const wx = FS.Atmo.wx; setTimeout(() => { say(station(ap, 'twr'), `${A.callsign}, wind ${U.pad(Math.round(wx.windDir / 10) * 10, 3)} degrees ${Math.round(wx.windKt)} knots, runway ${end.id} cleared for take-off.`, `${A.callsign}, wind ${U.pad(Math.round(wx.windDir / 10) * 10, 3)} degrees, ${Math.round(wx.windKt)} knots, runway ${spellRwy(end.id)}, cleared for take off.`); A.phase = 'takeoff'; }, 1500); });
    if (ph === 'handoff_dep') add('Contact Departure', () => { const ap = dep || FS.Airports.nearest(f.pos.x, f.pos.z); tune(freqFor(ap, 'dep') || freqFor(ap, 'app')); say('You', `${station(ap, 'dep')}, ${A.callsign}, passing ${Math.round(f.pos.y / U.FT / 100) * 100} feet.`); setTimeout(() => { say(station(ap, 'dep'), `${A.callsign}, radar contact, climb flight level ${P.crzFL}, resume own navigation.`); A.phase = 'enroute'; }, 1400); });
    if (ph === 'enroute' || ph === 'cruise') {
      add('Request higher (+20 FL)', () => { say('You', `${A.callsign}, request flight level ${P.crzFL + 20}.`); setTimeout(() => { P.crzFL += 20; say('London Control', `${A.callsign}, climb flight level ${P.crzFL}.`); }, 1300); });
      add('Request lower (−20 FL)', () => { say('You', `${A.callsign}, request flight level ${P.crzFL - 20}.`); setTimeout(() => { P.crzFL -= 20; say('London Control', `${A.callsign}, descend flight level ${P.crzFL}.`); }, 1300); });
      add('Request descent', () => { say('You', `London Control, ${A.callsign}, ready for descent.`); setTimeout(() => { say('London Control', `${A.callsign}, descend flight level 100, expect ILS approach runway ${ae ? ae.id : ''} at ${arr ? arr.icao : ''}.`); A.phase = 'descent'; }, 1400); });
    }
    if (ph === 'handoff_app') add('Contact Approach', () => { tune(freqFor(arr, 'app')); say('You', `${station(arr, 'app')}, ${A.callsign}, descending, information alpha.`); setTimeout(() => { const alt = Math.round((ae.elev / U.FT + 3000) / 100) * 100; say(station(arr, 'app'), `${A.callsign}, descend altitude ${alt} feet, QNH ${Math.round(FS.Atmo.wx.qnh)}, cleared ILS approach runway ${ae.id}, maintain 180 knots until 5 miles.`); A.phase = 'approach'; }, 1500); });
    if (ph === 'handoff_twr') add('Contact Tower', () => { tune(freqFor(arr, 'twr')); say('You', `${station(arr, 'twr')}, ${A.callsign}, established ILS runway ${ae.id}.`); const wx = FS.Atmo.wx; setTimeout(() => { say(station(arr, 'twr'), `${A.callsign}, wind ${U.pad(Math.round(wx.windDir / 10) * 10, 3)} degrees ${Math.round(wx.windKt)} knots, runway ${ae.id} cleared to land.`, `${A.callsign}, wind ${U.pad(Math.round(wx.windDir / 10) * 10, 3)} degrees ${Math.round(wx.windKt)} knots, runway ${spellRwy(ae.id)}, cleared to land.`); A.phase = 'landing'; }, 1400); });
    if (ph === 'vacated') add('Request taxi to stand', () => { const ap = arr || FS.Airports.nearest(f.pos.x, f.pos.z); const st = ap.stands[Math.floor(Math.random() * ap.stands.length)]; tune(freqFor(ap, 'gnd')); say('You', `${ap.city} Ground, ${A.callsign}, runway vacated.`); setTimeout(() => { say(station(ap, 'gnd'), `${A.callsign}, welcome to ${ap.city}, taxi to stand ${st.id} via alpha.`); A.phase = 'arrived'; FS.S.assignedStand = st; }, 1300); });
    if (!o.onGround && ph !== 'emergency') add('Declare emergency (MAYDAY)', () => { say('You', `Mayday, mayday, mayday, ${A.callsign}, request immediate return.`); setTimeout(() => { const ap = FS.Airports.nearest(f.pos.x, f.pos.z); const e = FS.Airports.bestEnd(ap, true); say('London Control', `${A.callsign}, roger mayday, turn direct ${ap.icao}, descend at your discretion, runway ${e.id} is yours, emergency services standing by.`); A.phase = 'emergency'; }, 1400); });
    add('Request weather (ATIS)', () => { const ap = (o.onGround ? FS.Airports.nearest(f.pos.x, f.pos.z) : arr) || FS.Airports.nearest(f.pos.x, f.pos.z); say(ap.city + ' ATIS', A.metar(ap), `${ap.city} information. Wind ${Math.round(FS.Atmo.wx.windDir)} degrees ${Math.round(FS.Atmo.wx.windKt)} knots. Q N H ${Math.round(FS.Atmo.wx.qnh)}.`); });
    A.options = opts; return opts;
  };
  A.choose = function (i) { const o = A.options[i]; if (o) o.fn(); A.buildOptions(); if (FS.UI) FS.UI.atcUpdated(); };
  // automatic events
  A.update = function (dt) {
    const f = F(), o = f.o, P = fp(); const altFt = f.pos.y / U.FT; const elev = (f.pos.y - o.agl) / U.FT;
    if (A.phase === 'takeoff' && !o.onGround && o.agl / U.FT > 1500) { const ap = P.origin || FS.Airports.nearest(f.pos.x, f.pos.z); say(station(ap, 'twr'), `${A.callsign}, contact Departure ${freqFor(ap, 'dep').toFixed(3)}, good day.`); A.phase = 'handoff_dep'; }
    if ((A.phase === 'descent' || A.phase === 'enroute') && P.arrEnd) { const d = Math.hypot(f.pos.x - P.arrEnd.thrX, f.pos.z - P.arrEnd.thrZ) / U.NM; if (d < 30 && altFt < 15000) { say('London Control', `${A.callsign}, contact ${P.dest.city} Approach ${freqFor(P.dest, 'app').toFixed(3)}.`); A.phase = 'handoff_app'; } }
    if (A.phase === 'approach' && P.arrEnd) { const d = Math.hypot(f.pos.x - P.arrEnd.thrX, f.pos.z - P.arrEnd.thrZ) / U.NM; if (d < 9) { say(station(P.dest, 'app'), `${A.callsign}, contact Tower ${freqFor(P.dest, 'twr').toFixed(3)}.`); A.phase = 'handoff_twr'; } }
    if ((A.phase === 'landing' || A.phase === 'approach' || A.phase === 'handoff_twr') && o.onGround && o.gsKt < 30) { const ap = P.dest || FS.Airports.nearest(f.pos.x, f.pos.z); say(station(ap, 'twr'), `${A.callsign}, vacate when able, contact Ground ${freqFor(ap, 'gnd').toFixed(3)}.`); A.phase = 'vacated'; }
    if (FS.AP.phase === 'goaround' && !A._ga && (A.phase === 'landing' || A.phase === 'handoff_twr' || A.phase === 'approach')) { A._ga = true; const ap = P.dest || FS.Airports.nearest(f.pos.x, f.pos.z); say(station(ap, 'twr'), `${A.callsign}, roger go-around, climb 3000 feet, fly runway heading, contact Approach ${freqFor(ap, 'app').toFixed(3)}.`); A.phase = 'handoff_app'; FS.AP.fcu.alt = Math.max(3000, Math.round((elev + 3000) / 100) * 100); }
    if (FS.AP.phase !== 'goaround') A._ga = false;
    A._ot = (A._ot || 0) - dt; if (A._ot <= 0) { A._ot = 1; A.buildOptions(); }
  };
  return A;
})();

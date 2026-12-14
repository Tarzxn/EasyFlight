global.THREE = require('../package/build/three.cjs');
const FS = require('../src/core/util.js');
for (const f of ['physics/atmosphere.js','aircraft/types.js','physics/engine.js','physics/flightmodel.js']) {
  eval(require('fs').readFileSync(__dirname+'/../src/'+f,'utf8'));
}
const U = FS.U;
FS.Atmo.wx.windKt = 0; FS.Atmo.wx.turb = 0; FS.Atmo.wx.gustKt=0;
function runEngines(f) { for (const e of f.engines) { e.state='running'; e.n1=60; e.n2=80; e.master=true; } }
function speedHold(f, tgtKt, dt) { f._spI=(f._spI||60); const err=tgtKt-f.o.ias; f._spI=U.clamp(f._spI+err*0.5*dt,20,100); const n1=U.clamp(f._spI+err*2,19.5,100); f.n1Cmd=[n1,n1]; }
const which = process.argv[2]||'a320';
const T = FS.Types.list[which];
// --- cruise test ---
let f = new FS.FDM(T); runEngines(f);
const fl = T.crzFL*100*U.FT; const mach=T.cruiseMach; const atm=FS.Atmo.state(fl);
const casKt = f.casFromTas(mach*atm.a, atm)/U.KT;
f.fuel = T.defaultFuel; f.mass = T.oew+f.payload+f.fuel;
f.placeInAir(0, fl, 0, 90, casKt, 0);
const dt=1/120;
for (let i=0;i<120*120;i++){ speedHold(f,casKt,dt); f.step(dt,{}); }
console.log(`[${T.name}] CRUISE FL${T.crzFL}: mach ${f.o.mach.toFixed(3)} cas ${f.o.ias.toFixed(1)} alt ${(f.pos.y/U.FT).toFixed(0)}ft vs ${(f.o.vs/U.FPM).toFixed(0)}fpm pitch ${(f.o.pitch*U.RAD).toFixed(2)} alpha ${(f.o.alpha*U.RAD).toFixed(2)} N1 ${f.engines[0].n1.toFixed(1)} FF ${(f.engines[0].ff*2).toFixed(0)}kg/h ths ${(f.ths*U.RAD).toFixed(2)} de ${(f.de*U.RAD).toFixed(2)} mass ${f.mass.toFixed(0)}`);
// release test: hands-off with a roll input pulse
f.in.roll=1; for (let i=0;i<120*2;i++){ speedHold(f,casKt,dt); f.step(dt,{}); } f.in.roll=0;
for (let i=0;i<120*10;i++){ speedHold(f,casKt,dt); f.step(dt,{}); }
console.log(`  after roll pulse: bank ${(f.o.bank*U.RAD).toFixed(1)} vs ${(f.o.vs/U.FPM).toFixed(0)} pitch ${(f.o.pitch*U.RAD).toFixed(2)}`);
f.in.pitch=0.5; for (let i=0;i<120*3;i++){ speedHold(f,casKt,dt); f.step(dt,{}); } f.in.pitch=0;
for (let i=0;i<120*5;i++){ speedHold(f,casKt,dt); f.step(dt,{}); }
console.log(`  after pitch pulse: vs ${(f.o.vs/U.FPM).toFixed(0)} gamma ${(f.o.gamma*U.RAD).toFixed(2)} pitch ${(f.o.pitch*U.RAD).toFixed(2)} bank ${(f.o.bank*U.RAD).toFixed(1)}`);
// --- takeoff test ---
f = new FS.FDM(T); runEngines(f); f.flapLever=1; f.placeOnGround(0,0,90);
f.fuel=T.defaultFuel; f.payload=T.defaultPax*T.paxMass+T.defaultCargo; f.mass=T.oew+f.payload+f.fuel;
const sp = FS.Types.speeds(T, f.mass);
console.log(`  mass ${f.mass} V1 ${sp.v1} VR ${sp.vr} V2 ${sp.v2} VAPP ${sp.vapp} GD ${sp.greenDot.toFixed(0)} VLS0 ${sp.vls[0].toFixed(0)}`);
for (let i=0;i<120*3;i++){ f.n1Cmd=[f.engines[0].def.idleN1, f.engines[0].def.idleN1]; f.step(dt,{}); }
console.log(`  settled on ground: y ${f.pos.y.toFixed(2)} pitch ${(f.o.pitch*U.RAD).toFixed(2)} wow ${f.o.wow} vel ${f.vel.length().toFixed(3)} crash ${f.crash}`);
let t=0, rot=false, lift=null, x0=f.pos.clone();
for (let i=0;i<120*90;i++){ t+=dt; f.n1Cmd=[100,100];
  if (f.o.ias>sp.vr && !rot){ rot=true; console.log(`  VR at t=${t.toFixed(1)} dist ${f.pos.distanceTo(x0).toFixed(0)}m`);}
  if (rot) { f._th=(f._th||f.o.pitch*U.RAD)+3*dt; const tgt=Math.min(f._th,T.id==='a350'?11:14); f.in.pitch=U.clamp((tgt-f.o.pitch*U.RAD)*0.35 - f.q*U.RAD*0.1,-1,1); if(f.mode!=='ground') f.in.pitch=U.clamp((tgt - f.o.pitch*U.RAD)*0.15,-1,1);} 
  f.step(dt,{});
  if (!lift && !f.o.wow[1] && !f.o.wow[2] && rot){ lift={t, d:f.pos.distanceTo(x0), ias:f.o.ias}; console.log(`  liftoff t=${t.toFixed(1)} dist ${lift.d.toFixed(0)}m ias ${lift.ias.toFixed(0)} pitch ${(f.o.pitch*U.RAD).toFixed(1)}`);}
  if (lift && t>lift.t+20) break;
  if (f.crash){ console.log('CRASH', f.crash); break;}
}
if(lift) f.gearLever=false;
console.log(`  20s after liftoff: alt ${(f.pos.y/U.FT).toFixed(0)}ft vs ${(f.o.vs/U.FPM).toFixed(0)}fpm ias ${f.o.ias.toFixed(0)} pitch ${(f.o.pitch*U.RAD).toFixed(1)} alpha ${(f.o.alpha*U.RAD).toFixed(1)} mode ${f.mode}`);
// --- stall / alpha prot test ---
f.in.pitch=1; for (let i=0;i<120*25;i++){ f.n1Cmd=[f.engines[0].def.idleN1,f.engines[0].def.idleN1]; f.step(dt,{}); }
console.log(`  full back stick idle 25s: ias ${f.o.ias.toFixed(0)} alpha ${(f.o.alpha*U.RAD).toFixed(1)} stallAlpha ${(f.aStall*U.RAD).toFixed(1)} prot ${f.protAlpha} floor ${f.alphaFloor} vs ${(f.o.vs/U.FPM).toFixed(0)} pitch ${(f.o.pitch*U.RAD).toFixed(1)}`);

global.THREE = require('../package/build/three.cjs');
global.localStorage = { getItem: () => null, setItem: () => {} };
global.window = { addEventListener(){}, }; global.document = { createElement(){ return { getContext(){ return new Proxy({}, {get:()=>()=>({})}); }, style:{} }; }, getElementById(){return null;}, addEventListener(){} };
global.performance = require('perf_hooks').performance; global.navigator = {};
const FS = require('../src/core/util.js');
const files=['physics/atmosphere.js','aircraft/types.js','physics/engine.js','physics/flightmodel.js','world/terrain.js','world/airports.js','world/world.js','nav/nav.js','nav/autopilot.js','sim/systems.js','sim/sim.js'];
for (const f of files) eval(require('fs').readFileSync(__dirname+'/../src/'+f,'utf8'));
FS.Audio = { say(){}, chime(){}, crc(){}, cavalry(){}, athrOff(){}, click(){}, cricket(){}, overspeed(){} };
const U=FS.U; const S=FS.S;
FS.Airports.setup(); FS.Nav.setup();
const typeId = process.argv[2]||'a320';
const T=FS.Types.list[typeId];
FS.Atmo.wx.windKt=8; FS.Atmo.wx.windDir=260; FS.Atmo.wx.turb=0.1;
const f = S.fdm = new FS.FDM(T); FS.Sys.reset(false);
const dep=FS.Airports.byIcao.EGHF, arr=FS.Airports.byIcao[process.argv[3]||'EGKB'];
const fp=FS.Nav.fp; fp.build(dep, arr, []); fp.crzFL = typeId==='a320'?120:140;
console.log('route', fp.legs.map(l=>l.id).join(' '), Math.round(fp.routeNm()),'nm');
const e=fp.depEnd, d=U.dirOf(e.hdg);
f.placeOnGround(e.thrX+d.x*45, e.thrZ+d.z*45, e.hdg);
for (const en of f.engines){en.state='running';en.master=true;en.n2=59.5;en.n1=T.eng.idleN1;}
FS.Sys.hyd={g:3000,b:3000,y:3000}; f.flapLever=1; f.spoilersArmed=true; f.autobrake=3; f.parkBrake=false;
const A=FS.AP; A.reset(); A.fcu.alt=fp.crzFL*100; A.navTuned.ils=fp.arrEnd;
const env={sys:FS.Sys,hyd:{g:true,b:true,y:true},apuFF:0};
let t=0, dt=1/60, log=[], last=0, events=[];
FS.Events.on('touchdown', td=>{const e=FS.Nav.fp.arrEnd,dd=U.dirOf(e.hdg); events.push('TOUCHDOWN '+Math.round(td.fpm)+'fpm t='+t.toFixed(0)+' along '+((td.x-e.thrX)*dd.x+(td.z-e.thrZ)*dd.z).toFixed(0)+' ias '+td.ias.toFixed(0));});
FS.Events.on('wpt', w=>events.push('WPT '+w.id+' t='+t.toFixed(0)));
f.lever=[1,1];
function step(n){ for(let i=0;i<n;i++){ A.update(dt); f.step(dt,env); FS.Sys.update(dt); t+=dt; } }
let phase='to';
const sp=FS.Types.speeds(T,f.mass);
while(t<6000){
  step(1);
  const o=f.o, raFt=o.ra/U.FT;
  if(phase==='to'){ if(o.ias>sp.vr){ global._th=(global._th||0)+3*dt; const tg=Math.min(global._th, 14); f.in.pitch=U.clamp((tg-o.pitch*U.RAD)*(f.mode==='ground'?0.35:0.15),-1,1); } if(!o.onGround && raFt>30){ f.gearLever=false; }
    if(raFt>400){ f.in.pitch=0; A.toggleAP(1); A.knob('alt','push'); phase='clb'; events.push('AP ON t='+t.toFixed(0)+' lat '+A.lat+' vert '+A.vert); } }
  if(phase==='clb'){ if(A.lvrClb) f.lever=[0.70,0.70]; if(o.ias>sp.S+5 && f.flapLever>0) f.flapLever=0;
    const dn = Math.hypot(f.pos.x-fp.arrEnd.thrX, f.pos.z-fp.arrEnd.thrZ)/U.NM;
    if(dn< 28 && !global._desc && (t>120 || dn<20)){ A.fcu.alt=Math.round((fp.arrEnd.elev/U.FT+2000)/100)*100; global._desc=1; A.knob('alt','pull'); events.push('DESCEND to '+A.fcu.alt+' t='+t.toFixed(0)+' vert '+A.vert); }
    if(dn<18 && global._desc){ A.pressAPPR(); phase='app'; events.push('APPR armed t='+t.toFixed(0)); } }
  if(phase==='app'){ const dn=Math.hypot(f.pos.x-fp.arrEnd.thrX, f.pos.z-fp.arrEnd.thrZ)/U.NM;
    const vfeNext = T.vfe[Math.min(5,f.confIdx+1)];
    if(dn<16 && f.flapLever<4 && o.ias < vfeNext-4) { f.flapLever++; }
    if(dn<9 && !f.gearLever){ f.gearLever=true; f.spoilersArmed=true; f.autobrake=2; }
    if(raFt<22 && !o.onGround && f.lever[0]>0.05){ f.lever=[0,0]; events.push('RETARD t='+t.toFixed(0)); } if(o.onGround && o.gsKt>70 && f.rev[0]===0 && f.lever[0]<0.05){ f.rev=[1,1]; }
    if(o.onGround && o.gsKt<70){ f.rev=[0,0]; }
    if(o.onGround && o.gsKt<20){ phase='done'; }
  }
  if (A.aFloor && !global._af){ global._af=1; events.push('AFLOOR t='+t.toFixed(1)+' alpha '+(f.o.alpha*U.RAD).toFixed(1)+' stall '+(f.aStall*U.RAD).toFixed(1)+' ias '+f.o.ias.toFixed(0)+' conf '+f.confIdx+' vert '+A.vert); }
  if (t-last>=30){ last=t; log.push(`t=${t.toFixed(0)} alt=${(f.pos.y/U.FT).toFixed(0)} ias=${o.ias.toFixed(0)} vs=${(o.vs/U.FPM).toFixed(0)} hdg=${o.hdg.toFixed(0)} ${A.athrMode}|${A.vert}|${A.lat} ph=${A.phase} conf=${f.confIdx} n1=${f.engines[0].n1.toFixed(0)} ap=${A.apOn()} act=${fp.active}`); }
  if(f.crash){ events.push('CRASH '+f.crash); break; }
  if(phase==='done') break;
}
console.log(log.join('\n')); console.log(events.join('\n'));
const ie=fp.arrEnd; const dd=U.dirOf(ie.hdg); const rx=f.pos.x-ie.thrX, rz=f.pos.z-ie.thrZ;
console.log('END t',t.toFixed(0),'along',(rx*dd.x+rz*dd.z).toFixed(0),'lat',(rx*-dd.z+rz*dd.x).toFixed(1),'gs',f.o.gsKt.toFixed(0),'crash',f.crash, 'fuel used', (FS.Types.list[typeId].defaultFuel - f.fuel).toFixed(0));

global.THREE = require('../package/build/three.cjs');
global.localStorage = { getItem: () => null, setItem: () => {} };
global.window = { addEventListener(){} }; global.document = { createElement(){ return { getContext(){ return new Proxy({}, {get:()=>()=>({})}); }, style:{} }; }, getElementById(){return null;}, addEventListener(){} };
global.performance = require('perf_hooks').performance; global.navigator = {};
const FS = require('../src/core/util.js');
for (const f of ['physics/atmosphere.js','aircraft/types.js','physics/engine.js','physics/flightmodel.js','world/terrain.js','world/airports.js','world/world.js','nav/nav.js','nav/autopilot.js','sim/systems.js','sim/sim.js']) eval(require('fs').readFileSync(__dirname+'/../src/'+f,'utf8'));
const U=FS.U; FS.Airports.setup(); FS.Nav.setup();
const t=FS.Types.list.a320; const f=FS.S.fdm=new FS.FDM(t); FS.Sys.reset(false);
const fp=FS.Nav.fp; fp.build(FS.Airports.byIcao.EGHF, FS.Airports.byIcao.EGNG, []); fp.crzFL=350;
const total = fp.routeNm() * U.NM; let target = total * 0.35, i = 1;
for (; i < fp.legs.length; i++) { const a = fp.legs[i - 1], b = fp.legs[i]; const L = Math.hypot(b.x - a.x, b.z - a.z); if (target <= L) break; target -= L; }
console.log(total, i, fp.legs.map(l=>[l.id,l.x,l.z]));
const altM = Math.min(fp.crzFL, Math.max(120, Math.round(total / U.NM * 0.9))) * 100 * U.FT;
const atm = FS.Atmo.state(altM); console.log(altM, atm, f.casFromTas(t.cruiseMach * atm.a, atm));
i = Math.min(i, fp.legs.length - 1); const a = fp.legs[i - 1], b = fp.legs[i]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const k = U.clamp(target / L, 0, 1);
const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k; const hdg = U.hdgOf(b.x - a.x, b.z - a.z);
for (const e of f.engines){e.state='running';e.master=true;e.n2=59.5;e.n1=80;}
f.flapLever=0; f.placeInAir(x, altM, z, hdg, 217, 0); fp.active=i;
const A=FS.AP; A.reset(); A.fcu.alt=Math.round(altM/U.FT/100)*100; A.ap1=true; A.athr=true; A.lat='NAV'; A.vert='ALT'; A.phase='cruise'; f.lever=[0.7,0.7];
const env={sys:FS.Sys,hyd:{g:true,b:true,y:true},apuFF:0};
for (let n=0;n<600;n++){ A.update(1/120); f.step(1/120,env); if(!isFinite(f.pos.y)){ console.log('NaN at',n, f.vel, f.p,f.q,f.r, f.de, f.da, f.dr, A.out); break;} }
console.log(f.pos, f.o.ias, A.athrMode, f.n1Cmd);

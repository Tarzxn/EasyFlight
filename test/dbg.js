global.THREE = require('../package/build/three.cjs');
const FS = require('../src/core/util.js');
for (const f of ['physics/atmosphere.js','aircraft/types.js','physics/engine.js','physics/flightmodel.js']) eval(require('fs').readFileSync(__dirname+'/../src/'+f,'utf8'));
const U=FS.U; FS.Atmo.wx.windKt=0; FS.Atmo.wx.turb=0;
const T=FS.Types.list[process.argv[2]||'a350'];
let f=new FS.FDM(T); for (const e of f.engines){e.state='running';e.n1=80;}
const fl=T.crzFL*100*U.FT, atm=FS.Atmo.state(fl); const cas=f.casFromTas(T.cruiseMach*atm.a,atm)/U.KT;
f.placeInAir(0,fl,0,90,cas,0);
for(let i=0;i<600;i++){f.n1Cmd=[85,85]; f.step(1/120,{});}
console.log('mach',f.o.mach.toFixed(3),'CL',f.cl.toFixed(3),'CD',f.cd.toFixed(4),'D',(f.cd*f.o.qbar*T.S/1000).toFixed(0),'kN T',(f.o.thrust/1000).toFixed(0),'kN sigma',atm.sigma.toFixed(3), 'alpha', (f.o.alpha*U.RAD).toFixed(2), 'gear', f.gearPos, 'flap', f.flapPos, 'sp', f.spoilers);

global.THREE = require('../package/build/three.cjs');
const FS = require('../src/core/util.js');
for (const f of ['physics/atmosphere.js','world/terrain.js']) eval(require('fs').readFileSync(__dirname+'/../src/'+f,'utf8'));
const T=FS.Terrain, U=FS.U;
// print a coarse ascii map
let s='';
for (let z=-76000; z<=76000; z+=4000){ let row='';
 for (let x=-76000;x<=76000;x+=2000){ const h=T.rawHeight(x,z); row += h<0?'~':h<30?'.':h<150?'-':h<400?'+':h<900?'^':'M'; }
 s+=row+'  '+z+'\n'; }
console.log(s);
// candidate sites: evaluate flatness over 4km along hdg
function site(x,z,hdg,len){ const d=U.dirOf(hdg); let mn=1e9,mx=-1e9; for(let t=-len/2-600;t<=len/2+600;t+=100){ for (let w=-300; w<=300; w+=150){ const px=x+d.x*t - d.z*w, pz=z+d.z*t + d.x*w; const h=T.rawHeight(px,pz); mn=Math.min(mn,h); mx=Math.max(mx,h);} } return {x,z,mn:mn.toFixed(0),mx:mx.toFixed(0),c:T.coastVal(x,z).toFixed(2)}; }
const cands=[[0,0,90,3500],[-26000,14000,40,2800],[30000,-28000,160,2400],[-40000,-20000,130,2500],[8000,-45000,10,3000],[34000,22000,110,2200],[40000,-50000,160,2400]];
for(const c of cands) console.log(JSON.stringify(site(...c)));
function best(region, hdgs, len, filt){ let b=null; for(let x=region[0];x<=region[1];x+=1500) for(let z=region[2];z<=region[3];z+=1500) for(const h of hdgs){ const s=site(x,z,h,len); const mn=+s.mn,mx=+s.mx; if(mn<4) continue; if(filt && !filt(s)) continue; const score=mx-mn; if(!b||score<b.score) b={score,x,z,h,mn,mx,c:s.c}; } return b; }
const H=[0,20,40,60,80,100,120,140,160];
console.log('coast', JSON.stringify(best([-45000,-15000,-35000,10000],H,2800,s=>+s.c<0.12)));
console.log('valley', JSON.stringify(best([5000,50000,-65000,-35000],H,2400,s=>+s.mn>350)));
console.log('west', JSON.stringify(best([-60000,-35000,-60000,-35000],H,2500)));
console.log('north', JSON.stringify(best([-20000,15000,-72000,-50000],H,3000)));
console.log('east', JSON.stringify(best([20000,55000,5000,40000],H,2200)));
console.log('south', JSON.stringify(best([5000,40000,40000,62000],H,2600)));

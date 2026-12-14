const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
// 提高吞吐（不改变单件价值）
const CAP={plant:150,chem:130,machine:140};
global.BAKER_V8.OPS_TYPES.forEach(t=>{ if(CAP[t.type]) t.cap=CAP[t.type]; });
const IN={refine:0.72,plant:0.72,chem:0.74,machine:0.72};
function net(type,va){
  global.BAKER_BAL14={inDiscount:IN,va:{mine:va,refine:va,plant:va},coinScale:1};
  const E=new global.BakerEngine('complex',777,'solo'); E.v11init();E.v12init();E.v14init();
  E.cash=600000;
  if(!E.opsBuild(type).ok) return null;
  E.ops.staff=E.staffNeed(); E.ops.morale=80;
  let rev=0,cost=0,n=0;
  for(let i=0;i<10;i++){ E.advance('t'+i); const r=E.ops.lastReport;
    if(r&&r.revenue!=null&&i>=1){rev+=r.revenue;cost+=r.cost;n++;} E.ops.staff=Math.max(E.ops.staff,E.staffNeed()); }
  const t=global.BAKER_V8.OPS_TYPES.filter(x=>x.type===type)[0];
  return {net:(rev-cost)/n, cost:t.cost};
}
function solve(type,target){
  let lo=0.6, hi=2.6;
  for(let k=0;k<14;k++){ const mid=(lo+hi)/2; const r=net(type,mid); if(!r) return null;
    const pb=r.cost/r.net; if(r.net<=0){lo=mid;continue;} if(pb>target) lo=mid; else hi=mid; }
  const r=net(type,(lo+hi)/2);
  return {va:+((lo+hi)/2).toFixed(2), net:Math.round(r.net), payback:+(r.cost/r.net).toFixed(1)};
}
console.log('mine  ', JSON.stringify(solve('mine',11)));
console.log('refine', JSON.stringify(solve('refine',15)));
console.log('plant ', JSON.stringify(solve('plant',17)));

const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
function trial(type,cfg){
  global.BAKER_BAL14=cfg;
  const E=new global.BakerEngine('complex',777,'solo'); E.v11init();E.v12init();E.v14init();
  E.cash=400000;
  const r=E.opsBuild(type); if(!r.ok) return {type,err:r.msg};
  let rev=0,cost=0,n=0;
  for(let i=0;i<12;i++){ E.advance('t'+i); const rp=E.ops.lastReport; if(rp&&rp.revenue!=null){rev+=rp.revenue;cost+=rp.cost;n++;} }
  const t=global.BAKER_V8.OPS_TYPES.filter(x=>x.type===type)[0];
  const net=(rev-cost)/Math.max(1,n);
  return {type,name:t.name,cost:t.cost,net:Math.round(net),payback: net>0?+(t.cost/net).toFixed(1):999};
}
const cfgs={
  A:{inDiscount:{refine:0.80,plant:0.80,chem:0.82,machine:0.80},va:{mine:1.30},coinScale:3},
  B:{inDiscount:{refine:0.72,plant:0.72,chem:0.78,machine:0.74},va:{mine:1.35,refine:1.10,plant:1.10},coinScale:4},
  C:{inDiscount:{refine:0.66,plant:0.66,chem:0.72,machine:0.70},va:{mine:1.40,refine:1.20,plant:1.20},coinScale:6}
};
for(const k of Object.keys(cfgs)){
  console.log('== cfg '+k);
  ['mine','refine','plant','datacenter'].map(t=>trial(t,cfgs[k])).forEach(r=>{
    console.log('  '+(r.name||r.type).padEnd(8)+' cost '+String(r.cost).padStart(7)+' net/day '+String(r.net).padStart(7)+' payback '+r.payback);
  });
}

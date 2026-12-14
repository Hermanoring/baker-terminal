const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
function trial(type,cfg){
  global.BAKER_BAL14=cfg;
  const E=new global.BakerEngine('complex',777,'solo'); E.v11init();E.v12init();E.v14init();
  E.cash=500000;
  const r=E.opsBuild(type); if(!r.ok) return {type,err:r.msg};
  E.ops.staff = E.staffNeed(); E.ops.morale = 80;   // 稳态：人力已满
  let rev=0,cost=0,n=0;
  for(let i=0;i<10;i++){
    E.advance('t'+i);
    const rp=E.ops.lastReport;
    if(rp && rp.revenue!=null && i>=1){rev+=rp.revenue;cost+=rp.cost;n++;}
    E.ops.staff = Math.max(E.ops.staff, E.staffNeed());
  }
  const t=global.BAKER_V8.OPS_TYPES.filter(x=>x.type===type)[0];
  const net=(rev-cost)/Math.max(1,n);
  return {type,name:t.name,cost:t.cost,rev:Math.round(rev/n),c:Math.round(cost/n),net:Math.round(net),payback: net>0?+(t.cost/net).toFixed(1):999};
}
const cfgs={
  A:{inDiscount:{refine:0.72,plant:0.72},va:{mine:1.35,refine:1.35,plant:1.45},coinScale:5},
  B:{inDiscount:{refine:0.66,plant:0.66},va:{mine:1.40,refine:1.45,plant:1.60},coinScale:6},
  C:{inDiscount:{refine:0.60,plant:0.60},va:{mine:1.45,refine:1.55,plant:1.75},coinScale:7}
};
for(const k of Object.keys(cfgs)){
  console.log('== '+k);
  ['mine','refine','plant','datacenter'].map(t=>trial(t,cfgs[k])).forEach(r=>{
    console.log('  '+(r.name).padEnd(8)+' cost '+String(r.cost).padStart(7)+' rev '+String(r.rev).padStart(6)+' cost/d '+String(r.c).padStart(6)+' net '+String(r.net).padStart(6)+' payback '+r.payback);
  });
}

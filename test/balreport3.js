const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
function trial(type,prefill){
  const E=new global.BakerEngine('complex',777,'solo'); E.v11init();E.v12init();E.v14init();
  E.cash=600000;
  if(!E.opsBuild(type).ok) return {type,err:'build'};
  if(prefill){ E.ops.staff=E.staffNeed(); E.ops.morale=80; }
  let rev=0,cost=0,n=0;
  for(let i=0;i<12;i++){
    E.advance('t'+i);
    const r=E.ops.lastReport;
    if(r&&r.revenue!=null&&i>=2){rev+=r.revenue;cost+=r.cost;n++;}
    E.ops.staff=Math.max(E.ops.staff,E.staffNeed());
  }
  const t=global.BAKER_V8.OPS_TYPES.filter(x=>x.type===type)[0];
  const net=(rev-cost)/Math.max(1,n);
  return {name:t.name,cost:t.cost,net:Math.round(net),payback:+(t.cost/Math.max(1,net)).toFixed(1)};
}
console.log('类型 | 造价 | 稳态净日收 | 回本期');
['mine','refine','plant','datacenter'].forEach(t=>{
  const a=trial(t,true), b=trial(t,false);
  console.log(a.name.padEnd(7), String(a.cost).padStart(7), '| 满编', String(a.net).padStart(6), a.payback+'天', '| 冷启动', String(b.net).padStart(6), b.payback+'天');
});

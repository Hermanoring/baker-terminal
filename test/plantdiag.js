const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
global.BAKER_BAL14={inDiscount:{plant:0.66},va:{plant:1.2},coinScale:6};
const E=new global.BakerEngine('complex',777,'solo'); E.v11init();E.v12init();E.v14init(); E.cash=400000;
console.log('build', JSON.stringify(E.opsBuild('plant')));
for(let i=0;i<3;i++){
  E.advance('d'+i);
  const r=E.ops.lastReport;
  console.log('-- turn',i+1,'rev',Math.round(r.revenue),'cost',Math.round(r.cost));
  r.lines.forEach(l=>console.log('   ',l));
}
const s=E.ops.sites[0];
console.log('site', JSON.stringify({lv:s.lv,cond:s.cond,staff:s.staff,qual:s.qual,auto:s.auto}));
console.log('staff need', E.staffNeed(), 'staff', E.ops.staff, 'morale', E.ops.morale);

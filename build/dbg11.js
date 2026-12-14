const fs=require('fs');global.window=global;
['data.js','data9.js','data11.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js'].forEach(f=>global.eval(fs.readFileSync('D:/Baker/web/'+f,'utf8')));
const E=global.BakerEngine;
const e=new E('simple',20261206,'solo'); e.v11init();
e.cash=900000;
console.log('build', e.opsBuild('chem'));
for(let i=0;i<12;i++){ e.advance(); console.log(i,'turn',e.turn,'cash',Math.round(e.cash),'eq',Math.round(e.equity()),'morale',e.ops.morale,'staff',e.ops.staff,'sites',e.ops.sites.length, 'inv', JSON.stringify(e.ops.inv).slice(0,120)); }
console.log('storage', e.storageCap(), 'invTotal', e.invTotal());

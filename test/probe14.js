const fs=require('fs');const p='D:/Baker/web/';
global.window=global;
['data.js','data9.js','data11.js','data12.js','engine.js','engine6.js','engine8.js','engine9.js','engine11.js','engine12.js','v14.js']
 .forEach(f=>global.eval(fs.readFileSync(p+f,'utf8')));
const E=new global.BakerEngine('complex',1007,'solo'); E.v11init();E.v12init();E.v14init();
let closes=0;
for(let t=1;t<=30;t++){
  if(t%5===0){ const n=E.news.filter(x=>!x.resolved&&!x.hidden)[0]; if(n&&E.cash>8000){ const r=E.verify(n.id,'quick'); if(r.ok) console.log('verify D'+t,'cost',r.cost||'-'); } }
  if(t%3===0) E.trade('TSE.GLD-D20', E.cm['TSE.GLD'].spot<1000?1:-1, 1);
  if(E.positions.length && t%7===0){ const r=E.closePos(E.positions[0].id); if(r.ok){closes++;} }
  E.advance('g-'+t);
}
console.log('turn',E.turn,'cash',Math.round(E.cash),'eq',Math.round(E.equity()),'paidTax',Math.round(E.paidTax),'closes',closes,'sus',E.susTotal());
console.log('taxOn(5000)=',E.taxOn(5000),' old 8% =',400);

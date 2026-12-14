const fs=require('fs');const path='D:/Baker/web/';
global.window=global;global.localStorage={_d:{},getItem(k){return this._d[k]||null},setItem(k,v){this._d[k]=v},removeItem(k){delete this._d[k]}};global.navigator={userAgent:'node'};
function load(f){eval(fs.readFileSync(path+f,'utf8'))}
['data.js','data9.js','engine.js','engine6.js','engine8.js','engine9.js'].forEach(load);
let fail=0;function ok(c,m){console.log((c?'  ok  ':' FAIL ')+m);if(!c)fail++;}
const E=new window.BakerEngine('complex',12345,'solo');E.v8init();E.v9init();
let done=false;for(let i=0;i<45;i++){const r=E.advance();if(r&&r.done)done=true;}
ok(!done&&E.turn===46,'无限模式跑 45 回合未结束（D'+E.turn+'）');
ok(E.exps[E.exps.length-1]>=E.turn+20,'到期表滚动 '+E.exps.join(','));
const exp=E.exps.filter(e=>e>E.turn)[2];
const t=E.trade('TPE.PRS-D'+exp,1,3);ok(t.ok,'开远月 D'+exp+' '+(t.msg||''));
E.advance();ok(E.positions.length>0,'下一回合持仓仍在 '+E.positions.length);
const g=c=>E.fx.cur.find(x=>x.code===c).rate;
ok(g('LMD')===1,'龙门币恒为 1 ('+g('LMD')+')');
ok(g('FGB')<g('WUL')&&g('FGB')>g('GVD')*2,'比价 FGB('+g('FGB').toFixed(4)+') < WUL('+g('WUL').toFixed(4)+') 且 ≫ GVD('+g('GVD').toFixed(4)+')');
ok(Math.abs(E.fx.metalIdx-1)<1.2,'贵金属挂钩 '+E.fx.metalIdx.toFixed(4));
const tri=E.fxTriangle().map(x=>x.gap).sort((a,b)=>Math.abs(b)-Math.abs(a))[0];
ok(Math.abs(tri)<6,'三角偏离幅度 '+tri.toFixed(2)+'%');
const keys=Object.keys(E.stk);
const px=keys.map(k=>E.stk[k].price).sort((a,b)=>b-a);
ok(px[0]/px[px.length-1]>4,'股票价差 '+px.map(p=>Math.round(p)).join('/'));
const A=new window.BakerEngine('simple',987,'solo'),B=new window.BakerEngine('simple',424242,'solo');
ok(Math.abs(A.stk.RHODES.price-B.stk.RHODES.price)>0.5,'不同种子开局价不同 '+Math.round(A.stk.RHODES.price)+' vs '+Math.round(B.stk.RHODES.price));
const C=new window.BakerEngine('simple',987,'solo');
ok(Math.round(C.stk.RHODES.price)===Math.round(A.stk.RHODES.price),'同种子可复现 '+Math.round(C.stk.RHODES.price));
const E3=window.BakerEngine.fromJSON(E.serialize());
ok(E3.turn===E.turn&&Math.round(E3.equity())===Math.round(E.equity())&&E3.exps.length>0,'存档往返一致 D'+E3.turn);
ok(E3.endless===true,'读档保留无限模式');
console.log(fail?('FAILED '+fail):'ALL OK');

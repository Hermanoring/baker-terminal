/* v19.18 价格读数去闪动验收（Edge headless + CDP）—— 针对 fx-price.js
 * 用法：<node> test/pricemotion.js   （脚本自己拉起 8848 静态服务）
 * 覆盖：旧 tbx-flash 彻底消失 / .pxd- 类契约 / 220ms rAF 数值插值 /
 *       方向色 200ms 后褪回中性色 / 同向连续更新取最新目标 / 只染颜色不闪背景 /
 *       页面隐藏 · reduced-motion · 动效冻结三档降级 / 无自激扫描 / 前后对比截图。
 * 断言口径（与任务书一致）：3 秒内价格节点 class 不含 tbx-flash；值变化时出现 pxd- 前缀。
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

/* CDP 发现与静态服务探活一律走核心 http，不用 fetch：
   Node 24 的 undici 在 DevTools 端「响应后立即 FIN」时会抛
   assert(!this.paused)（异步、try/catch 兜不住），会让整轮验收随机崩。
   http.get + Connection: close 没有这个坑。 */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { Connection: 'close' } }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (c) => { b += c; });
      r.on('end', () => resolve({ ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, text: b }));
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('http timeout ' + url)));
  });
}

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PY = 'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe';
const PORT = 9348;
const BASE = 'http://127.0.0.1:8848/app.html';
const WEBROOT = path.join(__dirname, '..', 'web');
const PROFILE = path.join(os.tmpdir(), 'baker-pricemotion-' + Date.now());
const SHOT = path.join(__dirname, '..', 'shot-ef', 'v1918');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(SHOT, { recursive: true });

let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra !== undefined ? '  -> ' + String(extra).slice(0, 220) : '')); }
  else { pass++; console.log('  ok ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 160) : '')); }
}
let srv = null;
function cleanup() { try { if (srv) srv.kill(); } catch (e) { } }
const nums = (arr) => arr.map((x) => parseFloat(String(x[1]).replace(/[^0-9.\-]/g, '')));

(async function main() {
  let up = false;
  try { const r = await httpGet(BASE); up = r.ok; } catch (e) { }
  if (!up) {
    srv = spawn(PY, ['-m', 'http.server', '8848', '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) {
      try { const r = await httpGet(BASE); if (r.ok) { up = true; break; } } catch (e) { }
      await sleep(150);
    }
  }
  ok('静态服务 8848 可用', up);

  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--hide-scrollbars', '--window-size=1440,900',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 60; i++) {
    try { version = JSON.parse((await httpGet('http://127.0.0.1:' + PORT + '/json/version')).text); break; }
    catch (e) { await sleep(250); }
  }
  if (!version) { console.log('x Edge DevTools 未就绪'); proc.kill(); cleanup(); process.exit(1); }

  const targets = JSON.parse((await httpGet('http://127.0.0.1:' + PORT + '/json/list')).text);
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push((d.exception || {}).description || d.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    }
  };
  function send(method, params) {
    const id = ++seq;
    return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function shot(name, waitMs) {
    await ev(`(function(){
      var g=document.querySelector('.g17 [data-g="skip"]'); if(g) g.click();
      var m=document.getElementById('modal'); if(m && !m.classList.contains('hide')) m.classList.add('hide');
      if(document.body) document.body.classList.remove('modalopen');
    })()`);
    await sleep(waitMs === undefined ? 180 : waitMs);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT, name), Buffer.from(r.data, 'base64'));
  }
  async function waitReady(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) {
      try {
        if (await ev('!!(window.__baker && window.BakerFX && window.BakerPrice && document.getElementById("tbx-rate") && document.querySelector("#pane-market"))')) return true;
      } catch (e) { }
      await sleep(200);
    }
    return false;
  }
  /* 在页面里跑一段 rAF 采样：expr 在同一作用域执行，el 指向探针节点 */
  async function sampleProbe(expr, ms) {
    await ev(`(function(){
      var el=document.getElementById('pxd-probe');
      window.__pmS=[]; var t0=performance.now();
      ${expr}
      function loop(){
        var cs=getComputedStyle(el);
        window.__pmS.push([Math.round(performance.now()-t0), el.textContent, el.className, cs.color, cs.backgroundColor]);
        if(performance.now()-t0 < ${ms}) requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    })()`);
    await sleep(ms + 200);
    return await ev('window.__pmS');
  }

  await send('Page.enable');
  await send('Runtime.enable');
  try {
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try{localStorage.setItem('baker.guide17','done');localStorage.removeItem('tbx.fx');localStorage.removeItem('tbx.motion')}catch(e){}"
    });
  } catch (e) { }
  await send('Page.navigate', { url: BASE + '?v=19&mode=complex&seat=solo&imm=1&rt=0' });
  ok('终端页启动（HUD + 大盘 + BakerPrice）', await waitReady());

  await sleep(500);
  await ev(`(function(){
    var x=document.querySelector('#v17m [data-v17=close]'); if(x)x.click();
    var y=document.querySelector('#pwa-install button'); if(y)y.click();
    var g=document.querySelector('.g17 [data-g="skip"]'); if(g)g.click();
    var m=document.getElementById('modal'); if(m)m.classList.add('hide');
  })()`);
  await sleep(300);
  /* 切到期货页签：大盘才有单一报价可读 */
  await ev(`(function(){var b=document.querySelector('#pane-market [data-m="fut"]'); if(b)b.click();})()`);
  await sleep(900);
  /* 报价不一定立刻到（rt=0 时没有 tick）：用官方入口喂一次真实读数，
     这样后续所有断言都对「真链路 terminal-fx.setQuote → fx-price」生效。 */
  await ev(`(function(){ if(window.BakerFX) BakerFX.setQuote('2310.4','up',{change:1.23,close:2283.2}); })()`);
  await sleep(420);

  const boot = await ev(`(function(){
    var r=document.getElementById('tbx-rate');
    return {
      ver: (window.BakerPrice&&BakerPrice.version)||'',
      st: (window.BakerPrice&&BakerPrice.stats())||null,
      rate: r?r.textContent:'',
      cls: r?r.className:'',
      key: r?r.getAttribute('data-pxd-key'):'',
      px: r?r.getAttribute('data-px'):''
    };
  })()`);
  ok('fx-price.js 已装载且为 19.18', /^19\.18/.test(boot.ver), boot.ver);
  ok('已托管读数节点 > 0', boot.st && boot.st.nodes > 0, boot.st && boot.st.nodes);
  ok('大盘大字价可读', /^[\d,]+\.\d$/.test((boot.rate || '').trim()), boot.rate);
  ok('读数节点带 pxd-target / data-px / data-pxd-key',
    /pxd-target/.test(boot.cls) && boot.px === '1' && /^id:/.test(boot.key || ''), boot.cls + ' | ' + boot.key);
  ok('常量：插值 220ms / 方向色 200ms / 脉冲 160ms',
    boot.st && boot.st.dur === 220 && boot.st.dirHold === 200 && boot.st.tickHold === 160,
    boot.st && (boot.st.dur + '/' + boot.st.dirHold + '/' + boot.st.tickHold));

  /* ── 1. 三秒窗口：旧闪动不得出现（判定口径） ── */
  const turnA = await ev('(document.querySelector(".tbx-clock")||{}).textContent||""');
  await ev(`(function(){
    window.__pm={flash:0,samples:0,pxd:0,maxPx:0,targets:0};
    window.__pmTimer=setInterval(function(){
      var p=window.__pm; p.samples++;
      if(document.querySelector('.tbx-flash')) p.flash++;
      if(document.querySelector('.pxd-up,.pxd-down,.pxd-tick')) p.pxd++;
      var t=document.querySelectorAll('[data-px]').length; if(t>p.targets) p.targets=t;
    },40);
  })()`);
  const t0 = Date.now();
  await sleep(700);
  await ev(`document.getElementById('btn-next').click()`);
  await sleep(900);
  await ev(`document.getElementById('btn-next').click()`);
  await sleep(1500);
  const pm = await ev(`(function(){clearInterval(window.__pmTimer); var p=window.__pm; p.ms=${Date.now() - t0}; return p;})()`);
  ok('3 秒内价格节点 class 不含 tbx-flash', pm.flash === 0, 'flash 命中 ' + pm.flash + ' 次');
  ok('采样密度足够（40ms × 3s）', pm.samples >= 50, pm.samples);
  ok('html 里出现 pxd- 标记节点', pm.targets >= 2, '[data-px]=' + pm.targets);
  const turn = await ev('(function(){return {t:(window.__E&&window.__E.turn)||0, clock:(document.querySelector(".tbx-clock")||{}).textContent||""};})()');
  const dnum = (s) => parseInt((String(s).match(/D(\d+)/) || [])[1] || '0', 10);
  ok('期间推进两回合且时钟同步', dnum(turn.clock) === dnum(turnA) + 2, turnA + ' -> ' + turn.clock + ' | turn=' + turn.t);

  /* ── 2. 稳态：无方向色、数值稳定 ── */
  await sleep(300);
  const neutral = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    if(!el){
      el=document.createElement('div'); el.id='pxd-probe'; el.setAttribute('data-px','1');
      el.textContent='100.0';
      /* 注意：不能用 font 简写 —— 它会把 font-variant-numeric 复位成 normal，
         于是 .pxd-target 的 tabular-nums 就量不到了。逐个长写。 */
      el.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9;'
        +'font-family:ui-monospace,monospace;font-size:13px;font-weight:600;line-height:1';
      document.body.appendChild(el);
      BakerPrice.scan();
    }
    var cs=getComputedStyle(el);
    return {text:el.textContent, cls:el.className, color:cs.color, bg:cs.backgroundColor,
            tab:cs.fontVariantNumeric, busy:BakerPrice.busy(), st:BakerPrice.stats()};
  })()`);
  ok('探针就位且为中性态', neutral.text === '100.0' && !/pxd-up|pxd-down|pxd-tick/.test(neutral.cls) && neutral.busy === false,
    neutral.cls + ' | ' + neutral.text);
  ok('方向色只改 color，不碰背景', neutral.bg === 'rgba(0, 0, 0, 0)', neutral.bg);
  ok('读数等宽数字（插值不顶动列）', /tabular-nums/.test(neutral.tab || ''), neutral.tab);

  /* ── 3. 220ms rAF 插值：100.0 → 240.0 ── */
  const up1 = await sampleProbe(`BakerPrice.setText(el,'240.0');`, 420);
  const n1 = nums(up1);
  const last1 = up1[up1.length - 1];
  const inter1 = up1.filter((x, i) => n1[i] > 100.0001 && n1[i] < 239.9999);
  const tReach = (up1.find((x, i) => n1[i] === 240) || [null])[0];
  let mono = true;
  for (let i = 1; i < n1.length; i++) if (n1[i] < n1[i - 1] - 1e-9) mono = false;
  ok('首帧不跳变（还在旧值附近）', n1[0] < 240, up1[0][1] + ' @' + up1[0][0] + 'ms');
  ok('出现中间值（非旧值也非新值）', inter1.length >= 3, '中间帧 ' + inter1.length + ' 个：' + inter1.slice(0, 4).map(function (x) { return x[1]; }).join(' '));
  ok('插值单调不回落', mono, n1.slice(0, 8).join(' '));
  ok('终值精确落回文本模板', last1[1] === '240.0', last1[1]);
  ok('插值时长 ≈220ms', tReach >= 100 && tReach <= 360, '首次到达终值 @' + tReach + 'ms');
  let upHit = false, tickHit = false, redHit = false, bgBad = '';
  for (let k = 0; k < up1.length; k++) {
    const f = up1[k];
    if (f[2].indexOf('pxd-up') >= 0) { upHit = true; if (f[3] !== neutral.color) redHit = true; }
    if (f[2].indexOf('pxd-tick') >= 0) tickHit = true;
    if (f[4] !== 'rgba(0, 0, 0, 0)') { bgBad = f[4]; break; }
  }
  ok('期间出现 .pxd-up', upHit, upHit ? 'hit' : '(无)');
  ok('期间出现 .pxd-tick（下划线脉冲）', tickHit, tickHit ? 'hit' : '(无)');
  ok('方向色确实染上了颜色', redHit, 'neutral=' + neutral.color);
  ok('全程背景透明（无整块闪）', bgBad === '', bgBad);
  ok('200ms 后方向色褪回中性', last1[2].indexOf('pxd-up') < 0 && last1[3] === neutral.color, last1[2] + ' | ' + last1[3]);

  /* ── 4. 向下：240.0 → 80.0 ── */
  const dn = await sampleProbe(`BakerPrice.setText(el,'80.0');`, 420);
  const nd = nums(dn);
  const lastD = dn[dn.length - 1];
  ok('下跌用 .pxd-down', dn.some(x => /pxd-down/.test(x[2])));
  ok('下跌终值 80.0', lastD[1] === '80.0', lastD[1]);
  ok('下跌也是插值而非跳变', nd.filter((v) => v < 240 && v > 80).length >= 3, nd.slice(0, 5).join(' '));
  ok('下跌 200ms 后同样褪回', !/pxd-down/.test(lastD[2]), lastD[2]);

  /* ── 5. 同向连续更新：取最新目标，不残留旧动画 ── */
  await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    window.__pmC=[]; var t0=performance.now();
    BakerPrice.setText(el,'300.0');
    setTimeout(function(){ BakerPrice.setText(el,'40.0'); }, 80);
    function loop(){
      window.__pmC.push([Math.round(performance.now()-t0), el.textContent, el.className, BakerPrice.busy()]);
      if(performance.now()-t0 < 700) requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  })()`);
  await sleep(900);
  const chase = await ev('window.__pmC');
  const lastC = chase[chase.length - 1];
  const peak = Math.max.apply(null, nums(chase));
  ok('连续更新取最新目标（终值 40.0）', lastC[1] === '40.0', lastC[1]);
  ok('旧目标被就地作废（未跑到 300）', peak < 300, '峰值 ' + peak);
  ok('动画结束后 busy() 归位', lastC[3] === false, lastC[3]);
  const still = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    return {text:el.textContent, busy:BakerPrice.busy(), dir:BakerPrice.stats().dir};
  })()`);
  ok('之后数值稳定不再动', still.text === '40.0' && still.busy === false, JSON.stringify(still));

  /* ── 6. 值没变：一个字节都不写 ── */
  const same = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    var mo=new MutationObserver(function(rs){ window.__pmAttr=(window.__pmAttr||0)+rs.length; });
    mo.observe(el,{attributes:true,attributeFilter:['class','style']});
    window.__pmAttr=0;
    var u0=BakerPrice.stats().updates;
    BakerPrice.setText(el,'40.0');
    return {u0:u0, attr0:window.__pmAttr};
  })()`);
  await sleep(320);
  const sameAfter = await ev(`(function(){
    return {attr:window.__pmAttr||0, upd:BakerPrice.stats().updates, text:document.getElementById('pxd-probe').textContent};
  })()`);
  ok('同值再送一次：不产生属性变更', sameAfter.attr === 0, 'attr 变更 ' + sameAfter.attr + ' 次');
  ok('同值再送一次：updates 不增长', sameAfter.upd === same.u0, same.u0 + ' -> ' + sameAfter.upd);

  /* ── 7. 无自激扫描（旧版 2s 轮询 + 写回 observer 是 60ms 一轮） ── */
  const s0 = await ev('BakerPrice.stats().scans');
  await sleep(2000);
  const s1 = await ev('BakerPrice.stats().scans');
  ok('空闲 2s 的扫描次数受控（<= 12）', (s1 - s0) <= 12, '2s 内 ' + (s1 - s0) + ' 次');

  /* ── 8. 降级：页面隐藏 / reduced-motion / 动效冻结 ── */
  const hid = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
    BakerPrice.setText(el,'55.0');
    var out={text:el.textContent, busy:BakerPrice.busy(), cls:el.className, hidden:document.hidden};
    delete document.hidden;
    BakerPrice.scan();
    return out;
  })()`);
  ok('页面隐藏：直接跳变、不排队动画', hid.text === '55.0' && hid.busy === false, hid.text + ' | busy=' + hid.busy);

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(120);
  const red = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    var before=el.textContent;
    BakerPrice.setText(el,'90.0');
    return {before:before, text:el.textContent, cls:el.className, busy:BakerPrice.busy(),
            reduced:BakerPrice.stats().reduced, mq:matchMedia('(prefers-reduced-motion: reduce)').matches};
  })()`);
  ok('reduced-motion：值直接跳变', red.mq === true && red.text === '90.0' && red.busy === false,
    red.before + ' -> ' + red.text + ' | reduced=' + red.reduced);
  ok('reduced-motion：不出插值动画类', !/pxd-tick/.test(red.cls), red.cls);
  await send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(120);

  const mot = await ev(`(function(){
    var el=document.getElementById('pxd-probe');
    BakerFX.setMotion(false);
    var off=document.body.classList.contains('tbx-motion-off');
    BakerPrice.setText(el,'125.0');
    var out={off:off, text:el.textContent, cls:el.className, busy:BakerPrice.busy(), motionOff:BakerPrice.stats().motionOff};
    BakerFX.setMotion(true);
    return out;
  })()`);
  ok('动效冻结（三档关）：值直接跳变', mot.off === true && mot.motionOff === true && mot.text === '125.0' && mot.busy === false,
    JSON.stringify(mot));

  /* ── 9. CSS 资产与旧动效失效 ── */
  const css = await ev(`(function(){
    var link=document.querySelector('link[href="fx-price.css"]');
    var rules={dir:false,red:false,kill:false,tick:false,legacy:false,dump:[]};
    function scan(sheets){
      for(var i=0;i<sheets.length;i++){
        var sh=sheets[i]; var rs;
        try{ rs=sh.cssRules; }catch(e){ continue; }
        if(!rs) continue;
        for(var j=0;j<rs.length;j++){
          var t=rs[j].cssText||'';
          if(t.indexOf('pxd-dir-up')>=0) rules.dir=true;
          if(t.indexOf('pxd-tick')>=0) rules.tick=true;
          if(t.indexOf('prefers-reduced-motion')>=0) rules.red=true;
          if(t.indexOf('tbx-rate-flash')>=0) rules.legacy=true;
          if(t.indexOf('tbx-flash')>=0 && t.indexOf('animation: none')>=0) rules.kill=true;
          if(t.indexOf('tbx-flash')>=0 && rules.dump.length<4) rules.dump.push(t.slice(0,140));
          if(rs[j].cssRules) scan([rs[j]]);
        }
      }
    }
    scan(document.styleSheets);
    var r=document.getElementById('tbx-rate');
    r.classList.add('tbx-flash');
    var anim=getComputedStyle(r).animationName;
    var bg=getComputedStyle(r).backgroundColor;
    r.classList.remove('tbx-flash');
    return {link:!!link, rules:rules, anim:anim, bg:bg,
            html:document.documentElement.outerHTML.indexOf('pxd-')>=0};
  })()`);
  ok('app.html 已引入 fx-price.css', css.link === true);
  ok('fx-price.css 定义了方向色带/脉冲/reduced 规则', css.rules.dir && css.rules.tick && css.rules.red, JSON.stringify(css.rules));
  ok('旧 @keyframes tbx-rate-flash 仍在样式表里（对照项）', css.rules.legacy === true);
  ok('旧 .tbx-flash 动画已停用（computed animationName=none）', css.anim === 'none' || css.anim === '',
     'animationName=' + css.anim + ' killRule=' + css.rules.kill + ' dump=' + JSON.stringify(css.rules.dump));
  ok('html 中出现 pxd- 前缀', css.html === true);

  /* ── 10. 前后对比：「旧效果」是给对照图用的，只此一次、拍完即删 ── */
  await ev(`(function(){
    var st=document.createElement('style'); st.id='pm-legacy';
    st.textContent='#pxd-legacy{animation:tbx-rate-flash 620ms ease-out 1 !important}';
    document.head.appendChild(st);
    var d=document.createElement('div');
    d.id='pxd-legacy'; d.className='tbx-board__n tbx-flash'; d.textContent='128.4';
    d.style.cssText='position:fixed;left:14px;bottom:46px;z-index:9;color:#e8c04a;font:600 30px/1 ui-monospace,monospace';
    document.body.appendChild(d);
  })()`);
  await sleep(90);
  await shot('00-before-legacy-flash.png', 0);
  await ev(`(function(){
    var s=document.getElementById('pm-legacy'); if(s) s.remove();
    var d=document.getElementById('pxd-legacy'); if(d) d.remove();
    BakerPrice.scan();
  })()`);
  await sleep(200);
  await shot('01-price-neutral.png', 120);

  /* ── 11. 真实链路：BakerFX.setQuote 也走插值（260ms 内不被 sync 覆写） ── */
  const real0 = await ev(`(document.getElementById('tbx-rate')||{}).textContent||''`);
  await ev(`(function(){
    var el=document.getElementById('tbx-rate');
    window.__pmR=[]; var t0=performance.now();
    BakerFX.setQuote('1234.5','up',{change:1.23,close:1200});
    function loop(){
      window.__pmR.push([Math.round(performance.now()-t0), el.textContent, el.className]);
      if(performance.now()-t0<260) requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  })()`);
  await sleep(60);
  await shot('02-price-change.png', 0);
  await sleep(320);
  await shot('03-price-settled.png', 40);
  const real = await ev('window.__pmR');
  const nR = nums(real);
  const v0 = parseFloat(String(real0).replace(/[^0-9.\-]/g, ''));
  ok('真实链路 setQuote 也是插值（有中间值）',
    real.filter((x, i) => nR[i] > Math.min(v0, 1234.5) + 0.05 && nR[i] < Math.max(v0, 1234.5) - 0.05).length >= 2,
    real0 + ' -> ' + (nR.slice(0, 6).join(' ')) + ' ... ' + (real[real.length - 1] || [])[1]);
  ok('真实链路带方向色 .pxd-up', real.some(x => /pxd-up/.test(x[2])));
  await sleep(600);
  await shot('04-after-turn.png');

  /* ── 12. F4 回归（19.18.1）：跳帧后末值必须落在目标 ── */
  await ev(`(function(){ var el=document.getElementById('pxd-probe'); BakerPrice.setText(el,'88.50'); })()`);
  await sleep(420);
  const jank = await ev(`(new Promise(function(res){
    var el=document.getElementById('pxd-probe');
    BakerPrice.setText(el,'101.23');
    var seen=[];
    function step(){
      seen.push(el.textContent);
      if(seen.length<2){ requestAnimationFrame(step); return; }
      var t=performance.now(); while(performance.now()-t<260){}   /* 卡掉剩下的插值帧 */
      res({seen:seen.slice(0,4), during:el.textContent});
    }
    requestAnimationFrame(step);
  }))`);
  await sleep(360);
  const jankEnd = await ev(`(function(){var el=document.getElementById('pxd-probe');return {text:el.textContent,busy:BakerPrice.busy()};})()`);
  ok('F4 回归：跳帧后末值落在目标 101.23', jankEnd.text === '101.23' && jankEnd.busy === false,
    JSON.stringify({ seen: jank.seen, during: jank.during, end: jankEnd }));

  const err = errors.filter(e => !/favicon|NotAllowedError|service worker|Failed to load resource/i.test(e));
  ok('无 JS 运行时错误', err.length === 0, err.slice(0, 2).join(' | '));

  console.log('\n' + (fail ? 'FAILED ' + fail + ' 项' : 'ALL OK') + ' (' + (pass + fail) + ' checks)');
  try { proc.kill(); } catch (e) { }
  cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x 崩溃: ' + (e && e.message)); cleanup(); process.exit(1); });

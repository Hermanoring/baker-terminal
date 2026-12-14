/* v19.19 设置中心验收（Edge headless + CDP，复用 test/termui.js 的骨架，不需要 SSE）
 * 用法：node test/settings.js   （脚本自己拉起 8848 静态服务；端口已占用则复用）
 * 覆盖：⚙ 注入、自绘模态框、125% 缩放、省电档、音量 40 + 刷新持久化、关闭按钮、Esc、无 JS 报错。
 */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

/* CDP 探活走核心 http：Node 24 的 undici fetch 在「响应后立即 FIN」时会随机抛 ERR_ASSERTION */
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
const PY_LIST = [
  'C:\\Users\\88628\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe',
  'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe'
];
const WEB_PORT = 8848;
const CDP_PORT = 9361;
const BASE = 'http://127.0.0.1:' + WEB_PORT + '/app.html';
const WEBROOT = path.join(__dirname, '..', 'web');
const PROFILE = path.join(os.tmpdir(), 'baker-settings-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (!cond) { fail++; console.log('  x ' + name + (extra !== undefined ? '  -> ' + String(extra).slice(0, 200) : '')); }
  else { pass++; console.log('  ok ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 140) : '')); }
}

let srv = null, proc = null, ws = null;
function cleanup() {
  try { if (ws && ws.readyState === 1) ws.close(); } catch (e) { }
  try { if (proc) proc.kill(); } catch (e) { }
  try { if (srv) srv.kill(); } catch (e) { }
}

(async function main() {
  /* ── 静态服务 8848 ───────────────────────────────────── */
  let up = false;
  try { const r = await httpGet(BASE); up = r.ok; } catch (e) { }
  if (!up) {
    const py = PY_LIST.find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
    if (!py) { console.log('x 找不到 python（静态服务起不来）'); process.exit(1); }
    srv = spawn(py, ['-m', 'http.server', String(WEB_PORT), '--bind', '127.0.0.1', '--directory', WEBROOT], { stdio: 'ignore' });
    for (let i = 0; i < 60; i++) {
      try { const r = await httpGet(BASE); if (r.ok) { up = true; break; } } catch (e) { }
      await sleep(150);
    }
  }
  ok('静态服务 8848 可用（' + WEBROOT + '）', up);
  if (!up) { cleanup(); process.exit(1); }

  /* ── Edge headless ───────────────────────────────────── */
  if (!fs.existsSync(EDGE)) { console.log('x 找不到 Edge: ' + EDGE); cleanup(); process.exit(1); }
  proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--hide-scrollbars', '--window-size=1440,900',
    '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let ver = null;
  for (let i = 0; i < 80; i++) {
    try { ver = JSON.parse((await httpGet('http://127.0.0.1:' + CDP_PORT + '/json/version')).text); break; }
    catch (e) { await sleep(250); }
  }
  if (!ver) { console.log('x Edge DevTools 未就绪'); cleanup(); process.exit(1); }

  const targets = JSON.parse((await httpGet('http://127.0.0.1:' + CDP_PORT + '/json/list')).text);
  const page = targets.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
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
  async function waitFor(expression, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) {
      try { if (await ev(expression)) return true; } catch (e) { }
      await sleep(150);
    }
    return false;
  }
  const BTN = "!!document.getElementById('btn-settings')";
  const OPEN = "(function(){var m=document.getElementById('bset');return !!m&&!m.classList.contains('hide')&&m.offsetHeight>0})()";
  const CLOSED = "(function(){var m=document.getElementById('bset');return !m||m.classList.contains('hide')||getComputedStyle(m).display==='none'})()";

  await send('Page.enable');
  await send('Runtime.enable');

  /* ── 1. 载入 + ⚙ 注入 ────────────────────────────────── */
  await send('Page.navigate', { url: BASE + '?v=1919' });
  ok('终端页启动，⚙ 注入到顶栏', await waitFor(BTN, 30000));
  if (fail) { console.log('\nFAILED ' + fail + ' checks（页面没起来，后续跳过）'); cleanup(); process.exit(1); }

  /* 清掉上一次残留，重载出干净基线 */
  await ev("(function(){try{localStorage.removeItem('baker.settings.v1')}catch(e){};return 1})()");
  await send('Page.reload');
  ok('刷新后 ⚙ 仍在', await waitFor(BTN, 20000));
  await sleep(500);

  const btn = await ev(`(function(){
    var b=document.getElementById('btn-settings');
    if(!b) return null;
    return {tag:b.tagName, cls:b.className, inTop:!!b.closest('.topbtns'),
            txt:(b.textContent||'').trim(), aria:b.getAttribute('aria-label')};
  })()`);
  ok('⚙ 是 .tb 按钮且在 .topbtns 内', !!btn && /\btb\b/.test(btn.cls) && btn.inTop === true && btn.txt === '⚙', JSON.stringify(btn));

  /* ── 2. 打开自绘模态框 ───────────────────────────────── */
  await ev("document.getElementById('btn-settings').click()");
  ok('点 ⚙ 弹出设置模态框', await waitFor(OPEN, 5000));

  const modal = await ev(`(function(){
    var m=document.getElementById('bset'); if(!m) return null;
    var p=m.querySelector('.bset__panel'); var r=p?p.getBoundingClientRect():{width:0,height:0};
    return {title:(m.querySelector('#bset-title')||{}).textContent||'',
            ver:(m.querySelector('#bset-ver')||{}).textContent||'',
            secs:m.querySelectorAll('.bset__sec').length,
            w:Math.round(r.width), h:Math.round(r.height),
            tag:p?p.getAttribute('role'):''};
  })()`);
  ok('自绘面板（非 alert）：尺寸/标题/role', !!modal && modal.w > 400 && modal.h > 300 &&
    modal.title.indexOf('设置中心') >= 0 && modal.tag === 'dialog', JSON.stringify(modal && { w: modal.w, h: modal.h, title: modal.title }));
  ok('五个分组：显示/窗口/画面/声音/关于', !!modal && modal.secs === 5, modal && modal.secs);
  ok('版本号从 sw.js 读出（v19.x）', !!modal && /^v19\.\d+\.\d+$/.test(modal.ver), modal && modal.ver);

  /* ── 3. 显示：125% 缩放立即生效 ──────────────────────── */
  await ev(`(function(){var b=document.querySelector('#bset [data-scale="125"]'); if(b) b.click(); return 1})()`);
  const zoom = await ev("document.documentElement.style.zoom");
  ok('点 125% → documentElement.style.zoom === 1.25', zoom === '1.25', JSON.stringify(zoom));

  /* ── 4. 画面效果：省电档 ─────────────────────────────── */
  await ev(`(function(){var b=document.querySelector('#bset [data-fx="low"]'); if(b) b.click(); return 1})()`);
  const fx = await ev(`(function(){
    var b=document.body, rain=document.querySelector('.tbx-fx-rain');
    return {low:b.classList.contains('fx-low'), med:b.classList.contains('fx-med'), high:b.classList.contains('fx-high'),
            rain: rain ? getComputedStyle(rain).display : 'absent'};
  })()`);
  ok('点「省电」→ body.fx-low 且高/均衡已移除', fx.low === true && fx.med === false && fx.high === false, JSON.stringify(fx));
  ok('省电档关掉雨幕层（display:none）', fx.rain === 'none' || fx.rain === 'absent', fx.rain);

  /* ── 5. 声音：滑到 40 ────────────────────────────────── */
  const vol = await ev(`(function(){
    var el=document.getElementById('bset-vol'); if(!el) return null;
    el.value='40';
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
    var api=window.BAKER_SETTINGS||{};
    var stored=null; try{stored=JSON.parse(localStorage.getItem('baker.settings.v1')).volume}catch(e){stored='ERR'}
    return {api:api.volume, muted:api.muted, fx:api.fx, scale:api.scale, desktop:api.desktop,
            label:(document.getElementById('bset-volv')||{}).textContent, stored:stored};
  })()`);
  ok('滑到 40 → window.BAKER_SETTINGS.volume === 40', !!vol && vol.api === 40, JSON.stringify(vol));
  ok('40 已写进 localStorage[baker.settings.v1]', !!vol && vol.stored === 40, vol && vol.stored);
  ok('BAKER_SETTINGS 同时带 fx/scale/desktop 字段', !!vol && vol.fx === 'low' && vol.scale === 125 && vol.desktop === false,
    JSON.stringify(vol && { fx: vol.fx, scale: vol.scale, desktop: vol.desktop }));

  /* 试听 / 静音：不允许抛错 */
  const snd = await ev(`(function(){
    var b=document.getElementById('bset-beep'); if(b) b.click();
    var m=document.getElementById('bset-mute');
    var before=(window.BAKER_SETTINGS||{}).muted;
    if(m) m.click(); var muted=(window.BAKER_SETTINGS||{}).muted;
    if(m) m.click(); var after=(window.BAKER_SETTINGS||{}).muted;
    return {before:before, muted:muted, after:after};
  })()`);
  ok('试听 + 静音开关可用且来回可逆', !!snd && snd.muted === true && snd.after === false, JSON.stringify(snd));

  /* 浏览器降级：分辨率按钮置灰 */
  const deg = await ev(`(function(){
    var r=document.querySelector('#bset [data-res="1280x720"]');
    return {shell:typeof window.bakerShell, disabled:!!(r&&r.disabled),
            hint:(document.getElementById('bset-res-hint')||{}).textContent||''};
  })()`);
  ok('浏览器版优雅降级：无 bakerShell、分辨率置灰并提示', deg.shell === 'undefined' && deg.disabled === true && /仅桌面版/.test(deg.hint),
    JSON.stringify(deg).slice(0, 150));

  /* ── 6. 关闭 ─────────────────────────────────────────── */
  await ev("(function(){var x=document.querySelector('#bset .bset__x'); if(x) x.click(); return 1})()");
  ok('右上 × 关闭模态框', await waitFor(CLOSED, 4000));

  /* Esc 也能关 */
  await ev("document.getElementById('btn-settings').click()");
  await waitFor(OPEN, 4000);
  await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  ok('Esc 关闭模态框', await waitFor(CLOSED, 4000));

  /* ── 7. 刷新后持久化 ─────────────────────────────────── */
  await send('Page.reload');
  ok('刷新后 ⚙ 仍在', await waitFor(BTN, 20000));
  await sleep(600);
  const after = await ev(`(function(){
    var s=window.BAKER_SETTINGS||{};
    return {vol:s.volume, fx:s.fx, scale:s.scale, zoom:document.documentElement.style.zoom,
            low:document.body.classList.contains('fx-low')};
  })()`);
  ok('刷新后音量仍是 40（持久化生效）', after.vol === 40, JSON.stringify(after));
  ok('刷新后缩放/效果档恢复：1.25 + fx-low', after.zoom === '1.25' && after.low === true && after.fx === 'low' && after.scale === 125,
    JSON.stringify(after));

  /* 重开面板回显 */
  await ev("document.getElementById('btn-settings').click()");
  ok('重开面板成功', await waitFor(OPEN, 4000));
  const ui = await ev(`(function(){
    return {v:(document.getElementById('bset-vol')||{}).value,
            on125:!!(document.querySelector('#bset [data-scale="125"]')||{classList:{contains:function(){return false}}}).classList.contains('on'),
            onLow:!!(document.querySelector('#bset [data-fx="low"]')||{classList:{contains:function(){return false}}}).classList.contains('on')};
  })()`);
  ok('面板回显：滑杆 40 / 125% 选中 / 省电选中', ui.v === '40' && ui.on125 === true && ui.onLow === true, JSON.stringify(ui));

  /* 底部关闭 */
  await ev("(function(){var bs=document.querySelectorAll('#bset [data-bset-close]'); var b=bs[bs.length-1]; if(b) b.click(); return 1})()");
  ok('底部「关闭」按钮同样有效', await waitFor(CLOSED, 4000));

  /* ── 8. 桌面壳路径模拟（注入假 bakerShell）───────────────
     浏览器里没有 preload，这里用桩验证「桌面分支」：
     分辨率置灰解除 → setSize(1600,900)；无边框 → setFrame(false)+重启提示；
     立即重启 → relaunch()。真实 Electron 里的同名通道由 main.js 实现。 */
  await ev(`(function(){
    window.__calls = [];
    window.bakerShell = {
      setSize: function(w,h){ window.__calls.push(['setSize',w,h]); return Promise.resolve({ok:true}); },
      setFullscreen: function(on){ window.__calls.push(['setFullscreen',!!on]); return Promise.resolve({ok:true}); },
      setOnTop: function(on){ window.__calls.push(['setOnTop',!!on]); return Promise.resolve({ok:true}); },
      setFrame: function(on){ window.__calls.push(['setFrame',!!on]); return Promise.resolve({ok:true,restart:true}); },
      relaunch: function(){ window.__calls.push(['relaunch']); return Promise.resolve({ok:true}); },
      info: function(){ return Promise.resolve({version:'19.19.0',electron:'33.0.0',platform:'win32',
        frame:true,fullscreen:false,onTop:false,width:1480,height:940}); }
    };
    return 1;
  })()`);
  await ev("document.getElementById('btn-settings').click()");
  ok('注入 bakerShell 后重开面板', await waitFor(OPEN, 4000));
  const desk = await ev(`(function(){
    var r=document.querySelector('#bset [data-res="1600x900"]');
    var fr=document.getElementById('bset-frame');
    return {shell:typeof window.bakerShell, resDisabled:!!(r&&r.disabled), frameDisabled:!!(fr&&fr.disabled)};
  })()`);
  ok('桌面分支：分辨率/边框开关解除置灰', desk.shell === 'object' && desk.resDisabled === false && desk.frameDisabled === false,
    JSON.stringify(desk));

  await ev(`(function(){var r=document.querySelector('#bset [data-res="1600x900"]'); if(r) r.click(); return 1})()`);
  await sleep(200);
  const sizeCall = await ev("(function(){var c=(window.__calls||[]).filter(function(x){return x[0]==='setSize'}); return c.length?c[c.length-1]:null;})()");
  const deskFlag = await ev("!!(window.BAKER_SETTINGS||{}).desktop");
  ok('点 1600×900 → bakerShell.setSize(1600,900)', !!sizeCall && sizeCall[1] === 1600 && sizeCall[2] === 900 && deskFlag === true,
    JSON.stringify({ call: sizeCall, desktop: deskFlag }));

  const fr = await ev(`(function(){
    var sw=document.getElementById('bset-frame');
    var before=sw?sw.getAttribute('aria-checked'):null;
    if(sw) sw.click();
    var row=document.getElementById('bset-restart-row');
    var c=(window.__calls||[]).filter(function(x){return x[0]==='setFrame'});
    return {before:before, after:sw?sw.getAttribute('aria-checked'):null,
            rowOn: row ? !row.classList.contains('hide') : false,
            call: c.length?c[c.length-1]:null};
  })()`);
  ok('无边框开关写回壳（setFrame(false)）并冒出「立即重启」',
    fr.before === 'true' && fr.after === 'false' && fr.rowOn === true && !!fr.call && fr.call[1] === false,
    JSON.stringify(fr));

  const rl = await ev(`(function(){
    var b=document.getElementById('bset-restart'); if(b) b.click();
    return (window.__calls||[]).filter(function(x){return x[0]==='relaunch'}).length;
  })()`);
  ok('「立即重启」按钮走 bakerShell.relaunch()', rl === 1, String(rl));

  /* ── 9. 无 JS 报错 ───────────────────────────────────── */
  const err = errors.filter(e => !/favicon|NotAllowedError|service worker|Failed to load resource|AudioContext was not allowed/i.test(String(e || '')));
  ok('全程无 JS 运行时错误', err.length === 0, err.slice(0, 3).join(' | '));

  const total = pass + fail;
  console.log('\n' + (fail ? 'FAILED ' : 'ALL OK ') + total + ' checks');
  cleanup();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x 崩溃: ' + (e && e.message)); cleanup(); process.exit(1); });

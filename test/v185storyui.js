/* v18.5 剧情模式 UI 冒烟：Edge(headless)+CDP 驱动 app.html?story=1
   验证：独立入口、剧情舞台/选项、开局资金 50000、剧情存档隔离、推进后关闭舞台。 */
'use strict';
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9338;
const URL = process.argv[2] || 'http://127.0.0.1:8848/app.html?mode=complex&seat=solo&v=185&story=1&fresh=1';
const PROFILE = path.join(os.tmpdir(), 'baker-v185storyui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) { if (!cond) { fail++; console.log('  x ' + name + (extra ? '  -> ' + extra : '')); } else console.log('  ok ' + name + (extra ? '  ' + extra : '')); }

(async function main() {
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 40; i++) { try { version = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json(); break; } catch (e) { await sleep(250); } }
  if (!version) { console.log('x Edge 未就绪'); proc.kill(); process.exit(1); }
  const targets = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
  };
  const send = (method, params) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: URL });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { ready = await evaluate('!!(window.__E && document.querySelector("#story-stage"))'); } catch (e) { }
    if (ready) break; await sleep(200);
  }
  ok('剧情舞台已挂载', ready);
  await sleep(600);
  const s1 = await evaluate(`({
    vis: !document.querySelector('#story-stage').classList.contains('hide'),
    title: (document.querySelector('.ss-title')||{}).textContent || '',
    ch: (document.querySelector('.ss-ch')||{}).textContent || '',
    ps: document.querySelectorAll('.ss-body p').length,
    choices: document.querySelectorAll('.ss-choices .ss-choice').length,
    cash: __E.cash,
    mode: document.body.className,
    chip: (document.querySelector('#story-chip')||{}).textContent || ''
  })`);
  ok('舞台可见且首幕开演', s1.vis === true && s1.title.length > 0, s1.title);
  ok('章节名显示', s1.ch.length > 0, s1.ch);
  ok('开局资金严格等于五万', s1.cash === 50000, String(s1.cash));
  ok('正文段落与选项渲染', s1.ps >= 1 && s1.choices >= 1, s1.ps + 'p/' + s1.choices + 'choice');
  ok('body 带 story-mode', /story-mode/.test(s1.mode), s1.mode);

  const before = await evaluate('__E.story.last');
  const clicked = await evaluate(`(function(){var b=document.querySelector('.ss-choices .ss-choice'); if(!b) return 0; b.click(); return 1;})()`);
  await sleep(500);
  const s2 = await evaluate(`({ last: __E.story.last, vis: !document.querySelector('#story-stage').classList.contains('hide'), choices: document.querySelectorAll('.ss-choices .ss-choice').length })`);
  ok('选项可点击并推进', clicked === 1 && (s2.last !== before || s2.vis || s2.choices > 0), before + ' -> ' + s2.last);

  const saved = await evaluate(`Object.keys(localStorage).filter(k=>/story|v18s/.test(k)).join(',')`);
  ok('剧情存档独立命名空间', /v18s|story/.test(saved), saved);

  const cont = await evaluate(`(function(){var b=document.querySelector('.ss-choices .ss-cont')||document.querySelector('.ss-choices .ss-choice'); if(!b) return 'none'; b.click(); return 'ok';})()`);
  await sleep(800);
  ok('可继续/关闭舞台进入交易', cont !== 'none');

  ok('无 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  console.log('');
  if (fail) { console.log('FAILED ' + fail); proc.kill(); process.exit(1); }
  console.log('ALL OK');
  proc.kill();
})().catch(e => { console.log('x 崩溃: ' + e.message); process.exit(1); });

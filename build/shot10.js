// v10 截图 + 交互验证：node shot10.js <url> <out-prefix> [w] [h] [dpr]
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9344;

const url = process.argv[2];
const pre = process.argv[3] || 'C:\\Users\\88628\\AppData\\Local\\Temp\\v10';
const W = +(process.argv[4] || 412), H = +(process.argv[5] || 915), DPR = +(process.argv[6] || 2);

function jget(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--remote-debugging-port=' + PORT,
    '--user-data-dir=C:\\Users\\88628\\AppData\\Local\\Temp\\v10prof',
    '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore', detached: false });
  let ws = null, id = 0, pend = new Map();
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try { const l = await jget('/json/list'); const t = l.find(x => x.type === 'page'); if (t) { ws = t.webSocketDebuggerUrl; break; } } catch (e) { }
  }
  if (!ws) { console.log('no target'); process.exit(1); }
  const WebSocket = global.WebSocket || require('ws');
  const sock = new WebSocket(ws);
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { res, rej });
    sock.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  sock.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
  };
  await new Promise(r => sock.onopen = r);

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36' });

  async function go(u) {
    await send('Page.navigate', { url: u });
    await sleep(2600);
  }
  async function evalJs(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { err: r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || '') };
    return r.result.value;
  }
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const f = pre + '-' + name + '.png';
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    return f;
  }

  await go(url);
  await sleep(900);

  const report = {};
  report.w = await evalJs('innerWidth');
  report.overflow = await evalJs('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  report.turn = await evalJs('(function(){var e=window.__baker;return e? (e.turn+" / "+(e.endless?"∞":e.maxTurn)) : "no engine";})()');
  report.btnIdx = await evalJs('!!document.querySelector(".tb-idx")');
  await shot('a-app');

  // 打开目录
  await evalJs('document.querySelector(".tb-idx").click()');
  await sleep(500);
  report.sheetItems = await evalJs('document.querySelectorAll(".idx-item").length');
  await shot('b-idx');

  // 跳转到 经营·产线
  await evalJs('(function(){var b=[...document.querySelectorAll(".idx-item")].find(x=>x.dataset.k==="m:ops"); if(b) b.click(); return !!b;})()');
  await sleep(1200);
  report.opsJump = await evalJs('(function(){var p=document.querySelector("#pane-market");return p?p.innerText.slice(0,40):"";})()');
  await shot('c-ops');

  // 打开导出
  await evalJs('window.BAKER10.showExport()');
  await sleep(600);
  report.expLen = await evalJs('(document.querySelector("#exp-area")||{}).value ? document.querySelector("#exp-area").value.length : 0');
  await shot('d-export');

  // 关闭 → 打开调试并加钱
  await evalJs('document.querySelector("#modal").classList.add("hide")');
  await evalJs('window.BAKER10.toggleDbg()');
  await sleep(400);
  const before = await evalJs('window.__baker.cash');
  await evalJs('document.querySelector(\'#dbg-panel [data-add="100000"]\').click()');
  await sleep(400);
  const after = await evalJs('window.__baker.cash');
  report.money = before + ' -> ' + after;
  await shot('e-debug');

  // 横屏
  await send('Emulation.setDeviceMetricsOverride', { width: 915, height: 412, deviceScaleFactor: 2, mobile: true });
  await sleep(700);
  report.landscapeOverflow = await evalJs('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  await shot('f-land');

  console.log(JSON.stringify(report, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  setTimeout(() => { try { edge.kill(); } catch (e) { } process.exit(0); }, 400);
})();

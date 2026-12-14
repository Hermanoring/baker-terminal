// 用 CDP 量一下窄屏下谁把页面撑宽了
const http = require('http');
const PORT = 9223;
const URL_TARGET = process.argv[2] || 'http://127.0.0.1:8851/index.html';

function get(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path }, r => {
      let b = ''; r.on('data', d => (b += d)); r.on('end', () => res(JSON.parse(b)));
    }).on('error', rej);
  });
}

(async () => {
  let list = [];
  for (let i = 0; i < 40; i++) {
    try { list = await get('/json/list'); } catch (e) {}
    if (list.some(t => t.type === 'page')) break;
    await new Promise(r => setTimeout(r, 250));
  }
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const waiters = new Map();
  const send = (method, params) => new Promise((res, rej) => {
    const mid = ++id; waiters.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiters.has(m.id)) {
      const w = waiters.get(m.id); waiters.delete(m.id);
      m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result);
    }
  });
  await new Promise(r => ws.addEventListener('open', r));
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL_TARGET });
  await new Promise(r => setTimeout(r, 2500));
  const expr = `(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    document.querySelectorAll('*').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width > vw + 1 || r.right > vw + 1) {
        out.push({ tag: el.tagName, cls: (el.className||'').toString().slice(0,40),
                   w: Math.round(r.width), right: Math.round(r.right) });
      }
    });
    return JSON.stringify({ vw, scrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth, offenders: out.slice(0, 14) }, null, 1);
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(r.result.value);
  ws.close();
  process.exit(0);
})();

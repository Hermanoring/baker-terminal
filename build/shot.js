// CDP 截图：真机尺寸下的页面（可控 deviceScaleFactor / mobile）
const http = require('http');
const fs = require('fs');
const PORT = 9223;
const [, , url, out, wArg, hArg, dprArg] = process.argv;
const W = +(wArg || 412), H = +(hArg || 915), DPR = +(dprArg || 2);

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
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, 3000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('saved', out, fs.statSync(out).size);
  ws.close();
  process.exit(0);
})();

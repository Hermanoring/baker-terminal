// 检验打包后的 Electron 壳里 app.html 是否完整启动（引擎、v9 模块、存档键、图表 canvas）
const PORT = process.argv[2] || 9333;

async function main() {
  let t = null;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const j = await r.json();
      if (j && j.length) { t = j; break; }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!t) { console.log('NO_TARGET'); process.exit(1); }
  const page = t.find((x) => x.type === 'page') || t[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });

  await send('Runtime.enable');
  await send('Page.enable');

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text };
    return r.result && r.result.result && r.result.result.value;
  };

  console.log('lobby.url=' + (await ev('location.href')));
  console.log('lobby.title=' + (await ev('document.title')));

  await send('Page.navigate', { url: 'http://127.0.0.1:47318/app.html?mode=complex&seat=solo' });
  await new Promise((r) => setTimeout(r, 3500));

  const state = await ev(`(function(){
    var E = window.__baker;
    var out = {
      href: location.href,
      hasEngine: !!E,
      turn: E ? E.turn : null,
      mode: E ? E.mode : null,
      complex: E ? !!E.complex : null,
      v8: !!window.BAKER_V8, v9: !!window.BAKER_DATA9,
      hasV9: !!(E && E.fx), hasFunds: !!(E && E.funds), hasOps: !!(E && (E.ops || E.op2)),
      canvas: document.querySelectorAll('canvas').length,
      rows: document.querySelectorAll('.qtable tbody tr').length,
      tabs: document.querySelectorAll('.tabs button').length,
      ls: Object.keys(localStorage).slice(0, 5)
    };
    return out;
  })()`);
  console.log('APP ' + JSON.stringify(state, null, 2));

  // 点一次「经营 · 产线」，确认 v9 区块渲染
  const opsOk = await ev(`(function(){
    var b = document.querySelector('[data-act="mkt"][data-m="ops"]');
    if (!b) return 'no-button';
    b.click();
    var html = document.getElementById('pane-market').innerHTML;
    return { len: html.length, hasOpsBar: /运营控制/.test(html), hasFx: /外汇/.test(html), hasCap: /市场容量|容量/.test(html) };
  })()`);
  console.log('OPS ' + JSON.stringify(opsOk));

  const saveOk = await ev(`(function(){
    try {
      localStorage.setItem('__t', '1');
      var s = window.__baker.serialize();
      localStorage.setItem('baker.auto', s);
      return { ok: true, size: s.length, persisted: localStorage.getItem('__t') === '1' };
    } catch (e) { return { ok: false, err: String(e) }; }
  })()`);
  console.log('SAVE ' + JSON.stringify(saveOk));

  ws.close();
  process.exit(0);
}
main().catch((e) => { console.log('ERR ' + (e && e.stack || e)); process.exit(1); });

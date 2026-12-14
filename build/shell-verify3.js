const PORT = process.argv[2] || 9333;
async function main() {
  let t = null;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); const j = await r.json(); if (j && j.length) { t = j; break; } } catch (e) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const page = t.find((x) => x.type === 'page') || t[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const send = (m, p) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  await send('Runtime.enable'); await send('Page.enable');
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return 'EXC:' + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text);
    return r.result && r.result.result && r.result.result.value;
  };
  await send('Page.navigate', { url: 'http://127.0.0.1:47318/app.html?mode=complex&seat=solo' });
  await new Promise((r) => setTimeout(r, 3500));
  console.log('u8=' + await ev('typeof window.BAKER_UI8'));
  console.log('u9=' + await ev('typeof window.BAKER_UI9'));
  console.log('wrapped=' + await ev('!!(window.BAKER_UI8&&window.BAKER_UI8.opsView&&window.BAKER_UI8.opsView.__v9)'));
  await ev('(function(){var b=document.querySelector(\'[data-act="mkt"][data-m="ops"]\'); if(b) b.click(); return 1;})()');
  await new Promise((r) => setTimeout(r, 1500));
  console.log('v9cards=' + await ev('document.querySelectorAll("#pane-market .v9card").length'));
  console.log('opsbar=' + await ev('!!(document.querySelector("#pane-market .opsview") && /运营控制/.test(document.getElementById("pane-market").innerHTML))'));
  console.log('firstTag=' + await ev('document.getElementById("pane-market").innerHTML.slice(0,160)'));
  ws.close(); process.exit(0);
}
main().catch((e) => { console.log('ERR ' + (e && e.stack || e)); process.exit(1); });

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
    return r.result && r.result.result && r.result.result.value;
  };

  const info = await ev(`(function(){
    return { url: location.href };
  })()`);
  console.log('START ' + JSON.stringify(info));
  await send('Page.navigate', { url: 'http://127.0.0.1:47318/app.html?mode=complex&seat=solo' });
  await new Promise((r) => setTimeout(r, 4000));

  const info2 = await ev(`(function(){
      url: location.href,
      ui9: typeof window.BAKER_UI9,
      ui8: typeof window.BAKER_UI8,
      wrapped: !!(window.BAKER_UI8 && window.BAKER_UI8.opsView && window.BAKER_UI8.opsView.__v9),
      tabs: Array.prototype.map.call(document.querySelectorAll('.mktabs button'), function(b){ return b.getAttribute('data-m') + ':' + (b.className||''); })
    };
  })()`);
  console.log('INFO ' + JSON.stringify(info2, null, 2));

  await ev(`(function(){ var b=document.querySelector('[data-act="mkt"][data-m="ops"]'); if(b) b.click(); return 1; })()`);
  await new Promise((r) => setTimeout(r, 1200));
  const pane = await ev(`(function(){
    var h = document.getElementById('pane-market').textContent.replace(/\\s+/g,' ').slice(0, 420);
    var E = window.__baker;
    return { head: h, fx: !!(E && E.fx), funds: !!(E && E.funds), chains: !!(E && E.chain) };
  })()`);
  console.log('PANE ' + JSON.stringify(pane, null, 2));

  await ev(`(function(){ var b=document.querySelector('[data-act="mkt"][data-m="fund"]'); if(b) b.click(); return 1; })()`);
  await new Promise((r) => setTimeout(r, 900));
  const fund = await ev(`(function(){ var h=document.getElementById('pane-market').textContent.replace(/\\s+/g,' ').slice(0,200); return h; })()`);
  console.log('FUND ' + fund);

  ws.close(); process.exit(0);
}
main().catch((e) => { console.log('ERR ' + (e && e.stack || e)); process.exit(1); });


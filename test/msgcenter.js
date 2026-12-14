/* ============================================================
 * BAKER TERMINAL · v19.19 消息中心 smoke test
 * 用 Edge headless + CDP 打开 app.html?v=1919，逐项断言消息中心。
 *
 * 用法：node test/msgcenter.js
 * 可选：SHOT=<png 路径> 结束时截图；BAKER_PORT / BAKER_CDP_PORT 覆盖端口。
 * 依赖：本机 Edge、Python 3（静态服务）、Node >= 22（内置 WebSocket）。
 * ============================================================ */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const WEB = path.resolve(__dirname, '..', 'web');
const PORT = Number(process.env.BAKER_PORT || 8848);
const APP = 'http://127.0.0.1:' + PORT + '/app.html?v=1919';
const SHOT = process.env.SHOT || '';
const CDP_PORT = Number(process.env.BAKER_CDP_PORT || (9400 + Math.floor(Math.random() * 400)));

function firstExist(list) {
  for (const p of list) { try { if (fs.existsSync(p)) return p; } catch (e) { } }
  return '';
}

const EDGE = firstExist([
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
]);
const PY = firstExist([
  'C:\\Users\\88628\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe',
  'D:\\DSH\\resources\\runtime\\primary-runtime\\dependencies\\python\\python.exe'
]) || 'python';

const NOISE = /favicon|manifest|service.?worker|\/sw\.js|Failed to load resource|net::ERR|PWA/i;
const PANEL_VISIBLE = `(function(){var p=document.getElementById('mc-panel');if(!p)return false;var cs=getComputedStyle(p);if(cs.display==='none'||cs.visibility==='hidden')return false;var r=p.getBoundingClientRect();return r.width>0&&r.height>0;})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpGet(url, timeout) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    let req;
    try {
      req = http.get(url, { headers: { Connection: 'close' }, timeout: timeout || 1500 }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { body += d; });
        res.on('end', () => finish({ status: res.statusCode, body }));
        res.on('error', () => finish({ status: 0, body: '' }));
      });
    } catch (e) { finish({ status: 0, body: '' }); return; }
    req.on('timeout', () => { try { req.destroy(); } catch (e) { } finish({ status: 0, body: '' }); });
    req.on('error', () => finish({ status: 0, body: '' }));
  });
}

async function waitGet(url, timeout) {
  const t0 = Date.now();
  while (Date.now() - t0 < (timeout || 12000)) {
    const r = await httpGet(url, 1200);
    if (r.status === 200) {
      try { return JSON.parse(r.body); } catch (e) { return r.body; }
    }
    await sleep(150);
  }
  return null;
}

function killTree(pid) {
  if (!pid) return;
  try { spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { }
}

/* ---------------- 极简 CDP 客户端（Node 内置 WebSocket） ---------------- */
class Cdp {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP websocket 连接失败')); });
      ws.addEventListener('message', (ev) => {
        let msg;
        try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch (e) { return; }
        if (msg.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else p.resolve(msg.result || {});
        } else if (msg.method) {
          this.events.push(msg);
        }
      });
    });
  }
  send(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.ws.send(JSON.stringify({ id, method, params: params || {} })); }
      catch (e) { this.pending.delete(id); reject(e); }
    });
  }
  close() { try { this.ws.close(); } catch (e) { } }
}

async function main() {
  const log = [];
  const failures = [];
  let total = 0;

  const check = (name, cond, detail) => {
    total++;
    if (cond) log.push('  \u2714 ' + String(total).padStart(2, '0') + ' ' + name);
    else {
      failures.push({ name, detail });
      log.push('  \u2718 ' + String(total).padStart(2, '0') + ' ' + name + (detail ? '   [' + detail + ']' : ''));
    }
  };

  if (!EDGE) { console.error('找不到 Edge / Chrome 可执行文件'); process.exit(2); }

  /* ── 1. 静态服务（8848 已在跑则复用，否则自起） ── */
  let server = null;
  let probe = await httpGet('http://127.0.0.1:' + PORT + '/app.html');
  if (probe.status !== 200) {
    server = spawn(PY, ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', WEB],
      { cwd: WEB, stdio: 'ignore', windowsHide: true });
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      probe = await httpGet('http://127.0.0.1:' + PORT + '/app.html');
      if (probe.status === 200) break;
      await sleep(200);
    }
  }
  check('静态服务 127.0.0.1:' + PORT + ' 可访问 app.html', probe.status === 200, 'status=' + probe.status);
  if (probe.status !== 200) {
    if (server) killTree(server.pid);
    console.log(log.join('\n'));
    console.log('\nFAILED (服务未就绪)');
    process.exit(1);
  }

  /* ── 2. Edge headless ── */
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'baker-mc-'));
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--no-default-browser-check', '--disable-background-networking', '--disable-sync',
    '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--window-size=1440,1000', 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  let cdp = null;
  let cleanDone = false;
  const cleanup = async () => {
    if (cleanDone) return;
    cleanDone = true;
    if (cdp) cdp.close();
    killTree(edge.pid);
    if (server) killTree(server.pid);
    await sleep(700);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { }
  };

  try {
    const version = await waitGet('http://127.0.0.1:' + CDP_PORT + '/json/version', 15000);
    if (!version) throw new Error('Edge 调试端口未就绪（' + CDP_PORT + '）');
    const tabs = await waitGet('http://127.0.0.1:' + CDP_PORT + '/json/list', 5000);
    const page = Array.isArray(tabs) ? tabs.find((t) => t.type === 'page') : null;
    if (!page || !page.webSocketDebuggerUrl) throw new Error('没有可用的 page target');

    cdp = new Cdp(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Log.enable');

    const ev = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true, userGesture: true
      });
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        throw new Error((d.exception && d.exception.description) || d.text || '页面执行异常');
      }
      return r.result ? r.result.value : undefined;
    };

    const waitUntil = async (expr, label, timeout) => {
      const t0 = Date.now();
      let last = '';
      while (Date.now() - t0 < (timeout || 12000)) {
        try { if (await ev(expr)) return true; } catch (e) { last = e.message; }
        await sleep(120);
      }
      throw new Error('等待超时：' + label + (last ? '（' + last + '）' : ''));
    };

    const readyExpr = `!!(window.__E && window.__E.news && window.BAKER_ALERTS && window.BAKER_ALERTS.ready && document.getElementById('btn-msg') && document.getElementById('mc-panel'))`;

    await cdp.send('Page.navigate', { url: APP });
    await waitUntil(readyExpr, 'app.html 启动与消息中心挂载', 20000);

    /* ── 3. 结构 / 定位 / 角标 ── */
    check('#btn-msg 注入到顶部栏 .topbtns',
      await ev(`!!(document.getElementById('btn-msg') && document.querySelector('#top .topbtns') && document.querySelector('#top .topbtns').contains(document.getElementById('btn-msg')))`));
    check('#btn-msg 带未读角标节点', await ev(`!!document.querySelector('#btn-msg .mc-badge')`));

    await ev(`document.getElementById('btn-msg').click(); 1`);
    await sleep(150);
    check('点击 #btn-msg 后面板可见', await ev(PANEL_VISIBLE));
    check('面板标题为「消息中心」', await ev(`(function(){var t=document.querySelector('#mc-panel .mc-title');return !!(t && t.textContent.replace(/\\s/g,'')==='消息中心');})()`));
    check('面板含 5 个筛选 tabs',
      await ev(`document.querySelectorAll('#mc-panel [data-mc-tab]').length===5`));

    const geo = await ev(`(function(){var p=document.getElementById('mc-panel');var cs=getComputedStyle(p);var r=p.getBoundingClientRect();return {pos:cs.position,top:r.top,right:window.innerWidth-r.right,w:r.width,mh:cs.maxHeight,ov:cs.overflowY};})()`);
    check('面板 position:fixed; top:46px; right:14px; width:520px',
      geo && geo.pos === 'fixed' && Math.abs(geo.top - 46) < 1 && Math.abs(geo.right - 14) < 1 && Math.abs(geo.w - 520) < 1,
      JSON.stringify(geo));
    check('面板 max-height 受限且可滚动',
      geo && geo.mh !== 'none' && (geo.ov === 'auto' || geo.ov === 'scroll'), JSON.stringify(geo));

    check('头部未读计数与状态一致', await ev(`(function(){var n=document.getElementById('mc-unread');var v=window.BAKER_ALERTS.unread;return !!n && n.textContent===String(v>99?'99+':v);})()`));

    /* ── 4. 关注编辑 ── */
    check('bakerWatchAdd("TSE.GLD") 返回 true 且进入 watch',
      await ev(`(function(){var r=window.bakerWatchAdd('TSE.GLD');return !!(r && window.BAKER_ALERTS.watch.indexOf('TSE.GLD')>=0);})()`));
    check('关注 chip 出现',
      await ev(`!!document.querySelector('#mc-watch .mc-chip[data-mc-code="TSE.GLD"]')`));
    await sleep(900);
    check('关注 chip 显示现价与涨跌', await ev(`(function(){var c=document.querySelector('#mc-watch .mc-chip[data-mc-code="TSE.GLD"]');if(!c)return false;var px=c.querySelector('.mc-px'),pc=c.querySelector('.mc-pct');return !!(px&&pc&&px.textContent!=='—'&&/^[+-]\\d/.test(pc.textContent));})()`));
    check('bakerWatchToggle("TSE.GLD") 移除关注',
      await ev(`(function(){window.bakerWatchToggle('TSE.GLD');return window.BAKER_ALERTS.watch.indexOf('TSE.GLD')<0 && !document.querySelector('#mc-watch .mc-chip[data-mc-code="TSE.GLD"]');})()`));

    check('select + ＋ 可加入关注',
      await ev(`(function(){var s=document.getElementById('mc-pick');var opt=null;for(var i=0;i<s.options.length;i++){if(!s.options[i].disabled&&s.options[i].value){opt=s.options[i];break;}}if(!opt)return false;s.value=opt.value;document.getElementById('mc-add').click();var ok=window.BAKER_ALERTS.watch.indexOf(opt.value)>=0;window.bakerWatchDrop(opt.value);return ok;})()`));

    /* ── 5. 消息 / 搜索 / tabs ── */
    await ev(`bakerAlert('info','测试消息-A'); bakerAlert('news','测试消息-B'); bakerAlert('margin','测试消息-C'); 1`);
    await sleep(120);
    check('bakerAlert 入列并累加未读',
      await ev(`(function(){var v=window.BAKER_ALERTS.unread;var b=document.querySelector('#btn-msg .mc-badge');return v>=3 && b && !b.classList.contains('mc-hide') && b.textContent===String(v);})()`));
    check('消息行按 feed 渲染', await ev(`document.querySelectorAll('#mc-list .mc-item').length>=3`));

    await ev(`(function(){var q=document.getElementById('mc-q');q.value='不存在的词';q.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(120);
    check('搜索「不存在的词」后列表为空',
      await ev(`document.querySelectorAll('#mc-list .mc-item').length===0 && !!document.querySelector('#mc-list .mc-empty')`));

    await ev(`(function(){var q=document.getElementById('mc-q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(120);
    check('清空搜索后列表恢复', await ev(`document.querySelectorAll('#mc-list .mc-item').length>=3`));

    const clickTab = async (k) => {
      await ev(`(function(){var b=document.querySelector('#mc-panel [data-mc-tab="${k}"]');b.click();return b.classList.contains('mc-on');})()`);
      await sleep(100);
      return await ev(`!!(document.querySelector('#mc-panel [data-mc-tab="${k}"].mc-on') && document.getElementById('mc-panel').style.display!=='none')`);
    };
    check('切换 tab「关注」正常', await clickTab('watch'));
    check('切换 tab「风险」正常', await clickTab('risk'));
    check('切换 tab「情报」正常', await clickTab('intel'));
    check('切换回「全部」正常', await clickTab('all'));

    /* ── 6. 开合：Esc / API / 外点 / 置顶 ── */
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})); 1`);
    await sleep(120);
    check('Esc 关闭面板', !(await ev(PANEL_VISIBLE)));

    check('bakerMsgOpen(true) 打开面板',
      await ev(`(function(){var r=window.bakerMsgOpen(true);return r===true && getComputedStyle(document.getElementById('mc-panel')).display!=='none';})()`));
    check('bakerMsgOpen(false) 关闭面板',
      await ev(`(function(){var r=window.bakerMsgOpen(false);return r===false && getComputedStyle(document.getElementById('mc-panel')).display==='none';})()`));

    await ev(`window.bakerMsgOpen(true); 1`);
    await sleep(100);
    await ev(`document.getElementById('mc-pin').click(); 1`);
    await sleep(100);
    check('📌 置顶写入 localStorage',
      await ev(`localStorage.getItem('baker.alerts.pin')==='1' && document.getElementById('mc-pin').classList.contains('mc-on')`));
    await ev(`document.body.click(); 1`);
    await sleep(120);
    check('置顶后点面板外不关闭', await ev(PANEL_VISIBLE));
    await ev(`document.getElementById('mc-pin').click(); 1`);
    await sleep(100);
    await ev(`document.body.click(); 1`);
    await sleep(120);
    check('取消置顶后点面板外关闭',
      await ev(`localStorage.getItem('baker.alerts.pin')==='0' && getComputedStyle(document.getElementById('mc-panel')).display==='none'`));

    /* ── 7. 阈值持久化 ── */
    await ev(`(function(){window.bakerMsgOpen(true);var t=document.getElementById('mc-thr');t.value='4.5';t.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
    await sleep(100);
    check('阈值修改持久化到 baker.alerts.v1',
      await ev(`(function(){try{var o=JSON.parse(localStorage.getItem('baker.alerts.v1'));return +o.thresh===4.5;}catch(e){return false;}})()`));

    /* ── 8. 声音：设置模块在场才响 ── */
    await ev(`(function(){
      window.__osc=0;
      window.__realAC=window.AudioContext;
      function Fake(){ this.state='running'; this.currentTime=0; this.destination={}; }
      Fake.prototype.createOscillator=function(){ window.__osc++; return {type:'',frequency:{value:0},connect:function(){},start:function(){},stop:function(){},disconnect:function(){}}; };
      Fake.prototype.createGain=function(){ return {gain:{setValueAtTime:function(){},exponentialRampToValueAtTime:function(){}},connect:function(){},disconnect:function(){}}; };
      Fake.prototype.resume=function(){};
      window.AudioContext=Fake;
      window.BAKER_SETTINGS={muted:false,volume:0.5};
      return 1;})()`);
    await ev(`bakerAlert('system','音效检查'); 1`);
    check('BAKER_SETTINGS 在场且 volume>0 时播放提示音', (await ev('window.__osc')) === 1, 'osc=' + (await ev('window.__osc')));
    await ev(`window.BAKER_SETTINGS.muted=true; bakerAlert('system','静音检查'); 1`);
    check('muted 时不播放提示音', (await ev('window.__osc')) === 1);
    await ev(`window.BAKER_SETTINGS={muted:false,volume:0}; bakerAlert('system','零音量检查'); 1`);
    check('volume=0 时不播放提示音', (await ev('window.__osc')) === 1);
    await ev(`window.AudioContext=window.__realAC; delete window.BAKER_SETTINGS; window.BAKER_SETTINGS=null; 1`);

    /* ── 8a2. 无设置模块时缺省不响 + 股票关注项价格 ── */
    const oscNoCfg0 = await ev(`window.__osc||0`);
    await ev(`bakerAlert('info','无设置模块时静默'); 1`);
    await sleep(120);
    check('BAKER_SETTINGS 缺失时缺省不响', (await ev(`window.__osc||0`)) === oscNoCfg0);
    await ev(`window.BAKER_SETTINGS={muted:false, volume:70}; 1`);

    await ev(`window.bakerWatchAdd('STK.RHODES'); 1`);
    await sleep(150);
    check('股票关注项显示现价（STK.RHODES → __E.stk.RHODES.price）',
      await ev(`(function(){var c=document.querySelector('#mc-watch .mc-chip[data-mc-code="STK.RHODES"]');if(!c)return false;var v=parseFloat(c.querySelector('.mc-px').textContent);return isFinite(v)&&v>0;})()`));
    await ev(`window.bakerWatchToggle('STK.RHODES'); 1`);

    /* ── 8b. 已读 / 全部已读 / 清空 / 持久化 ── */
    await ev(`window.bakerMsgOpen(true); 1`);
    await sleep(120);
    const unreadBefore = await ev(`window.BAKER_ALERTS.unread`);
    await ev(`document.querySelector('#mc-list .mc-item').click(); 1`);
    await sleep(120);
    check('点击消息行标记已读并减少未读',
      (await ev(`window.BAKER_ALERTS.unread`)) === unreadBefore - 1 &&
      (await ev(`document.querySelectorAll('#mc-list .mc-item.mc-new').length`)) === unreadBefore - 1);
    check('已读状态持久化到 localStorage',
      await ev(`(function(){try{var o=JSON.parse(localStorage.getItem('baker.alerts.v1'));return Array.isArray(o.feed)&&o.feed.length>0&&o.feed.filter(function(f){return f.read;}).length>0;}catch(e){return false;}})()`));

    await ev(`document.getElementById('mc-readall').click(); 1`);
    await sleep(120);
    check('「全部已读」清空未读与角标',
      (await ev(`window.BAKER_ALERTS.unread`)) === 0 &&
      (await ev(`document.querySelector('#btn-msg .mc-badge').classList.contains('mc-hide')`)));

    await ev(`document.getElementById('mc-clear').click(); 1`);
    await sleep(120);
    check('「清空」清空列表并显示空态',
      (await ev(`window.BAKER_ALERTS.feed.length`)) === 0 &&
      (await ev(`!!document.querySelector('#mc-list .mc-empty')`)));

    await ev(`bakerAlert('info','清空后的新消息'); 1`);
    await sleep(120);
    check('清空后仍可接收新消息', await ev(`window.BAKER_ALERTS.feed.length===1 && window.BAKER_ALERTS.unread===1`));

    /* ── 8c. 搜索框内按 Esc 也能关闭 ── */
    await ev(`(function(){window.bakerMsgOpen(true);var q=document.getElementById('mc-q');q.focus();q.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return 1;})()`);
    await sleep(120);
    check('搜索框聚焦时按 Esc 关闭面板', !(await ev(PANEL_VISIBLE)));
    await ev(`window.bakerMsgOpen(true); 1`);

    /* ── 8d. tab 内容过滤（kind 映射） ── */
    await ev(`(function(){bakerAlert('margin','过滤测试-风险');bakerAlert('news','过滤测试-情报');bakerAlert('watch','过滤测试-关注');bakerAlert('system','过滤测试-系统');return 1;})()`);
    await sleep(150);
    const tagTexts = () => ev(`Array.prototype.map.call(document.querySelectorAll('#mc-list .mc-item .mc-tag'),function(e){return e.textContent;})`);
    await ev(`window.bakerMsgOpen(true); document.querySelector('#mc-panel [data-mc-tab="risk"]').click(); 1`);
    await sleep(120);
    let tags = await tagTexts();
    check('风险 tab 只显示风险类消息', tags.length >= 1 && tags.every((t) => t === '风险'), JSON.stringify(tags.slice(0, 5)));
    await ev(`document.querySelector('#mc-panel [data-mc-tab="intel"]').click(); 1`);
    await sleep(120);
    tags = await tagTexts();
    check('情报 tab 只显示情报类消息', tags.length >= 1 && tags.every((t) => t === '情报'), JSON.stringify(tags.slice(0, 5)));
    await ev(`document.querySelector('#mc-panel [data-mc-tab="sys"]').click(); 1`);
    await sleep(120);
    tags = await tagTexts();
    check('系统 tab 合并 info/system 两类', tags.length >= 1 && tags.every((t) => t === '系统' || t === '信息'), JSON.stringify(tags.slice(0, 5)));
    await ev(`document.querySelector('#mc-panel [data-mc-tab="all"]').click(); 1`);

    /* ── 8e. API 边界与脏输入不崩 ── */
    check('关注 API 对脏输入返回 false 不抛错',
      await ev(`(function(){try{return window.bakerWatchAdd('')===false && window.bakerWatchAdd(null)===false && window.bakerWatchDrop('NOPE.X')===false;}catch(e){return 'throw:'+e.message;}})()`));
    check('bakerWatchAll 返回副本（外部改动不影响内部状态）',
      await ev(`(function(){var a=window.bakerWatchAll();if(!Array.isArray(a))return false;a.push('HACK.X');return window.BAKER_ALERTS.watch.indexOf('HACK.X')<0;})()`));
    const feedN = await ev(`window.BAKER_ALERTS.feed.length`);
    check('bakerAlert 脏输入不崩且归一为文本',
      await ev(`(function(){try{window.bakerAlert(null,null);return window.BAKER_ALERTS.feed.length===${feedN + 1} && window.BAKER_ALERTS.feed[0].kind==='info';}catch(e){return 'throw:'+e.message;}})()`));
    check('bakerMsgOpen 接受 truthy / falsy',
      await ev(`(function(){window.bakerMsgOpen('yes');var a=(${PANEL_VISIBLE});window.bakerMsgOpen(0);return a && !(${PANEL_VISIBLE});})()`));

    /* ── 9. 轮询链路：新闻结案 / 追保 / 日志（700ms） ── */
    await ev(`(function(){window.__E.news.push({id:'MC-TEST-NEWS',headline:'消息中心自检新闻',resolved:true,status:'已证实',code:'TSE.GLD',codeName:'黄金'});return 1;})()`);
    await sleep(900);
    check('新闻结案进入消息列表',
      await ev(`window.BAKER_ALERTS.feed.some(function(f){return String(f.text).indexOf('消息中心自检新闻')>=0;})`));

    await ev(`window.__E.marginCall=(window.__E.marginCall||0)+1; 1`);
    await sleep(900);
    check('追保事件进入消息列表',
      await ev(`window.BAKER_ALERTS.feed.some(function(f){return f.kind==='margin' && String(f.text).indexOf('保证金告急')>=0;})`));

    await ev(`window.__E.log.push({turn:window.__E.turn,text:'测试：强平触发'}); 1`);
    await sleep(900);
    check('日志关键词进入消息列表',
      await ev(`window.BAKER_ALERTS.feed.some(function(f){return String(f.text).indexOf('强平触发')>=0;})`));

    /* ── 9b. 去重：同一新闻 id 只提醒一次 ── */
    await ev(`(function(){window.__E.news.push({id:'MC-DUP-1',headline:'消息中心去重新闻',resolved:true,status:'已证实',code:'TSE.GLD',codeName:'黄金'});return 1;})()`);
    await sleep(900);
    const dup1 = await ev(`window.BAKER_ALERTS.feed.filter(function(f){return String(f.text).indexOf('消息中心去重新闻')>=0;}).length`);
    await ev(`(function(){window.__E.news.push({id:'MC-DUP-1',headline:'消息中心去重新闻',resolved:true,status:'已证实',code:'TSE.GLD',codeName:'黄金'});return 1;})()`);
    await sleep(900);
    const dup2 = await ev(`window.BAKER_ALERTS.feed.filter(function(f){return String(f.text).indexOf('消息中心去重新闻')>=0;}).length`);
    check('同一新闻 id 去重（seenNews）', dup1 === 1 && dup2 === 1, 'first=' + dup1 + ' second=' + dup2);

    /* ── 9c. 120 条上限 ── */
    await ev(`(function(){window.BAKER_SETTINGS={muted:true,volume:70};for(var i=0;i<130;i++)bakerAlert('info','压测#'+i);return 1;})()`);
    await sleep(200);
    check('feed 上限 120 条（新增在顶部、最旧被挤出）',
      await ev(`window.BAKER_ALERTS.feed.length===120 && window.BAKER_ALERTS.feed[0].text==='压测#129'`),
      'len=' + (await ev(`window.BAKER_ALERTS.feed.length`)));
    await ev(`window.BAKER_SETTINGS={muted:false,volume:70}; 1`);

    /* ── 9c2. 满量面板可滚动 + 文本搜索命中 ── */
    await ev(`window.bakerMsgOpen(true); 1`);
    await sleep(200);
    check('列表超过面板高度时可滚动',
      await ev(`(function(){var p=document.getElementById('mc-panel');return p.scrollHeight>p.clientHeight+20;})()`));
    await ev(`(function(){var q=document.getElementById('mc-q');q.value='压测#120';q.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(150);
    check('搜索「压测#120」精确命中 1 条',
      (await ev(`document.querySelectorAll('#mc-list .mc-item').length`)) === 1);
    await ev(`(function(){var q=document.getElementById('mc-q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(100);

    /* ── 9d. 关注涨跌阈值（直接改 cm 现货价触发） ── */
    await ev(`(function(){window.bakerWatchDrop('TSE.GLD');window.bakerWatchAdd('TSE.GLD');window.__mc_oldSpot=window.__E.cm['TSE.GLD'].spot;window.__E.cm['TSE.GLD'].spot=window.__mc_oldSpot*1.06;return 1;})()`);
    await sleep(1100);
    check('关注对象涨跌超阈值触发提醒',
      await ev(`window.BAKER_ALERTS.feed.some(function(f){return f.kind==='watch' && /关注.*现价/.test(f.text);})`),
      await ev(`JSON.stringify((window.BAKER_ALERTS.feed.filter(function(f){return f.kind==='watch';})[0]||{}).text||'')`));
    await ev(`(function(){window.__E.cm['TSE.GLD'].spot=window.__mc_oldSpot;window.bakerWatchDrop('TSE.GLD');return 1;})()`);

    /* ── 10. 旧 localStorage 迁移（重载页面） ── */
    await ev(`(function(){localStorage.setItem('baker.alerts.v1',JSON.stringify({watch:['TSE.ORG'],thresh:3.2}));localStorage.setItem('baker.alerts.pin','0');return 1;})()`);
    await cdp.send('Page.navigate', { url: APP });
    await waitUntil(readyExpr, '重载后消息中心挂载', 20000);
    check('旧结构 localStorage 迁移：watch',
      await ev(`window.BAKER_ALERTS.watch.indexOf('TSE.ORG')>=0`));
    check('旧结构 localStorage 迁移：阈值 3.2',
      await ev(`document.getElementById('mc-thr').value==='3.2'`));

    /* ── 10b. 更旧的字段形态（m / k / t + 旧 feed）也不崩且能迁移 ── */
    await ev(`(function(){localStorage.setItem('baker.alerts.v1',JSON.stringify({watch:'TSE.GLD STK.RHODES',thresh:'4',unread:1,feed:[{t:'D02',m:'旧版消息一条',k:'bad',ts:1},{t:'D01',text:'旧版消息二条',kind:'warn',ts:2}]}));return 1;})()`);
    await cdp.send('Page.navigate', { url: APP });
    await waitUntil(readyExpr, '旧字段形态重载', 20000);
    check('旧字段形态（m/k/t + 字符串 watch）迁移：watch',
      await ev(`(function(){var w=window.BAKER_ALERTS.watch;return w.indexOf('TSE.GLD')>=0 && w.indexOf('STK.RHODES')>=0;})()`));
    check('旧字段形态迁移：feed 文本/kind 归一 / 未读',
      await ev(`(function(){var f=window.BAKER_ALERTS.feed;return f.length===2 && f[0].text==='旧版消息一条' && f[0].kind==='margin' && f[1].kind==='margin' && window.BAKER_ALERTS.unread===1;})()`));

    /* ── 11. ui.js 兼容点 & 无 JS 运行时错误 ── */
    const uiSrc = fs.readFileSync(path.join(WEB, 'ui.js'), 'utf8');
    check('ui.js 存在 window.bakerWatchToggle(code) 调用点', /window\.bakerWatchToggle\s*\(/.test(uiSrc));
    check('公开 API 齐全（字符串代码签名）',
      await ev(`['bakerAlert','bakerWatchAdd','bakerWatchDrop','bakerWatchToggle','bakerWatchAll','bakerMsgOpen'].every(function(k){return typeof window[k]==='function';}) && (function(){window.bakerWatchAdd('TSE.GLD');var ok=window.bakerWatchAll().indexOf('TSE.GLD')>=0;window.bakerWatchToggle('TSE.GLD');return ok&&window.bakerWatchAll().indexOf('TSE.GLD')<0;})()`));

    if (SHOT) {
      try {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
      } catch (e) { }
    }

    const rawErrors = [];
    for (const m of cdp.events) {
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        const text = ((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception') + '';
        rawErrors.push({ kind: 'exception', text });
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        const text = (m.params.args || []).map((a) => a.value != null ? a.value : (a.description || '')).join(' ');
        rawErrors.push({ kind: 'console', text });
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry || {};
        if (e.level === 'error' && e.source !== 'network') rawErrors.push({ kind: 'log', text: (e.text || '') + ' ' + (e.url || '') });
      }
    }
    const errors = rawErrors.filter((e) => !NOISE.test(e.text));
    check('无 JS 运行时错误', errors.length === 0, errors.slice(0, 3).map((e) => e.text.slice(0, 120)).join(' | '));

    check('favicon / 网络类噪音已排除（记录仅供参考）', true, 'raw=' + rawErrors.length + ' noiseFiltered=' + (rawErrors.length - errors.length));

    /* ── 输出 ── */
    console.log(log.join('\n'));
    if (failures.length === 0) {
      console.log('\nALL OK ' + total + ' checks');
    } else {
      console.log('\nFAILED ' + failures.length + '/' + total + ' checks');
      console.log('失败项：');
      for (const f of failures) console.log(' - ' + f.name + (f.detail ? '  [' + f.detail + ']' : ''));
      if (errors.length) {
        console.log('未过滤的页面错误：');
        for (const e of errors.slice(0, 10)) console.log('   [' + e.kind + '] ' + e.text.slice(0, 400));
      }
      process.exitCode = 1;
    }
  } finally {
    await cleanup();
  }
}

main().catch(async (e) => {
  console.error('TEST ERROR: ' + (e && e.stack || e));
  process.exitCode = 1;
});

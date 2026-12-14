/* BAKER TERMINAL · v10 —— 总序跳转 / 调试入口 / 存档导出导入 / 便捷性 */
(function (root) {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var E = null, dbgOpen = false;
  var DEBUG_ON = /[?&]debug=1/.test(location.search) || localStorage.getItem('baker.debug') === '1';

  function fmt(n) { return '¥' + Math.round(n).toLocaleString('en-US'); }

  /* ───────── 总序（目录） ───────── */
  var NAV = [
    { g: '交易板块', items: [
      { t: '期货 · 商品', d: '行情表与交易台', mkt: 'fut' },
      { t: '股票 · 公司', d: '8 家实体与公司面板', mkt: 'stk' },
      { t: '跨期套利', d: '价差、分位与正反套', mkt: 'arb' },
      { t: '基金 · 代币', d: '净值申购赎回 / PoW 币', mkt: 'fund' },
      { t: '经营 · 产线', d: '设施、产能、出货与运营', mkt: 'ops' }
    ] },
    { g: '信息板块', items: [
      { t: '情报流', d: '公开情报与核实', info: 'news' },
      { t: '预测', d: '发研报、看命中率', info: 'fc' },
      { t: '渠道', d: 'L1→L4 情报档位', info: 'chan' },
      { t: '宏观', d: '传导链与板块景气', info: 'macro' },
      { t: '档案库', d: '新闻 / 交易 / 研报 / 监察', info: 'ar' }
    ] },
    { g: '资产板块', items: [
      { t: '持仓', d: '仓位、挂单与最近平仓', side: 'pos' },
      { t: '风控', d: '保证金、监察值、税费', side: 'risk' },
      { t: '账本', d: '损益表与融资融券', side: 'books' },
      { t: '公司', d: '财务、股东与公告', side: 'co' },
      { t: '日志', d: '运行记录与评测', side: 'log' }
    ] },
    { g: '工具', items: [
      { t: '存档', d: '手动存到本机', act: 'save' },
      { t: '读档', d: '从本机恢复', act: 'load' },
      { t: '导出存档', d: '生成文本 / 文件', act: 'exp' },
      { t: '导入存档', d: '粘贴或选择文件', act: 'imp' },
      { t: '提醒中心', d: '事件与关注提醒', act: 'alert' },
      { t: '调试入口', d: DEBUG_ON ? '已解锁' : '需要开关', act: 'dbg' }
    ] }
  ];

  function buildSheet() {
    var h = '<div class="idx-mask" id="idx-mask"></div><div class="idx-sheet" id="idx-sheet">'
      + '<div class="idx-h"><b>总序 · 前往</b><button class="idx-x" data-idx="close">✕</button></div>'
      + '<div class="idx-body">';
    NAV.forEach(function (grp) {
      h += '<div class="idx-g">' + grp.g + '</div><div class="idx-grid">';
      grp.items.forEach(function (it, i) {
        h += '<button class="idx-item" data-idx="go" data-k="' + (it.mkt ? 'm:' + it.mkt : it.info ? 'i:' + it.info : it.side ? 's:' + it.side : 'a:' + it.act) + '">'
          + '<b>' + it.t + '</b><small>' + it.d + '</small></button>';
      });
      h += '</div>';
    });
    h += '</div></div>';
    var d = document.createElement('div');
    d.id = 'idx-root';
    d.className = 'hide';
    d.innerHTML = h;
    document.body.appendChild(d);
  }

  function openSheet() { $('#idx-root').classList.remove('hide'); }
  function closeSheet() { $('#idx-root').classList.add('hide'); }

  function clickTab(group, tab) {
    var b = document.querySelector('.tabs[data-group="' + group + '"] button[data-tab="' + tab + '"]');
    if (b) { b.click(); return true; }
    return false;
  }

  function scrollTo(el) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); }
  }

  function go(k) {
    closeSheet();
    if (k.slice(0, 2) === 'm:') {
      var mkt = k.slice(2);
      var b = document.querySelector('[data-act="mkt"][data-m="' + mkt + '"]');
      if (b) { b.click(); setTimeout(function () { scrollTo($('#pane-market')); }, 60); }
      return;
    }
    if (k.slice(0, 2) === 'i:') {
      clickTab('info', k.slice(2));
      setTimeout(function () { scrollTo($('.col-info')); }, 60);
      return;
    }
    if (k.slice(0, 2) === 's:') {
      clickTab('side', k.slice(2));
      setTimeout(function () { scrollTo($('.col-side')); }, 60);
      return;
    }
    var act = k.slice(2);
    if (act === 'exp') return showExport();
    if (act === 'imp') return showImport();
    if (act === 'dbg') { if (DEBUG_ON) toggleDbg(true); else toastLine('调试入口未解锁：地址加 ?debug=1，或连续点顶部 logo 5 次'); return; }
    if (act === 'alert') {
      var a = $('#lab-alert'); if (a) { a.style.display = a.style.display === 'none' ? 'flex' : 'none'; scrollTo(a); }
      return;
    }
    var btn = document.querySelector('[data-act="' + act + '"]');
    if (btn) btn.click();
  }

  function toastLine(msg) {
    var t = document.createElement('div');
    t.className = 'v10-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 2200);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2800);
  }

  function openModal(html) {
    var m = $('#modal');
    m.classList.remove('hide');
    m.innerHTML = html;
  }
  function closeModal() { $('#modal').classList.add('hide'); }

  /* ───────── 导出 / 导入 ───────── */
  function showExport() {
    if (!E) return;
    var txt = E.serialize();
    openModal('<div class="mbox wide2"><div class="mh"><b>导出存档</b><button class="x" data-act="close-modal">✕</button></div>'
      + '<div class="mbody"><div class="dim">下面是完整存档（含随机数状态、持仓、账本、渠道、外语汇率）。可复制保存，或用「下载文件」。</div>'
      + '<textarea id="exp-area" class="expbox" spellcheck="false"></textarea>'
      + '<div class="mbtns"><button class="pribtn" id="btn-copy-exp">复制</button>'
      + '<button class="secbtn" id="btn-dl-exp">下载 .json</button>'
      + '<button class="secbtn" data-act="close-modal">关闭</button></div>'
      + '<div class="dim" id="exp-note"></div></div></div>');
    var ta = $('#exp-area'); ta.value = txt;
    $('#btn-copy-exp').onclick = function () {
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { }
      if (!ok && navigator.clipboard) { navigator.clipboard.writeText(txt); ok = true; }
      if (!ok) { toastLine('复制失败，请手动长按选择'); return; }
      toastLine('已复制 ' + txt.length + ' 字符');
    };
    $('#btn-dl-exp').onclick = function () {
      var name = 'baker-save-' + (E.mode || 'solo') + '-D' + String(E.turn).padStart(2, '0') + '.json';
      var blob = new Blob([txt], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 400);
      $('#exp-note').textContent = '已生成 ' + name;
    };
  }

  function applyImport(text) {
    var t = String(text || '').trim();
    if (!t) { toastLine('内容为空'); return; }
    var j;
    try { j = JSON.parse(t); } catch (e) { toastLine('不是合法 JSON：' + e.message); return; }
    try {
      E = root.BakerEngine.fromJSON(t);
      root.__baker = E;
      if (root.BakerSave) { root.BakerSave.write('auto', t); root.BakerSave.write('slot1', t); }
      else { localStorage.setItem('baker.auto', t); localStorage.setItem('baker.slot1', t); }
      toastLine('导入成功：D' + (j.turn || '?') + ' · 净值已恢复，正在刷新…');
      setTimeout(function () { location.reload(); }, 700);
    } catch (e) {
      toastLine('导入失败：' + e.message);
    }
  }

  function showImport() {
    openModal('<div class="mbox wide2"><div class="mh"><b>导入存档</b><button class="x" data-act="close-modal">✕</button></div>'
      + '<div class="mbody"><div class="dim">粘贴存档文本，或选择一个 .json 文件。导入会覆盖当前进度（自动存档也会被覆盖）。</div>'
      + '<textarea id="imp-area" class="expbox" placeholder="在这里粘贴存档 JSON…" spellcheck="false"></textarea>'
      + '<div class="mbtns"><button class="secbtn" id="btn-pick-imp">选择文件…</button>'
      + '<button class="pribtn" id="btn-do-imp">导入并重开</button>'
      + '<button class="secbtn" data-act="close-modal">取消</button></div>'
      + '<input type="file" id="imp-file" accept=".json,application/json,text/plain" style="display:none">'
      + '<div class="dim" id="imp-note"></div></div></div>');
    var f = $('#imp-file');
    $('#btn-pick-imp').onclick = function () { f.click(); };
    f.onchange = function () {
      var file = f.files && f.files[0]; if (!file) return;
      var rd = new FileReader();
      rd.onload = function () { $('#imp-area').value = String(rd.result || ''); $('#imp-note').textContent = '已读入 ' + file.name + '（' + file.size + ' 字节）'; };
      rd.readAsText(file, 'utf-8');
    };
    $('#btn-do-imp').onclick = function () { applyImport($('#imp-area').value); };
  }

  /* ───────── 调试面板（仅加钱） ───────── */
  function buildDbg() {
    var d = document.createElement('div');
    d.id = 'dbg-panel';
    d.className = 'hide';
    d.innerHTML = '<div class="dbg-h"><b>调试 · 修改器</b><button id="dbg-x">✕</button></div>'
      + '<div class="dbg-b"><div class="dbg-cash">现金 <b id="dbg-cash">—</b></div>'
      + '<div class="dbg-row">'
      + '<button class="dbg-bt" data-add="10000">+1 万</button>'
      + '<button class="dbg-bt" data-add="100000">+10 万</button>'
      + '<button class="dbg-bt" data-add="500000">+50 万</button>'
      + '<button class="dbg-bt" data-add="2000000">+200 万</button>'
      + '</div><div class="dbg-note">仅用于测试：直接增加资金库现金，不计入收益与监察值。</div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-add]');
      if (b) {
        var add = parseInt(b.dataset.add, 10) || 0;
        E.cash += add;
        try { if (root.BakerSave) root.BakerSave.write('auto', E.serialize()); else localStorage.setItem('baker.auto', E.serialize()); } catch (e) { }
        refreshDbg();
        if (root.__bakerRender) root.__bakerRender();
        toastLine('+ ' + fmt(add));
        return;
      }
      if (ev.target.id === 'dbg-x') toggleDbg(false);
    });
  }

  function refreshDbg() {
    var c = $('#dbg-cash');
    if (c && E) c.textContent = fmt(E.cash);
  }

  function toggleDbg(on) {
    var p = $('#dbg-panel');
    if (!p) buildDbg(), p = $('#dbg-panel');
    dbgOpen = on === undefined ? !dbgOpen : !!on;
    p.classList.toggle('hide', !dbgOpen);
    if (dbgOpen) refreshDbg();
  }

  /* ───────── 便捷性：上下屏跳转 + 回到顶部 ───────── */
  function buildQuick() {
    var d = document.createElement('div');
    d.id = 'qjump';
    d.innerHTML = '<button data-q="up" title="上一屏">▲</button><button data-q="top" title="回到顶部">⇧</button><button data-q="dn" title="下一屏">▼</button>';
    document.body.appendChild(d);
    d.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-q]'); if (!b) return;
      var q = b.dataset.q;
      if (q === 'top') root.scrollTo({ top: 0, behavior: 'smooth' });
      else root.scrollBy({ top: (q === 'up' ? -1 : 1) * (root.innerHeight * 0.82), behavior: 'smooth' });
    });
  }

  /* ───────── 顶栏按钮 / 手势 ───────── */
  function injectButtons() {
    var box = $('.topbtns');
    if (!box) return;
    var idx = document.createElement('button');
    idx.className = 'tb tb-idx';
    idx.textContent = '目录';
    idx.onclick = openSheet;
    box.insertBefore(idx, box.firstChild);
    if (DEBUG_ON) {
      var db = document.createElement('button');
      db.className = 'tb tb-dbg show';
      db.textContent = '调试';
      db.onclick = function () { toggleDbg(); };
      box.insertBefore(db, box.firstChild);
    }
  }

  function bindLogoSecret() {
    var logo = document.querySelector('.brand');
    if (!logo) return;
    var n = 0, t0 = 0;
    logo.addEventListener('click', function (ev) {
      if (!ev.target.closest('.logo')) return;
      var now = Date.now();
      if (now - t0 > 1400) n = 0;
      t0 = now;
      if (++n >= 5) {
        n = 0;
        localStorage.setItem('baker.debug', '1');
        toastLine('调试入口已解锁（本机永久生效）');
        setTimeout(function () { location.reload(); }, 800);
      }
    });
  }

  function run() {
    E = root.__baker;
    if (!E) { setTimeout(run, 150); return; }
    try { E.v8init && E.v8init(); E.v9init && E.v9init(); } catch (e) { }
    buildSheet();
    buildQuick();
    injectButtons();
    bindLogoSecret();
    document.addEventListener('click', function (ev) {
      var x = ev.target.closest('[data-idx]');
      if (x) {
        if (x.dataset.idx === 'close') { closeSheet(); return; }
        if (x.dataset.idx === 'go') { go(x.dataset.k); return; }
      }
      if (ev.target.id === 'idx-mask') closeSheet();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeSheet(); }
      if (ev.ctrlKey && ev.shiftKey && (ev.key === 'D' || ev.key === 'd')) {
        ev.preventDefault();
        toggleDbg();
      }
      if (ev.ctrlKey && (ev.key === 'i' || ev.key === 'I')) {
        ev.preventDefault(); showImport();
      }
      if (ev.ctrlKey && (ev.key === 'e' || ev.key === 'E')) {
        ev.preventDefault(); showExport();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  root.BAKER10 = { openSheet: openSheet, toggleDbg: function () { toggleDbg(); }, showExport: showExport, showImport: showImport };
})(window);

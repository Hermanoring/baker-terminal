/* 百科信息库 · codex.js */
(function () {
  var D = window.BAKER_CODEX;
  if (!D) return;

  /* ── 合并增补包（data13x.js / data13y.js）──
   * PATCH 按 id 覆盖字段；EXT 追加新条目。缺文件不影响主包。 */
  (function merge() {
    var packs = [window.BAKER_CODEX_X, window.BAKER_CODEX_Y, window.BAKER_CODEX_Z];
    var byId = {}, base = D.CODEX;
    base.forEach(function (x) { byId[x.id] = x; });
    packs.forEach(function (p) {
      if (!p) return;
      if (p.PATCH) {
        Object.keys(p.PATCH).forEach(function (id) {
          if (!byId[id]) return;
          var patch = p.PATCH[id];
          Object.keys(patch).forEach(function (k) { byId[id][k] = patch[k]; });
        });
      }
      if (p.LINKS) {
        Object.keys(p.LINKS).forEach(function (id) {
          if (!byId[id]) return;
          var cur = byId[id].links || (byId[id].links = []);
          p.LINKS[id].forEach(function (l) {
            var dup = cur.some(function (x) { return x[0] === l[0] || x[1] === l[1]; });
            if (!dup) cur.push(l);
          });
        });
      }
      if (p.EXT && p.EXT.length) {        p.EXT.forEach(function (x) {
          if (byId[x.id]) {           // 重复 id 以增补包为准
            var t = byId[x.id];
            Object.keys(x).forEach(function (k) { t[k] = x[k]; });
          } else {
            base.push(x);
            byId[x.id] = x;
          }
        });
      }
    });
  })();

  var ALL = D.CODEX, CATS = D.CATS;
  var CATNAME = {};
  CATS.forEach(function (c) { CATNAME[c.k] = c.name; });

  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  /* 高亮：把命中词包成 <mark> */
  function hl(text, kw) {
    var t = esc(text);
    if (!kw) return t;
    var safe = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try { return t.replace(new RegExp(safe, 'gi'), function (m) { return '<mark>' + m + '</mark>'; }); }
    catch (e) { return t; }
  }
  /* 正文排版：**强调** → <b>强调</b>（先转义再替换，避免注入） */
  function rich(text) {
    return esc(text).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  }

  var state = { cat: 'all', q: '', sel: null };

  /* ── 分类按钮 ── */
  function renderCats() {
    var box = $('#cats');
    box.innerHTML = '';
    var all = el('button', 'cx-cat on', '全部 · ' + ALL.length);
    all.dataset.cat = 'all';
    box.appendChild(all);
    CATS.forEach(function (c) {
      var n = ALL.filter(function (x) { return x.cat === c.k; }).length;
      var b = el('button', 'cx-cat', esc(c.name) + ' · ' + n);
      b.dataset.cat = c.k;
      b.title = c.desc;
      box.appendChild(b);
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.cx-cat');
      if (!b) return;
      state.cat = b.dataset.cat;
      [].forEach.call(box.children, function (x) { x.classList.toggle('on', x === b); });
      renderList();
    });
  }

  /* ── 过滤 ── */
  function match(x, q) {
    if (!q) return true;
    var hay = [x.t, x.en || '', x.s, x.b, x.g || '', x.atmo || '', (x.tags || []).join(' '), CATNAME[x.cat] || ''].join(' ').toLowerCase();
    var parts = q.toLowerCase().split(/\s+/).filter(Boolean);
    for (var i = 0; i < parts.length; i++) if (hay.indexOf(parts[i]) < 0) return false;
    return true;
  }

  function filtered() {
    var q = state.q.trim();
    return ALL.filter(function (x) {
      if (state.cat !== 'all' && x.cat !== state.cat) return false;
      return match(x, q);
    });
  }

  /* ── 列表 ── */
  function renderList() {
    var list = $('#list'), arr = filtered();
    $('#count').textContent = arr.length + ' 条';
    $('#list-title').textContent = state.cat === 'all'
      ? (state.q ? '搜索结果' : '全部条目')
      : CATNAME[state.cat];
    list.innerHTML = '';
    if (!arr.length) {
      list.appendChild(el('div', 'cx-none', '没有匹配的条目。<br>换个词？比如「保证金」「棱晶」「PE」。'));
      return;
    }
    arr.forEach(function (x) {
      var b = el('button', 'cx-item' + (x.id === state.sel ? ' on' : ''));
      b.dataset.id = x.id;
      b.innerHTML = '<div class="cx-item-t"><b>' + hl(x.t, state.q) + '</b>'
        + (x.en ? '<em>' + hl(x.en.split(',')[0].trim(), state.q) + '</em>' : '') + '</div>'
        + '<div class="cx-item-s">' + hl(x.s, state.q) + '</div>';
      list.appendChild(b);
    });
  }

  /* ── 详情 ── */
  function renderDetail(id) {
    var x = ALL.filter(function (e) { return e.id === id; })[0];
    var box = $('#detail');
    if (!x) {
      box.innerHTML = '<div class="cx-empty"><div class="cx-empty-t">从左边挑一个词条</div>'
        + '<div class="cx-empty-s">也可以直接搜：<b>基差</b>、<b>PE</b>、<b>源石锭</b>、<b>立场漂移</b>…</div></div>';
      return;
    }
    state.sel = id;
    var html = '<div class="cx-card">'
      + '<span class="cx-d-cat">' + esc(CATNAME[x.cat]) + '</span>'
      + '<div class="cx-d-h"><h1>' + esc(x.t) + '</h1>'
      + (x.en ? '<span class="cx-d-en">' + esc(x.en) + '</span>' : '') + '</div>'
      + '<div class="cx-d-s">' + rich(x.s) + '</div>'
      + '<div class="cx-sec"><div class="cx-sec-t">释义</div><div class="cx-sec-p">' + rich(x.b) + '</div></div>';

    if (x.g) {
      html += '<div class="cx-sec cx-sec-g"><div class="cx-sec-t">在本作里</div>'
        + '<div class="cx-sec-p">' + rich(x.g) + '</div></div>';
    }
    if (x.atmo) {
      html += '<div class="cx-atmo"><span class="cx-atmo-t">氛围</span>'
        + '<div class="cx-atmo-p">' + rich(x.atmo) + '</div></div>';
    }
    if (x.tags && x.tags.length) {
      html += '<div class="cx-tags">' + x.tags.map(function (t) {
        return '<span class="cx-tag" data-word="' + esc(t) + '">#' + esc(t) + '</span>';
      }).join('') + '</div>';
    }
    if (x.links && x.links.length) {
      html += '<div class="cx-sec"><div class="cx-sec-t">出处 · 延伸阅读</div><div class="cx-links">'
        + x.links.map(function (l) {
          return '<a class="cx-link" href="' + esc(l[1]) + '" target="_blank" rel="noopener">' + esc(l[0]) + ' ↗</a>';
        }).join('') + '</div></div>';
    } else {
      html += '<div class="cx-sec"><div class="cx-sec-t">出处</div>'
        + '<div class="cx-sec-p" style="color:#4c5f6c">这是本作自创的规则，没有外部出处。</div></div>';
    }
    html += '</div>';
    box.innerHTML = html;
    box.scrollTop = 0;

    [].forEach.call(document.querySelectorAll('.cx-item'), function (n) {
      n.classList.toggle('on', n.dataset.id === id);
    });
    var on = document.querySelector('.cx-item.on');
    if (on && state.q === '') on.scrollIntoView({ block: 'nearest' });
    if (location.hash.slice(1) !== id) {
      try { history.replaceState(null, '', '#' + id); } catch (e) {}
    }
  }

  /* ── 事件 ── */
  function bind() {
    $('#list').addEventListener('click', function (e) {
      var b = e.target.closest('.cx-item');
      if (b) renderDetail(b.dataset.id);
    });
    $('#detail').addEventListener('click', function (e) {
      var t = e.target.closest('.cx-tag');
      if (!t) return;
      state.q = t.dataset.word;
      $('#q').value = state.q;
      state.cat = 'all';
      [].forEach.call(document.querySelectorAll('.cx-cat'), function (n) {
        n.classList.toggle('on', n.dataset.cat === 'all');
      });
      renderList();
      var first = document.querySelector('.cx-item');
      if (first) renderDetail(first.dataset.id);
    });

    var timer = null;
    $('#q').addEventListener('input', function (e) {
      state.q = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(function () {
        renderList();
        var first = document.querySelector('.cx-item');
        if (first && state.q) renderDetail(first.dataset.id);
      }, 120);
    });

    $('#btn-random').addEventListener('click', function () {
      var arr = filtered().length ? filtered() : ALL;
      var pick = arr[Math.floor(Math.random() * arr.length)];
      state.cat = 'all'; state.q = ''; $('#q').value = '';
      [].forEach.call(document.querySelectorAll('.cx-cat'), function (n) {
        n.classList.toggle('on', n.dataset.cat === 'all');
      });
      renderList();
      renderDetail(pick.id);
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        $('#q').focus();
        $('#q').select();
        return;
      }
      if (e.key === 'Escape' && document.activeElement === $('#q')) {
        state.q = ''; $('#q').value = ''; renderList();
      }
      if (e.key === '/' && document.activeElement !== $('#q')) {
        e.preventDefault();
        $('#q').focus();
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        var items = [].slice.call(document.querySelectorAll('.cx-item'));
        if (!items.length) return;
        var cur = items.findIndex(function (n) { return n.classList.contains('on'); });
        var next = e.key === 'ArrowDown' ? Math.min(items.length - 1, cur + 1) : Math.max(0, cur - 1);
        if (cur < 0) next = 0;
        e.preventDefault();
        renderDetail(items[next].dataset.id);
        items[next].scrollIntoView({ block: 'nearest' });
      }
    });

    window.addEventListener('hashchange', function () {
      var id = location.hash.slice(1);
      if (id) renderDetail(id);
    });
  }

  function boot() {
    renderCats();
    renderList();
    bind();
    var id = location.hash.slice(1);
    if (id) renderDetail(id);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

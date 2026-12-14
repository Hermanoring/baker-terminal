/* ============================================================================
 * Baker Terminal · 剧情模式 2.0 · UI 视效运行时
 * ----------------------------------------------------------------------------
 * 依赖：story2-effects.css
 * 全部时长与 story2-art-guide.md §四 清单一致；此处不再写死毫秒数，
 * 统一读取 CSS 变量，方便一处调参。
 *
 *   window.Story2FX.typewriter(el, text)          打字机光标（每字 16ms）
 *   await window.Story2FX.interlude([l1,l2,l3])    幕间黑卡（总 2.6s）
 *   await window.Story2FX.confirm({...})           确认弹窗（180ms）
 *   window.Story2FX.failToast('...')              失败 toast（总 2.4s）
 *   window.Story2FX.endingLedger(rows, yearbook)  结局账单（每行 80ms）
 * ========================================================================== */
(function (global) {
  'use strict';

  /* 从 :root 读取 CSS 变量，换算成毫秒数，保证 CSS 与 JS 同源。 */
  function cssMs(name, fallback) {
    var raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    var n = parseFloat(raw);
    if (isNaN(n)) return fallback;
    return raw.indexOf('ms') > -1 ? n : n * 1000;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ------------------------------------------------------------ 打字机光标 */

  /**
   * 逐字打字并附带方块光标。
   * @param {HTMLElement} target 承载文字的容器
   * @param {string} text 正文
   * @param {{speed?:number, cursor?:boolean, done?:Function}} [options]
   * @returns {{promise:Promise, cancel:Function}}
   */
  function typewriter(target, text, options) {
    var opts = options || {};
    var step = opts.speed || cssMs('--s2-type-step', 16);
    var useCursor = opts.cursor !== false;
    var chars = Array.from(String(text));

    target.textContent = '';
    target.classList.add('s2-typewriter');

    var cursor = useCursor ? el('span', 's2-typewriter__cursor') : null;
    if (cursor) target.appendChild(cursor);

    var cancelled = false;
    var timer = null;
    var i = 0;

    var promise = new Promise(function (resolve) {
      function next() {
        if (cancelled) return resolve(false);
        if (i >= chars.length) {
          if (opts.done) opts.done();
          return resolve(true);
        }
        var ch = chars[i++];
        if (cursor) target.insertBefore(document.createTextNode(ch), cursor);
        else target.appendChild(document.createTextNode(ch));
        timer = setTimeout(next, step);
      }
      timer = setTimeout(next, step);
    });

    return {
      promise: promise,
      cancel: function () {
        cancelled = true;
        if (timer) clearTimeout(timer);
      }
    };
  }

  /* -------------------------------------------------------------- 幕间黑卡 */

  /**
   * 三行独白逐行上浮淡入，每行 600ms，整段 2.6s。
   * @param {string[]} lines 独白行（建议 3 行）
   * @param {{container?:HTMLElement}} [options]
   * @returns {Promise<void>} 在 2.6s 后 resolve
   */
  function interlude(lines, options) {
    var opts = options || {};
    var total = cssMs('--s2-card-total', 2600);
    var host = opts.container || document.body;

    var card = el('div', 's2-interlude');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-live', 'polite');

    var box = el('div', 's2-interlude__lines');
    (lines || []).slice(0, 3).forEach(function (text) {
      box.appendChild(el('p', 's2-interlude__line', text));
    });
    card.appendChild(box);
    host.appendChild(card);

    return new Promise(function (resolve) {
      setTimeout(function () {
        if (card.parentNode) card.parentNode.removeChild(card);
        resolve();
      }, total);
    });
  }

  /* -------------------------------------------------------------- 确认弹窗 */

  /**
   * 遮罩淡入 + 卡片上浮 6px，共 180ms。
   * @param {{title:string, body?:string, confirmText?:string, cancelText?:string}} config
   * @returns {Promise<boolean>} 确认 true / 取消 false
   */
  function confirm(config) {
    var cfg = config || {};
    var total = cssMs('--s2-dialog', 180);

    return new Promise(function (resolve) {
      var overlay = el('div', 's2-dialog');
      var card = el('div', 's2-dialog__card');
      card.setAttribute('role', 'alertdialog');

      card.appendChild(el('h2', 's2-dialog__title', cfg.title || '确认'));
      if (cfg.body) card.appendChild(el('p', 's2-dialog__body', cfg.body));

      var actions = el('div', 's2-dialog__actions');
      var cancelBtn = el('button', 's2-btn', cfg.cancelText || '取消');
      var okBtn = el('button', 's2-btn s2-btn--primary', cfg.confirmText || '确认');
      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      card.appendChild(actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);

      function close(result) {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        resolve(result);
      }
      cancelBtn.addEventListener('click', function () { close(false); });
      okBtn.addEventListener('click', function () { close(true); });
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false);
      });

      // 焦点回到确认按钮，键盘可直接操作
      setTimeout(function () { okBtn.focus(); }, total);
    });
  }

  /* ------------------------------------------------------------- 失败 toast */

  /**
   * 顶部红色横条滑入后淡出，进入 180ms，总时长 2.4s。
   * @param {string} message 提示文案
   * @param {{container?:HTMLElement, duration?:number}} [options]
   * @returns {Promise<void>} toast 结束（已淡出）后 resolve
   */
  function failToast(message, options) {
    var opts = options || {};
    var total = opts.duration || cssMs('--s2-toast-total', 2400);
    var host = opts.container || document.body;

    var toast = el('div', 's2-toast', message);
    toast.setAttribute('role', 'alert');
    host.appendChild(toast);

    return new Promise(function (resolve) {
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
        resolve();
      }, total);
    });
  }

  /* -------------------------------------------------------------- 结局账单 */

  /**
   * 账单行逐条落下（每行错峰 80ms），年鉴行最后落下。
   * @param {Array<{label:string, value:string}>} rows 账单行
   * @param {{label:string, value:string}|string} [yearbook] 年鉴行
   * @param {{container?:HTMLElement}} [options]
   * @returns {Promise<void>} 全部落完后 resolve
   */
  function endingLedger(rows, yearbook, options) {
    var opts = options || {};
    var stagger = cssMs('--s2-bill-row', 80);
    var host = opts.container || document.body;

    var bill = el('div', 's2-bill');
    var list = rows || [];

    list.forEach(function (row, i) {
      var line = el('div', 's2-bill__row');
      line.style.animationDelay = (i * stagger) + 'ms';
      line.appendChild(el('span', 's2-bill__label', row.label));
      line.appendChild(el('span', 's2-bill__value', row.value));
      bill.appendChild(line);
    });

    if (yearbook) {
      var year = typeof yearbook === 'string'
        ? { label: yearbook, value: '' }
        : yearbook;
      var yearLine = el('div', 's2-bill__row s2-bill__row--year');
      // 年鉴行紧跟最后一条账单行之后落下
      yearLine.style.animationDelay = (list.length * stagger) + 'ms';
      yearLine.appendChild(el('span', 's2-bill__label', year.label));
      if (year.value) yearLine.appendChild(el('span', 's2-bill__value', year.value));
      bill.appendChild(yearLine);
    }

    host.appendChild(bill);

    var lastDelay = (list.length + (yearbook ? 1 : 0)) * stagger;
    return new Promise(function (resolve) {
      setTimeout(resolve, lastDelay + cssMs('--s2-bill-drop', 220));
    });
  }

  global.Story2FX = {
    typewriter: typewriter,
    interlude: interlude,
    confirm: confirm,
    failToast: failToast,
    endingLedger: endingLedger,
    timings: function () {
      return {
        cursorCycle: cssMs('--s2-cursor-cycle', 850),
        typeStep: cssMs('--s2-type-step', 16),
        cardLine: cssMs('--s2-card-line', 600),
        cardTotal: cssMs('--s2-card-total', 2600),
        dialog: cssMs('--s2-dialog', 180),
        toastIn: cssMs('--s2-toast-in', 180),
        toastTotal: cssMs('--s2-toast-total', 2400),
        billRow: cssMs('--s2-bill-row', 80)
      };
    }
  };
})(window);

/* BAKER TERMINAL · PWA 引导
   - 注册 Service Worker（离线可用）
   - 捕获 beforeinstallprompt，在页面右下角给一个「安装」按钮
   - 版本更新提示：新 SW 就绪时给一条可点的提示条
   不依赖任何框架，也不改动 ui.js 内部状态。
*/
(function () {
  'use strict';
  // 本地文件（file://）与桌面壳（Electron）内都不注册 Service Worker：
  // 壳内已有内置服务器把资源本地化，留着 SW 反而会在升级后命中旧缓存。
  var isShell = location.protocol === 'file:' ||
    /Electron|BakerShell/i.test(navigator.userAgent || '');
  if (isShell || !('serviceWorker' in navigator)) { return; }
  {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
        // 已有等待中的新版本
        if (reg.waiting) notifyUpdate(reg);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate(reg);
          });
        });
      }).catch(function (e) {
        console.warn('[pwa] sw register failed', e);
      });
    });
  }

  function bar(text, btnText, onClick, timeout) {
    var el = document.createElement('div');
    el.setAttribute('data-baker-pwa', '1');
    /* v19.16：移到右下角并抬高到底栏之上，避免压住「推进回合」与剧情终章按钮；常带一个 × */
    el.style.cssText = 'position:fixed;right:18px;bottom:56px;z-index:99999;' +
      'display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:0;' +
      'background:#161616;border:1px solid #55554c;border-left:3px solid #f5e300;color:#eceade;' +
      'font:12px/1.5 system-ui,"Segoe UI",sans-serif;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.6)';
    var span = document.createElement('span');
    span.textContent = text;
    el.appendChild(span);
    if (btnText) {
      var b = document.createElement('button');
      b.textContent = btnText;
      b.style.cssText = 'padding:5px 12px;border-radius:0;border:1px solid #f5e300;background:#f5e300;' +
        'color:#12140c;cursor:pointer;font:600 12px/1 system-ui,sans-serif';
      b.addEventListener('click', function () { onClick(); el.remove(); });
      el.appendChild(b);
    }
    var x = document.createElement('span');
    x.textContent = '×';
    x.setAttribute('role', 'button');
    x.setAttribute('aria-label', '关闭');
    x.style.cssText = 'cursor:pointer;color:#8b8a76;font:14px/1 system-ui,sans-serif;padding:2px 4px';
    x.addEventListener('click', function () { el.remove(); });
    el.appendChild(x);
    document.body.appendChild(el);
    if (timeout) setTimeout(function () { el.remove(); }, timeout);
    return el;
  }

  function notifyUpdate(reg) {
    bar('新版本已就绪', '立即刷新', function () {
      if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
      setTimeout(function () { location.reload(); }, 120);
    }, 20000);
  }

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    try { if (sessionStorage.getItem('baker.pwa.dismissed') === '1') return; } catch (err) { }
    var el = bar('把 BAKER TERMINAL 装到桌面？', '安装', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; });
    }, 12000);
    el.setAttribute('id', 'pwa-install');
    var x = el.lastChild;
    if (x && x.addEventListener) {
      x.addEventListener('click', function () { try { sessionStorage.setItem('baker.pwa.dismissed', '1'); } catch (err) { } });
    }
  });

  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('pwa-install');
    if (b) b.remove();
  });
})();

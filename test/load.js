/* 通用加载器：按 app.html 的 <script src> 顺序在 Node 里装载全部前端模块
   用法：const loadLocal = require('./load.js'); const E = loadLocal.boot(seed, mode, seat, opts); */
'use strict';
const fs = require('fs');
const path = require('path');
const WEB = path.join(__dirname, '..', 'web');

function fakeEl() {
  return {
    style: {}, dataset: {}, classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    children: [], textContent: '', innerHTML: '', value: '', checked: false, disabled: false,
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    removeChild() { }, remove() { }, setAttribute() { }, getAttribute() { return null; },
    addEventListener() { }, removeEventListener() { }, focus() { }, click() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
    getContext() { return null; }, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
    closest() { return null; }
  };
}

function installDom(extra) {
  global.window = global;
  global.document = {
    readyState: 'loading', title: '',
    body: fakeEl(), head: fakeEl(), documentElement: fakeEl(),
    createElement: () => fakeEl(),
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    addEventListener() { }, removeEventListener() { }
  };
  global.localStorage = {
    _d: {},
    getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }, clear() { this._d = {}; }
  };
  global.requestAnimationFrame = (f) => setTimeout(f, 0);
  global.cancelAnimationFrame = () => { };
  global.performance = { now: () => Date.now() };
  try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { }
  global.MutationObserver = function () { this.observe = () => { }; this.disconnect = () => { }; };
  global.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } });
  global.addEventListener = () => { };
  global.location = {
    href: 'http://localhost/app.html?v=19', hash: '', search: '?v=19&mode=' + (extra.mode || 'complex') + '&seat=' + (extra.seat || 'solo')
  };
  Object.assign(global.location, extra.location || {});
}

function scriptList() {
  const html = fs.readFileSync(path.join(WEB, 'app.html'), 'utf8');
  const out = [];
  const re = /<script[^>]+src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    const src = m[1].split('?')[0];
    if (/^https?:/.test(src)) continue;
    if (out.indexOf(src) < 0) out.push(src);
  }
  return out;
}

function loadAll(opts) {
  const o = opts || {};
  installDom(o);
  const list = scriptList();
  const loaded = [], failed = [];
  list.forEach((f) => {
    const p = path.join(WEB, f);
    if (!fs.existsSync(p)) { failed.push([f, 'ENOENT']); return; }
    try { global.eval(fs.readFileSync(p, 'utf8')); loaded.push(f); }
    catch (e) { failed.push([f, e.message]); }
  });
  return { list, loaded, failed };
}

function boot(seed, mode, seat, opts) {
  const o = opts || {};
  const r = loadAll({ mode: mode || 'complex', seat: seat || 'solo', location: o.location });
  if (o.verbose) {
    console.log('loaded', r.loaded.length, 'failed', r.failed.length);
    r.failed.forEach(([f, e]) => console.log('  !', f, e));
  }
  const E = new global.BakerEngine(mode || 'complex', seed || 20261211, seat || 'solo');
  const inits = o.inits || null;
  if (inits) inits.forEach((k) => { if (typeof E[k] === 'function') try { E[k](); } catch (e) { console.log('init-fail', k, e.message); } });
  return { E, loaded: r.loaded, failed: r.failed };
}

module.exports = { boot, loadAll, scriptList, installDom, WEB };

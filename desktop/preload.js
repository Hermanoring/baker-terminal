/* ============================================================
 * BAKER TERMINAL v19.19 · Electron 预加载脚本
 *   只做一件事：用 contextBridge 把「设置中心」需要的窗口能力
 *   暴露成 window.bakerShell（全部走 ipcRenderer.invoke）。
 *
 *   webPreferences 里 contextIsolation:true / sandbox:true，
 *   所以这里除了 require('electron') 不碰任何 Node 能力。
 *   网页侧（web/settings.js）拿不到它就整体降级，不会抛错。
 * ========================================================== */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function invoke(channel, ...args) {
  return ipcRenderer.invoke(channel, ...args);
}

const bakerShell = {
  /* 改窗口尺寸（主进程会 clamp 到屏幕工作区内） */
  setSize(w, h) {
    return invoke('baker:setSize', Number(w) || 0, Number(h) || 0);
  },
  /* 全屏开关 */
  setFullscreen(on) {
    return invoke('baker:setFullscreen', !!on);
  },
  /* 窗口置顶 */
  setOnTop(on) {
    return invoke('baker:setOnTop', !!on);
  },
  /* 无边框窗口：只写配置文件，返回 { restart:true }，重启后生效 */
  setFrame(on) {
    return invoke('baker:setFrame', !!on);
  },
  /* 立刻重启（app.relaunch + app.quit） */
  relaunch() {
    return invoke('baker:relaunch');
  },
  /* 版本 / 边框 / 全屏 / 置顶 / 尺寸等只读信息 */
  info() {
    return invoke('baker:info');
  }
};

try {
  contextBridge.exposeInMainWorld('bakerShell', bakerShell);
} catch (e) {
  /* 极老版本或被禁用 contextIsolation 时：不暴露也要让页面能跑 */
  try {
    window.bakerShell = bakerShell;
  } catch (e2) { /* 忽略 */ }
}

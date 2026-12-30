'use strict';
// The native title bar is hidden. On Windows the page draws the three buttons and this side moves the window.
// On a Mac the system keeps its own buttons over the page and moves the window itself.
const { ipcMain, screen } = require('electron');

function onMac(win, w) {
  let playing = false;
  const ours = (e) => e.sender === w && !!e.senderFrame && e.senderFrame.url.startsWith('app://feelit/');
  const tell = () => { if (!win.isDestroyed() && !w.isDestroyed()) w.send('bar-state', { full: win.isFullScreen(), playing }); };
  const bar = (e, what) => { if (ours(e) && !win.isDestroyed() && (what === 'show' || what === 'hide')) win.setWindowButtonVisibility(what === 'show'); };
  const watch = (e, name, a) => { if (name === 'playerMode' && ours(e) && Array.isArray(a)) { playing = !!a[0]; tell(); } };
  ipcMain.on('bar', bar);
  ipcMain.on('do', watch);
  ['enter-full-screen', 'leave-full-screen'].forEach((n) => win.on(n, tell));
  w.on('did-finish-load', () => { playing = false; tell(); });
  win.once('closed', () => { ipcMain.removeListener('bar', bar); ipcMain.removeListener('do', watch); });
}

module.exports = (base, ui, full) => {
  const w = ui.webContents;
  if (process.platform === 'darwin') return onMac(base, w);
  let drag = null, playing = false;
  const ours = (e) => e.sender === w && !!e.senderFrame && e.senderFrame.url.startsWith('app://feelit/');
  const tell = () => { if (!base.isDestroyed() && !ui.isDestroyed()) w.send('bar-state', { max: base.isMaximized(), full: base.isFullScreen(), playing }); };

  const carry = (c, d) => { base.setBounds({ x: c.x - d.grab.x, y: c.y - d.grab.y, ...d.size }); ui.setBounds(base.getContentBounds()); }; // the size goes along so scaled screens do not grow it

  const stop = (drop) => {
    if (!drag) return;
    const d = drag; clearInterval(d.timer); drag = null;
    if (!drop || !d.moved || base.isDestroyed()) return;
    const c = screen.getCursorScreenPoint(), screenThere = screen.getDisplayNearestPoint(c), top = c.y <= screenThere.workArea.y + 2;
    if (!d.maximized) { if (top) base.maximize(); return; }
    // Windows will not restore a maximized window while the button is down, so it happens on release, where it was dropped
    if (top && screen.getDisplayMatching(base.getBounds()).id === screenThere.id) return;
    setTimeout(() => { if (base.isDestroyed() || ui.isDestroyed()) return; base.unmaximize(); carry(c, d); if (top) base.maximize(); }, 100);
  };

  const move = () => {
    if (!drag || base.isDestroyed() || ui.isDestroyed()) return;
    const c = screen.getCursorScreenPoint();
    if (!drag.moved) {
      if (Math.abs(c.x - drag.from.x) + Math.abs(c.y - drag.from.y) < 5) return;
      drag.moved = true;
      if (base.isMaximized()) { // pulling a maximized window down keeps the hand at the same spot along the top
        const old = base.getBounds(), n = base.getNormalBounds(), ratio = (drag.from.x - old.x) / old.width;
        drag.size = { width: n.width, height: n.height };
        drag.grab = { x: Math.round(n.width * ratio), y: Math.max(0, Math.min(drag.grab.y, 31)) };
        drag.maximized = true;
      }
    }
    if (!drag.maximized) carry(c, drag);
  };

  const bar = (e, what) => {
    if (!ours(e) || base.isDestroyed()) return;
    if (what === 'min') base.minimize();
    else if (what === 'max') { if (base.isFullScreen()) full(false); else if (base.isMaximized()) base.unmaximize(); else base.maximize(); }
    else if (what === 'close') base.close();
    else if (what === 'up') stop(true);
    else if (what === 'down' && !base.isFullScreen()) {
      stop(false);
      const from = screen.getCursorScreenPoint(), b = base.getBounds();
      drag = { from, moved: false, grab: { x: from.x - b.x, y: from.y - b.y }, size: { width: b.width, height: b.height }, timer: setInterval(move, 8) };
    }
  };

  const watch = (e, name, a) => { if (name === 'playerMode' && ours(e) && Array.isArray(a)) { playing = !!a[0]; tell(); } };

  ipcMain.on('bar', bar);
  ipcMain.on('do', watch);
  ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen'].forEach((n) => base.on(n, tell));
  w.on('did-finish-load', () => { playing = false; tell(); });
  ui.on('blur', () => stop(false));
  base.once('closed', () => { stop(false); ipcMain.removeListener('bar', bar); ipcMain.removeListener('do', watch); });
};

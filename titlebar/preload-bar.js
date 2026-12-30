
// ---- merged title bar (Windows) ----
if (process.platform === 'win32') (() => {
  const H = 32, send = (what) => ipcRenderer.send('bar', what);
  const icon = (d) => `<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1">${d}</svg>`;
  const ICONS = { min: icon('<path d="M0 5.5H10"/>'), max: icon('<rect x=".5" y=".5" width="9" height="9" rx="1.5"/>'), back: icon('<rect x=".5" y="2.5" width="7" height="7" rx="1.5"/><path d="M2.5 2.5V2A1.5 1.5 0 0 1 4 .5H8A1.5 1.5 0 0 1 9.5 2V6A1.5 1.5 0 0 1 8 7.5H7.5"/>'), close: icon('<path d="M.5.5L9.5 9.5M9.5.5L.5 9.5"/>') };
  let state = { max: false, full: false, playing: false }, box = null, maxButton = null, idle = 0, from = null, dragged = false;

  const wake = () => {
    if (!box) return;
    clearTimeout(idle); box.classList.remove('hide');
    if (state.playing) idle = setTimeout(() => box.classList.add('hide'), 2500); // out of the way while a film plays
  };
  const draw = () => { if (!box) return; box.style.display = state.full ? 'none' : 'flex'; maxButton.innerHTML = state.max ? ICONS.back : ICONS.max; wake(); };
  ipcRenderer.on('bar-state', (e, s) => { state = s; draw(); });

  const free = (e) => { // an empty spot along the top, not something the app wants clicked
    const t = e.target;
    return e.button === 0 && e.clientY < H && !state.full && t instanceof Element && !t.closest('#fi-bar,button,a,input,select,textarea,[role=button],[contenteditable]') && getComputedStyle(t).cursor !== 'pointer';
  };
  const end = () => { if (from) { from = null; send('up'); } };
  addEventListener('pointerdown', (e) => { dragged = false; if (free(e)) { from = { x: e.screenX, y: e.screenY, id: e.pointerId }; send('down'); } }, true);
  addEventListener('pointermove', (e) => {
    wake();
    if (!from) return;
    if (!(e.buttons & 1)) return end();
    if (!dragged && Math.abs(e.screenX - from.x) + Math.abs(e.screenY - from.y) >= 5) { dragged = true; try { document.documentElement.setPointerCapture(from.id); } catch (x) { /* gone already */ } }
  }, true);
  addEventListener('pointerup', end, true);
  addEventListener('pointercancel', end, true);
  addEventListener('dragstart', (e) => { if (from) e.preventDefault(); }, true);
  addEventListener('click', (e) => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('dblclick', (e) => { if (free(e)) send('max'); }, true);

  addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = '#fi-bar{position:fixed;top:0;right:0;display:flex;direction:ltr;z-index:2147483647;transition:opacity .25s;user-select:none}'
      + '#fi-bar i{width:46px;height:32px;display:flex;align-items:center;justify-content:center;color:#f4efe6;transition:background .15s}'
      + '#fi-bar i svg{opacity:.8;filter:drop-shadow(0 0 2px rgba(0,0,0,.8))}#fi-bar i:hover{background:rgba(255,255,255,.12)}#fi-bar i:hover svg{opacity:1}#fi-bar i.x:hover{background:#c42b1c}'
      + '#fi-bar.hide{opacity:0;pointer-events:none}';
    box = document.createElement('div'); box.id = 'fi-bar';
    const button = (what, label, cls) => {
      const b = document.createElement('i'); b.className = cls || ''; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = ICONS[what];
      ['pointerdown', 'mousedown'].forEach((n) => b.addEventListener(n, (e) => { e.preventDefault(); e.stopPropagation(); }));
      b.addEventListener('click', (e) => { e.stopPropagation(); send(what); });
      box.appendChild(b); return b;
    };
    button('min', 'تصغير'); maxButton = button('max', 'تكبير'); button('close', 'إغلاق', 'x');
    document.documentElement.append(css, box);
    draw();
  });
})();

// ---- merged title bar (Mac) ----
if (process.platform === 'darwin') (() => {
  let state = { full: false, playing: false }, strip = null, idle = 0, hidden = false;
  const buttons = (show) => { if (hidden === !show) return; hidden = !show; ipcRenderer.send('bar', show ? 'show' : 'hide'); };
  const wake = () => {
    clearTimeout(idle); buttons(true);
    if (state.playing && !state.full) idle = setTimeout(() => buttons(false), 2500); // out of the way while a film plays
  };
  const draw = () => { if (strip) strip.style.display = state.full ? 'none' : 'block'; wake(); };
  ipcRenderer.on('bar-state', (e, s) => { state = s; draw(); });
  addEventListener('mousemove', wake, true);

  addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    // the strip along the top moves the window; clicks on the app's own controls still reach them
    css.textContent = '#fi-drag{position:fixed;top:0;left:0;right:0;height:28px;z-index:2147483646;pointer-events:none;-webkit-app-region:drag}'
      + 'button,a,input,select,textarea,[role=button],[contenteditable]{-webkit-app-region:no-drag}';
    strip = document.createElement('div'); strip.id = 'fi-drag';
    document.documentElement.append(css, strip);
    draw();
  });
})();

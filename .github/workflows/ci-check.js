// node ci-check.js win|mac — asks the running app whether the title bar really is merged.
const mode = process.argv[2], wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ASK = mode === 'mac'
  ? "({ strip: !!document.getElementById('fi-drag'), titleBar: outerHeight - innerHeight })"
  : "({ buttons: (document.getElementById('fi-bar') || { children: [] }).children.length })";
const good = (v) => (mode === 'mac' ? v.strip && v.titleBar === 0 : v.buttons === 3);

async function ask() {
  const pages = (await (await fetch('http://127.0.0.1:9333/json/list')).json()).filter((t) => t.type === 'page' && t.url.startsWith('app://feelit/'));
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data).result.result.value); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: ASK, returnByValue: true } }));
  const v = await answer; ws.close(); return v;
}

(async () => {
  let last = 'the app never answered';
  for (let i = 0; i < 60; i++) {
    try { const v = await ask(); last = JSON.stringify(v); if (good(v)) { console.log('OK ' + mode + ' ' + last); process.exit(0); } } catch (e) { last = e.message; }
    await wait(1000);
  }
  console.error('FAILED ' + mode + ' ' + last); process.exit(1);
})();

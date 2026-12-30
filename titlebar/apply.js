'use strict';
// node apply.js ["<feel it folder, or feel it.app on a Mac>"] [--restore]
// Merges the title bar into an installed feel it. The original app.asar is kept next to it as app.asar.orig.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');

const args = process.argv.slice(2), restore = args.includes('--restore');
const home = args.find((a) => !a.startsWith('--')) || (process.platform === 'darwin' ? '/Applications/feel it.app' : path.join(process.env.LOCALAPPDATA || '', 'Programs', 'feel it'));
const bundle = fs.existsSync(path.join(home, 'Contents', 'Resources', 'app.asar')); // a Mac app
const asar = bundle ? path.join(home, 'Contents', 'Resources', 'app.asar') : path.join(home, 'resources', 'app.asar'), orig = asar + '.orig', MARK = "require('./titlebar')";

const BLOCK = 4194304, sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const integrity = (b) => { const blocks = []; for (let i = 0; i < b.length; i += BLOCK) blocks.push(sha(b.subarray(i, i + BLOCK))); if (!blocks.length) blocks.push(sha(b)); return { algorithm: 'SHA256', hash: sha(b), blockSize: BLOCK, blocks }; };
const headerHash = (file) => { const buf = fs.readFileSync(file); return sha(buf.subarray(16, 16 + buf.readUInt32LE(12))); };

function read(file) {
  const buf = fs.readFileSync(file), headerSize = buf.readUInt32LE(4), header = JSON.parse(buf.toString('utf8', 16, 16 + buf.readUInt32LE(12))), base = 8 + headerSize, files = new Map();
  const walk = (node, prefix) => { for (const [name, v] of Object.entries(node.files)) { if (v.files) walk(v, prefix + name + '/'); else if (!v.unpacked && !v.link) files.set(prefix + name, { entry: v, data: buf.subarray(base + Number(v.offset), base + Number(v.offset) + v.size) }); } };
  walk(header, '');
  return { header, files };
}

function write(file, { header, files }) {
  let offset = 0; const parts = [];
  for (const f of files.values()) { f.entry.offset = String(offset); f.entry.size = f.data.length; f.entry.integrity = integrity(f.data); offset += f.data.length; parts.push(f.data); }
  const json = Buffer.from(JSON.stringify(header)), aligned = Math.ceil(json.length / 4) * 4, head = Buffer.alloc(16 + aligned);
  head.writeUInt32LE(4, 0); head.writeUInt32LE(8 + aligned, 4); head.writeUInt32LE(4 + aligned, 8); head.writeUInt32LE(json.length, 12); json.copy(head, 16);
  fs.writeFileSync(file, Buffer.concat([head, ...parts]));
}

function once(text, find, put) {
  if (text.split(find).length !== 2) throw new Error(`this version of feel it changed, "${find}" was not found exactly once. Nothing was modified.`);
  return text.replace(find, () => put);
}

// A Mac app records the fingerprint of app.asar in Info.plist and is signed as a whole: both have to follow the change.
function seal(before) {
  if (!bundle) return;
  const plist = path.join(home, 'Contents', 'Info.plist');
  if (before && fs.existsSync(plist)) {
    const text = fs.readFileSync(plist, 'latin1');
    if (text.includes(before)) fs.writeFileSync(plist, text.split(before).join(headerHash(asar)), 'latin1');
  }
  if (process.platform !== 'darwin') return;
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--preserve-metadata=entitlements', home], { stdio: 'inherit' });
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', home], { stdio: 'inherit' });
}

const patched = () => read(asar).files.get('main.js').data.includes(MARK);

if (restore) {
  if (!patched()) console.log('Already original, nothing to do.');
  else { const before = headerHash(asar); fs.copyFileSync(orig, asar); seal(before); console.log('Original title bar restored.'); }
} else {
  const already = patched(), pack = read(already ? orig : asar);
  let main = pack.files.get('main.js').data.toString('utf8');
  main = once(main, 'frame = { ...b,', "frame = { ...b, ...(win ? { titleBarStyle: 'hidden' } : mac ? { titleBarStyle: 'hiddenInset' } : {}),");
  main = once(main, 'const w = ui.webContents;', `const w = ui.webContents;\n  if (win || mac) ${MARK}(base, ui, full);`);
  pack.files.get('main.js').data = Buffer.from(main);
  const preload = pack.files.get('preload.js');
  preload.data = Buffer.concat([preload.data, fs.readFileSync(path.join(__dirname, 'preload-bar.js'))]);
  pack.header.files['titlebar.js'] = {};
  pack.files.set('titlebar.js', { entry: pack.header.files['titlebar.js'], data: fs.readFileSync(path.join(__dirname, 'titlebar.js')) });
  const before = headerHash(asar);
  if (!already) fs.copyFileSync(asar, orig);
  write(asar + '.new', pack);
  fs.renameSync(asar + '.new', asar);
  seal(before);
  console.log('Title bar merged: ' + home);
}

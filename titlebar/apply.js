'use strict';
// node apply.js ["<feel it folder>"] [--restore]
// Merges the title bar into an installed feel it. The original app.asar is kept next to it as app.asar.orig.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const args = process.argv.slice(2), restore = args.includes('--restore');
const home = args.find((a) => !a.startsWith('--')) || path.join(process.env.LOCALAPPDATA, 'Programs', 'feel it');
const asar = path.join(home, 'resources', 'app.asar'), orig = asar + '.orig', MARK = "require('./titlebar')";

const BLOCK = 4194304, sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const integrity = (b) => { const blocks = []; for (let i = 0; i < b.length; i += BLOCK) blocks.push(sha(b.subarray(i, i + BLOCK))); if (!blocks.length) blocks.push(sha(b)); return { algorithm: 'SHA256', hash: sha(b), blockSize: BLOCK, blocks }; };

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

const patched = () => read(asar).files.get('main.js').data.includes(MARK);

if (restore) {
  if (!patched()) console.log('Already original, nothing to do.');
  else { fs.copyFileSync(orig, asar); console.log('Original title bar restored.'); }
} else {
  const already = patched(), pack = read(already ? orig : asar);
  let main = pack.files.get('main.js').data.toString('utf8');
  main = once(main, 'frame = { ...b,', "frame = { ...b, ...(win ? { titleBarStyle: 'hidden' } : {}),");
  main = once(main, 'const w = ui.webContents;', `const w = ui.webContents;\n  if (win) ${MARK}(base, ui, full);`);
  pack.files.get('main.js').data = Buffer.from(main);
  const preload = pack.files.get('preload.js');
  preload.data = Buffer.concat([preload.data, fs.readFileSync(path.join(__dirname, 'preload-bar.js'))]);
  pack.header.files['titlebar.js'] = {};
  pack.files.set('titlebar.js', { entry: pack.header.files['titlebar.js'], data: fs.readFileSync(path.join(__dirname, 'titlebar.js')) });
  if (!already) fs.copyFileSync(asar, orig);
  write(asar + '.new', pack);
  fs.renameSync(asar + '.new', asar);
  console.log('Title bar merged: ' + home);
}

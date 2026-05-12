#!/usr/bin/env node
/**
 * Build script for Bilibili Transcript Chrome Extension.
 * Generates icons and packages the extension as a ZIP file.
 * Uses only Node.js built-in modules — no external dependencies.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname);
const OUT_ZIP = path.join(ROOT, 'bilibili-transcript-ext.zip');
const ICON_DIR = path.join(ROOT, 'icons');

// ---------------------------------------------------------------------------
// PNG generation
// ---------------------------------------------------------------------------

function crc32(buf) {
  if (!crc32.table) {
    crc32.table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc32.table[i] = c;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crc32.table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(tag, data) {
  const tagBuf = Buffer.from(tag, 'ascii');
  const payload = Buffer.concat([tagBuf, data]);
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  tagBuf.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(payload), 8 + data.length);
  return result;
}

function makePng(size, r, g, b) {
  const rowLen = 1 + size * 3;
  const raw = Buffer.alloc(rowLen * size);
  for (let y = 0; y < size; y++) {
    const off = y * rowLen;
    raw[off] = 0;
    for (let x = 0; x < size; x++) {
      raw[off + 1 + x * 3] = r;
      raw[off + 1 + x * 3 + 1] = g;
      raw[off + 1 + x * 3 + 2] = b;
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIcons() {
  fs.mkdirSync(ICON_DIR, { recursive: true });
  for (const size of [16, 48, 128]) {
    const file = path.join(ICON_DIR, `icon-${size}.png`);
    fs.writeFileSync(file, makePng(size, 251, 114, 153));
    console.log(`  icons/icon-${size}.png`);
  }
}

// ---------------------------------------------------------------------------
// ZIP creation (using built-in zlib for deflate)
// ---------------------------------------------------------------------------

function dosDateTime() {
  const now = new Date();
  const time =
    (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date =
    ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  return { time, date };
}

function createZip(entries) {
  const localHeaders = [];
  const centralEntries = [];
  let offset = 0;
  const { time, date } = dosDateTime();

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data, { level: 6 });
    const usePlain = compressed.length >= data.length;
    const fileData = usePlain ? data : compressed;
    const method = usePlain ? 0 : 8;

    const crc = crc32(data);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);    // local file header signature
    local.writeUInt16LE(20, 4);             // version needed
    local.writeUInt16LE(0x800, 6);          // flags (UTF-8)
    local.writeUInt16LE(method, 8);         // compression method
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(fileData.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localHeaders.push(Buffer.concat([local, fileData]));

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);   // central dir signature
    central.writeUInt16LE(20, 4);            // version made by
    central.writeUInt16LE(20, 6);            // version needed
    central.writeUInt16LE(0x800, 8);         // flags (UTF-8)
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(fileData.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);            // extra
    central.writeUInt16LE(0, 32);            // comment
    central.writeUInt16LE(0, 34);            // disk start
    central.writeUInt16LE(0, 36);            // internal attr
    central.writeUInt32LE(0, 38);            // external attr
    central.writeUInt32LE(offset, 42);       // local header offset
    nameBuf.copy(central, 46);

    centralEntries.push(central);
    offset += local.length + fileData.length;
  }

  const centralDir = Buffer.concat(centralEntries);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);         // end of central dir signature
  eocd.writeUInt16LE(0, 4);                   // disk number
  eocd.writeUInt16LE(0, 6);                   // central dir start disk
  eocd.writeUInt16LE(centralEntries.length, 8);
  eocd.writeUInt16LE(centralEntries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localHeaders, centralDir, eocd]);
}

function collectFiles(dir, base) {
  const results = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    const rel = base ? `${base}/${entry}` : entry;
    if (fs.statSync(full).isDirectory()) {
      results.push(...collectFiles(full, rel));
    } else {
      results.push({ name: rel, data: fs.readFileSync(full) });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

console.log('Building Bilibili Transcript Extension...\n');

console.log('Step 1: Creating icons...');
createIcons();

console.log('\nStep 2: Packaging extension...');
const filesToPack = [
  { name: 'manifest.json', data: fs.readFileSync(path.join(ROOT, 'manifest.json')) },
  { name: 'background.js', data: fs.readFileSync(path.join(ROOT, 'background.js')) },
  { name: 'content.js', data: fs.readFileSync(path.join(ROOT, 'content.js')) },
  ...collectFiles(ICON_DIR, 'icons'),
];

const zipBuf = createZip(filesToPack);
fs.writeFileSync(OUT_ZIP, zipBuf);

const kb = (zipBuf.length / 1024).toFixed(1);
console.log(`\nDone! bilibili-transcript-ext.zip (${kb} KB)`);
console.log('\nTo install in Chrome / Edge:');
console.log('  1. Open chrome://extensions (or edge://extensions)');
console.log('  2. Enable "Developer mode"');
console.log('  3. Click "Load unpacked" and select the bilibili-transcript-ext/ folder');

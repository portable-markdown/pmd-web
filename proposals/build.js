// Builds the test documents of this directory from their sources in src, and
// says what the module makes of each: `bun proposals/build.js`. With `assets`,
// it makes the image assets of src/assets again first.
//
// A source is a PMD file in which a line can be one of these:
//   %FONTS r i b m        the @font-face rules of the faces named
//   %FONT-ASSETS r i b m  the asset sections of those faces, from the report
//                         sample of the specification
//   %INCLUDE <file>       a file of src/parts or of src/assets, as it is
import { deflateSync, crc32 } from 'node:zlib';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { compile, open } from '../pmd.js';

const here = new URL('./', import.meta.url);
const samples = new URL('../pmd-rs/spec/samples/', import.meta.url);

const FACES = {
  r: ['serif-regular', '"Noto Serif"', 400, 'normal'],
  i: ['serif-italic', '"Noto Serif"', 400, 'italic'],
  b: ['serif-bold', '"Noto Serif"', 700, 'normal'],
  m: ['mono-regular', '"Noto Sans Mono"', 400, 'normal'],
};

/** The asset sections of the report sample, by the name of the asset. */
async function sections() {
  const found = new Map();
  let name = null;
  let lines = [];
  for (const line of (await readFile(new URL('report.pmd', samples), 'utf8')).split('\n')) {
    if (line.startsWith('%PMD:')) {
      if (name) found.set(name, lines.join('\n'));
      name = line.startsWith('%PMD:asset ') ? line.split(' ')[1] : null;
      lines = [line];
    } else if (name) lines.push(line);
  }
  return found;
}

/** A part of a source that is in a file of its own. */
async function part(name) {
  const text = await readFile(new URL(`src/parts/${name}`, here), 'utf8').catch(() =>
    readFile(new URL(`src/assets/${name}`, here), 'utf8'));
  return text.replace(/\n$/, '');
}

/** The text of a test document, from the text of its source. */
async function build(source, fonts) {
  const out = [];
  for (const line of source.replace(/\n$/, '').split('\n')) {
    const [word, ...rest] = line.split(' ');
    if (word === '%FONTS') {
      const mono = rest.includes('m') ? ' and Noto Sans Mono' : '';
      out.push(
        `/* Fonts: Noto Serif${mono}, subsets for Latin text.`,
        '   Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic).',
        '   Licensed under the SIL Open Font License, Version 1.1: https://openfontlicense.org */',
      );
      for (const key of rest) {
        const [id, family, weight, style] = FACES[key];
        out.push(`@font-face { font-family: ${family}; src: url(asset:${id}); font-weight: ${weight}; font-style: ${style}; }`);
      }
    } else if (word === '%FONT-ASSETS') {
      for (const key of rest) out.push(fonts.get(FACES[key][0]));
    } else if (word === '%INCLUDE') {
      out.push(await part(rest[0]));
    } else out.push(line);
  }
  return `${out.join('\n')}\n`;
}

/** Makes the images of the test documents, each as an asset section. */
async function assets() {
  const be = (n) => Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    return Buffer.concat([be(data.length), body, be(crc32(body))]);
  };
  const pixels = (w, h, at) => {
    const rows = [];
    for (let y = 0; y < h; y++) {
      const row = Buffer.alloc(1 + w * 3);
      for (let x = 0; x < w; x++) row.set(at(x, y), 1 + x * 3);
      rows.push(row);
    }
    return deflateSync(Buffer.concat(rows), { level: 9 });
  };
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = (w, h) => chunk('IHDR', Buffer.concat([be(w), be(h), Buffer.from([8, 2, 0, 0, 0])]));
  const end = chunk('IEND', Buffer.alloc(0));
  const png = (w, h, at) => Buffer.concat([signature, header(w, h), chunk('IDAT', pixels(w, h, at)), end]);
  // An animated PNG: its first picture is also the one that a viewer without animation shows.
  const apng = (w, h, frames, ms) => {
    const control = (sequence) => chunk('fcTL', Buffer.concat([
      be(sequence), be(w), be(h), be(0), be(0), Buffer.from([ms >> 8, ms & 255, 0x03, 0xe8, 0, 0]),
    ]));
    const parts = [signature, header(w, h), chunk('acTL', Buffer.concat([be(frames.length), be(0)]))];
    let sequence = 0;
    frames.forEach((at, index) => {
      parts.push(control(sequence++));
      if (index === 0) parts.push(chunk('IDAT', pixels(w, h, at)));
      else parts.push(chunk('fdAT', Buffer.concat([be(sequence++), pixels(w, h, at)])));
    });
    return Buffer.concat([...parts, end]);
  };
  const WHITE = [255, 255, 255];
  const GREEN = [46, 110, 90];
  const BLUE = [26, 79, 139];
  const AMBER = [201, 122, 0];
  const disc = (colour) => (x, y) => ((x - 32) ** 2 + (y - 32) ** 2 < 26 ** 2 ? colour : WHITE);
  const square = (colour) => (x, y) => (x > 8 && x < 56 && y > 8 && y < 56 ? colour : WHITE);
  const images = {
    // A logo: a blue square with a white frame in it.
    logo: png(48, 48, (x, y) => (x > 7 && x < 40 && y > 7 && y < 40 && !(x > 13 && x < 34 && y > 13 && y < 34) ? WHITE : BLUE)),
    // A mark that says nothing: three bars.
    ornament: png(120, 12, (x, y) => (y > 3 && y < 8 && x % 40 > 6 && x % 40 < 34 ? GREEN : WHITE)),
    // An animation of two pictures, one each second: a green disc, then an amber square.
    moving: apng(64, 64, [disc(GREEN), square(AMBER)], 1000),
  };
  for (const [id, bytes] of Object.entries(images)) {
    const lines = bytes.toString('base64').match(/.{1,76}/g).join('\n');
    await writeFile(new URL(`src/assets/${id}.asset`, here), `%PMD:asset ${id} image/png base64\n${lines}\n`);
  }
}

if (process.argv.includes('assets')) await assets();
const module = await compile(await readFile(new URL('../pmd.wasm', import.meta.url)));
const fonts = await sections();
const names = (await readdir(new URL('src/', here))).filter((name) => name.endsWith('.src')).sort();
for (const name of names) {
  const text = await build(await readFile(new URL(`src/${name}`, here), 'utf8'), fonts);
  const file = name.replace(/\.src$/, '.pmd');
  await writeFile(new URL(file, here), text);
  const { valid, pages, problems } = (await open(text, module)).info;
  const codes = problems.map((problem) => problem.code).join(', ');
  console.log(`${file}: ${valid ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : 'no pages'}${codes ? ` (${codes})` : ''}`);
}

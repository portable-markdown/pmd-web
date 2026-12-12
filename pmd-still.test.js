// Checks that `pmd-still.js` makes an image one still picture, and leaves an
// image that does not move as it is.
//
//   bun run build && bun test

import { beforeAll, describe, expect, test } from 'bun:test';
import { compile, open } from './pmd.js';
import { stillPage, stillPng, stillSvg, svgSize } from './pmd-still.js';

const here = import.meta.dir;
let module;

beforeAll(async () => {
  module = await compile(await Bun.file(`${here}/pmd.wasm`).bytes());
});

/** The pages of a file of this repository, each as its SVG. */
async function pages(path) {
  const file = await open(await Bun.file(`${here}/${path}`).text(), module);
  return Array.from({ length: file.info.pages }, (_, index) => file.page(index));
}

const be = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type, data = []) => [...be(data.length), ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
const png = (...chunks) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);
const types = (bytes) => new TextDecoder('latin1').decode(bytes).match(/IHDR|acTL|fcTL|IDAT|fdAT|IEND/g);
const MOVING = png(chunk('IHDR', [1, 2, 3]), chunk('acTL', [0, 0, 0, 2]), chunk('fcTL', [1]), chunk('IDAT', [9, 9]), chunk('fcTL', [2]), chunk('fdAT', [8, 8, 8]), chunk('IEND'));
/** The images that a page holds, each as its bytes in a string. */
const images = (page) => (page.match(/data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]+/g) ?? []).map((url) => atob(url.split(',')[1]));

describe('an image', () => {
  test('an animated PNG is its static image', () => {
    expect(types(stillPng(MOVING))).toEqual(['IHDR', 'IDAT', 'IEND']);
    const plain = png(chunk('IHDR', [1, 2, 3]), chunk('IDAT', [9, 9]), chunk('IEND'));
    expect(stillPng(plain)).toBe(plain);
    expect(stillPng(plain.subarray(0, 20))).toEqual(plain.subarray(0, 20));
  });

  test('an SVG image loses what moves and what runs', () => {
    const moving = '<svg viewBox="0 0 1 1"><style>rect { animation: a 1s; }</style><script>x = "</svg>"</script><rect width="1" height="1"><animate attributeName="x" values="0;1" dur="1s"/><set attributeName="y" to="1"></set></rect><svg:animateTransform type="rotate"/></svg>';
    const calm = stillSvg(moving);
    expect(calm).not.toMatch(/<animate|<set|<script|<svg:animate/);
    expect(calm).toContain('<rect width="1" height="1"></rect>');
    expect(calm).toEndWith('animation:none!important;transition:none!important}</style></svg>');
    // A rule of the image that would win against the added one has no frames to play.
    const stubborn = stillSvg('<svg><style>@keyframes a { to { opacity: 0; } } #r { animation: a 1s !important; }</style><rect id="r"/></svg>');
    expect(stubborn).not.toMatch(/@keyframes/);
    const plain = '<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';
    expect(stillSvg(plain)).toBe(plain);
  });

  test('an SVG image is as large as its root element says', () => {
    expect(svgSize('<svg width="2in" height="24pt" viewBox="0 0 5 5">')).toEqual([192, 32]);
    expect(svgSize('<svg stroke-width="3" viewBox="0 0 130 60">')).toEqual([130, 60]);
    expect(svgSize('<svg width="100%" height="50">')).toBeNull();
  });
});

describe('a page', () => {
  test('its images are still, and it is otherwise as it was', () => {
    const moving = btoa(String.fromCharCode(...MOVING));
    const busy = btoa('<svg viewBox="0 0 1 1"><rect width="1" height="1"><animate attributeName="x" values="0;1" dur="1s"/></rect></svg>');
    const page = `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,${moving}"/><text>acTL</text><image href="data:image/svg+xml;base64,${busy}"/></svg>`;
    const calm = stillPage(page);
    expect(images(calm).length).toBe(2);
    expect(images(calm).some((image) => /acTL|fdAT|<animate/.test(image))).toBe(false);
    expect(calm.replace(/data:[^"]+/g, '')).toBe(page.replace(/data:[^"]+/g, ''));
  });

  test('a page with no image that moves is given back as it is', async () => {
    for (const page of await pages('pmd-rs/spec/samples/report.pmd')) expect(stillPage(page)).toBe(page);
  });

  test('the animated images of the test document are still on its pages', async () => {
    const drawn = await pages('proposals/05-images.pmd');
    const moves = (page) => images(page).some((image) => /acTL|fdAT|<animate|<script/.test(image));
    expect(drawn.some(moves)).toBe(true);
    for (const page of drawn) {
      const calm = stillPage(page);
      expect(moves(calm)).toBe(false);
      expect(images(calm).length).toBe(images(page).length);
      expect(calm.replace(/data:[^"]+/g, '')).toBe(page.replace(/data:[^"]+/g, ''));
    }
  });
});

// Makes the images of a file still pictures, as layout says they are: an
// image is painted from its asset alone, and nothing in it moves or runs.
//
//   import { stillPage } from './pmd-still.js';
//   const picture = stillPage(file.page(0));
//
// A browser shows a page as an SVG picture in an <img>. There it runs no
// script and takes nothing from outside the picture, but it plays an
// animated PNG, and it plays the animations of an SVG image. So the
// animation is taken out before the browser gets the picture.

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

function base64Of(bytes) {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** The chunks that make a PNG an animation. Without them it is its static image. */
const MOVING = new Set(['acTL', 'fcTL', 'fdAT']);

/**
 * A PNG without its animation: the image of its `IDAT` chunks, which a
 * decoder with no support for animation shows. A PNG that holds no
 * animation, and bytes that are no PNG, are given back as they are.
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
export function stillPng(bytes) {
  if (bytes.length < 8 || SIGNATURE.some((byte, at) => bytes[at] !== byte)) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept = [bytes.subarray(0, 8)];
  let moving = false;
  let at = 8;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + view.getUint32(at);
    if (end > bytes.length) return bytes;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (MOVING.has(type)) moving = true;
    else kept.push(bytes.subarray(at, end));
    at = end;
  }
  if (!moving || at !== bytes.length) return bytes;
  const out = new Uint8Array(kept.reduce((sum, chunk) => sum + chunk.length, 0));
  let to = 0;
  for (const chunk of kept) {
    out.set(chunk, to);
    to += chunk.length;
  }
  return out;
}

const NAME = '(?:[\\w-]+:)?(?:animate\\w*|set|discard|script)';
const ELEMENT = new RegExp(`<(${NAME})(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^>"'])*?(?:/>|>[\\s\\S]*?</\\1\\s*>)`, 'g');
const CALM = '<style>*,*::before,*::after{animation:none!important;transition:none!important}</style>';

/**
 * An SVG image without what moves or runs in it: its `script` elements, its
 * animation elements such as `animate` and `set`, and the animations and
 * transitions of its CSS. An image with none of them is given back as it is.
 * @param {string} svg
 * @returns {string}
 */
export function stillSvg(svg) {
  const moving = /<(?:[\w-]+:)?(?:animate|set|discard|script)|animation|transition|@keyframes/.test(svg);
  if (!moving) return svg;
  // A rule of the image that is more specific than the one added below, and
  // marked important, would still win. So the frames of each animation are
  // put in a rule that no browser knows, and an animation with no frames
  // does not move.
  const still = svg.replace(ELEMENT, '').replace(/@(?:-[a-z]+-)?keyframes\b/gi, '@-still-keyframes');
  // The rule comes last in the image, so no rule of the image is after it.
  const close = still.lastIndexOf('</');
  return close < 0 ? still : `${still.slice(0, close)}${CALM}${still.slice(close)}`;
}

const UNITS = { px: 1, pt: 96 / 72, in: 96, mm: 96 / 25.4, cm: 96 / 2.54 };

/**
 * How wide and how high an SVG image is, in `px`, as layout takes it: from
 * the `width` and `height` of its root element if both are lengths, and
 * otherwise from its `viewBox`. Gives null for an image with neither.
 * @param {string} svg
 * @returns {[number, number] | null}
 */
export function svgSize(svg) {
  const root = svg.match(/<svg\b(?:"[^"]*"|'[^']*'|[^>"'])*>/)?.[0];
  if (!root) return null;
  const said = (name) => root.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`))?.[1];
  const length = (value) => {
    const found = value?.trim().match(/^(\d*\.?\d+)(px|pt|in|mm|cm)?$/);
    return found ? Number(found[1]) * UNITS[found[2] ?? 'px'] : null;
  };
  const [width, height] = [length(said('width')), length(said('height'))];
  if (width && height) return [width, height];
  const box = said('viewBox')?.trim().split(/[\s,]+/).map(Number);
  return box?.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : null;
}

/** An asset as a still picture: `bytes` of the media type `type`. */
export function still(type, bytes) {
  if (type === 'image/png') return stillPng(bytes);
  if (type === 'image/svg+xml') {
    const svg = new TextDecoder().decode(bytes);
    const calm = stillSvg(svg);
    return calm === svg ? bytes : new TextEncoder().encode(calm);
  }
  return bytes;
}

/**
 * The picture of a page with every image in it still. `svg` is a page as
 * `PmdFile.page` gives it, which holds each image as a `data:` URL.
 * @param {string} svg
 * @returns {string}
 */
export function stillPage(svg) {
  return svg.replace(/data:(image\/(?:png|svg\+xml));base64,([A-Za-z0-9+/=]+)/g, (whole, type, data) => {
    let bytes;
    try {
      bytes = bytesOf(data);
    } catch {
      return whole;
    }
    const calm = still(type, bytes);
    return calm === bytes ? whole : `data:${type};base64,${base64Of(calm)}`;
  });
}

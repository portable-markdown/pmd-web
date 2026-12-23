// Opens PMD files with the reference implementation, which `pmd.wasm` holds.
//
//   import { open } from './pmd.js';
//   const file = await open(text);
//   file.info.pages; file.page(0); file.pdf();
//
// The module is compiled once. Every open file has an instance of its own,
// so files do not share memory, and a file is freed when nothing holds it.

let compiled;

/**
 * Compiles the module, once. `source` is where `pmd.wasm` is, or its bytes.
 * @param {URL | string | BufferSource} [source]
 * @returns {Promise<WebAssembly.Module>}
 */
export function compile(source = new URL("./pmd.wasm", import.meta.url)) {
  if (!compiled) {
    compiled =
      source instanceof ArrayBuffer || ArrayBuffer.isView(source)
        ? WebAssembly.compile(source)
        : fetched(source);
    compiled.catch(() => {
      compiled = undefined;
    });
  }
  return compiled;
}

/** Fetches and compiles the module, whatever type the server says it is. */
async function fetched(source) {
  const response = await fetch(source);
  if (!response.ok)
    throw new Error(`pmd.wasm: the server answered ${response.status}.`);
  const streamed = response.headers
    .get("content-type")
    ?.startsWith("application/wasm");
  if (streamed) return WebAssembly.compileStreaming(response);
  return WebAssembly.compile(await response.arrayBuffer());
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** An open file. */
export class PmdFile {
  #exports;

  /**
   * What the file says before any of its pages: `valid`, `problems`, `title`,
   * `lang`, `pages`, `width` and `height` in points, `labels`, `faces`,
   * `anchors`, `outline`, and `recorded` if the file has a layout section.
   * `stale` says that the section is not the layout of the document: the
   * pages are then what the section says, `problems` says where the two
   * part, and `pdf()` throws.
   */
  info;

  constructor(exports, bytes) {
    this.#exports = exports;
    this.#give(bytes);
    this.info = JSON.parse(decoder.decode(this.#answer("pmd_open")));
  }

  /** Writes what the next call reads into the memory of the module. */
  #give(bytes) {
    const at = this.#exports.pmd_input(bytes.length);
    new Uint8Array(this.#exports.memory.buffer, at, bytes.length).set(bytes);
  }

  /** Calls a function of the module and gives a copy of its answer. */
  #answer(name, ...args) {
    const exports = this.#exports;
    const ok = exports[name](...args);
    // The memory may have grown during the call, so it is looked up after it.
    const at = exports.pmd_result();
    const bytes = new Uint8Array(
      exports.memory.buffer,
      at,
      exports.pmd_result_len(),
    ).slice();
    if (!ok) throw new Error(decoder.decode(bytes));
    return bytes;
  }

  /** A page as an SVG document. Pages are counted from zero. */
  page(index) {
    return decoder.decode(this.#answer("pmd_page", index));
  }

  /**
   * The words, links and form fields of a page. A word is `[face, x,
   * baseline, size, text]`, a link is `[target, x, y, width, height]` and a
   * field is `[name, kind, option, value, x, y, width, height, face, size]`,
   * in points. The kind is `field`, `check` or `choice`, the option is the
   * value a choice stands for, and the value is what the form section holds.
   */
  text(index) {
    return JSON.parse(decoder.decode(this.#answer("pmd_text", index)));
  }

  /** The font file of a face, as the document embeds it. */
  face(index) {
    return this.#answer("pmd_face", index);
  }

  /** The pages as a PDF file. */
  pdf() {
    return this.#answer("pmd_pdf");
  }

  /** The structure of the document, as an object. */
  json() {
    return JSON.parse(decoder.decode(this.#answer("pmd_json")));
  }

  /** The file with the layout of its document in its layout section. */
  recorded() {
    return decoder.decode(this.#answer("pmd_recorded"));
  }

  /**
   * The text of the file with a form field filled in, and nothing else
   * changed but its layout section, if it has one, which is recorded again.
   * An empty value empties the field. This file stays as it is.
   */
  fill(name, value) {
    this.#give(encoder.encode(`${name}\n${value}`));
    return decoder.decode(this.#answer("pmd_fill"));
  }

  /**
   * The text of the file with every cell that a formula is about holding
   * what the formula gives, and its layout section, if it has one, recorded
   * again. This file stays as it is.
   */
  recalculate() {
    return decoder.decode(this.#answer("pmd_recalculate"));
  }

  /** The layout section that the layout of the document gives. */
  record() {
    return decoder.decode(this.#answer("pmd_record"));
  }
}

/**
 * Opens a file. `source` is its text or its bytes.
 * @param {string | Uint8Array} source
 * @param {WebAssembly.Module} [module]
 * @returns {Promise<PmdFile>}
 */
export async function open(source, module) {
  const bytes = typeof source === "string" ? encoder.encode(source) : source;
  const instance = await WebAssembly.instantiate(
    module ?? (await compile()),
    {},
  );
  return new PmdFile(instance.exports, bytes);
}

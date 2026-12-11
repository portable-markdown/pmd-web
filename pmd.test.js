// Checks the WebAssembly module: it must lay the samples out as the native
// build does, down to the byte of the layout section.
//
//   bun run build && bun test

import { beforeAll, expect, test } from 'bun:test';
import { compile, open } from './pmd.js';

const here = import.meta.dir;
let module;

beforeAll(async () => {
  module = await compile(await Bun.file(`${here}/pmd.wasm`).bytes());
});

test.each(['article', 'report', 'invoice', 'form'])('%s is laid out as the native build lays it out', async (name) => {
  const source = await Bun.file(`${here}/pmd-rs/spec/samples/${name}.pmd`).text();
  const recorded = `${here}/pmd-rs/crates/pmd-layout/tests/recorded/${name}.layout`;
  const file = await open(source, module);
  expect(file.info.valid).toBe(true);
  expect(file.record() + '\n').toBe(await Bun.file(recorded).text());
  expect(new TextDecoder().decode(file.pdf().subarray(0, 8))).toBe('%PDF-1.7');
  expect(file.page(0)).toStartWith('<svg ');
  expect(file.text(0).words.length).toBeGreaterThan(0);
  expect(file.face(0).length).toBeGreaterThan(0);
});

test('a file that is not valid says why', async () => {
  const file = await open('%PMD-0.1\n%PMD:body\nText.\n', module);
  expect(file.info.valid).toBe(false);
  expect(file.info.problems[0].code).toBe('missing-end');
  expect(() => file.pdf()).toThrow();
});

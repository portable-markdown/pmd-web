// Checks the WebAssembly module: it must lay the samples out as the native
// build does, down to the byte of the layout section.
//
//   bun run build && bun test

import { beforeAll, expect, test } from "bun:test";
import { compile, open } from "./pmd.js";

const here = import.meta.dir;
let module;

beforeAll(async () => {
  module = await compile(await Bun.file(`${here}/pmd.wasm`).bytes());
});

test.each(["article", "report", "invoice", "form"])(
  "%s is laid out as the native build lays it out",
  async (name) => {
    const source = await Bun.file(
      `${here}/pmd-rs/spec/samples/${name}.pmd`,
    ).text();
    const recorded = `${here}/pmd-rs/crates/pmd-layout/tests/recorded/${name}.layout`;
    const file = await open(source, module);
    expect(file.info.valid).toBe(true);
    expect(file.record() + "\n").toBe(await Bun.file(recorded).text());
    expect(new TextDecoder().decode(file.pdf().subarray(0, 8))).toBe(
      "%PDF-1.7",
    );
    expect(file.page(0)).toStartWith("<svg ");
    expect(file.text(0).words.length).toBeGreaterThan(0);
    expect(file.face(0).length).toBeGreaterThan(0);
  },
);

test("a file that is not valid says why", async () => {
  const file = await open("%PMD-0.1\n%PMD:body\nText.\n", module);
  expect(file.info.valid).toBe(false);
  expect(file.info.problems[0].code).toBe("missing-end");
  expect(() => file.pdf()).toThrow();
});

test("a form field is filled in, and nothing but the form section changes", async () => {
  const source = await Bun.file(`${here}/pmd-rs/spec/samples/form.pmd`).text();
  const file = await open(source, module);
  const fields = file.text(0).fields;
  expect(fields[0].slice(0, 4)).toEqual([
    "full-name",
    "field",
    null,
    "Ada Lovelace",
  ]);
  expect(fields.map((field) => field[1])).toContain("check");

  const filled = file.fill("organisation", "Analytical Engines");
  const form = source.indexOf("%PMD:form");
  expect(filled.slice(0, form)).toBe(source.slice(0, form));
  expect(filled.slice(form)).toContain(
    "\norganisation: Analytical Engines\n%PMD:end\n",
  );
  expect((await open(filled, module)).info.valid).toBe(true);
  // The open file is as it was.
  expect(file.fill("organisation", "")).toBe(source);
});

test("a table is worked out again after one of its numbers is changed", async () => {
  const source = await Bun.file(
    `${here}/pmd-rs/spec/samples/invoice.pmd`,
  ).text();
  const changed = source.replace(
    "|   20 |      61.90 |",
    "|   21 |      61.90 |",
  );
  const file = await open(changed, module);
  expect(file.info.problems.map((problem) => problem.code)).toEqual([
    "wrong-value",
  ]);
  const settled = file.recalculate();
  expect(settled).toContain(
    "| Total due            |    < |          < |  8203.16 |",
  );
  expect((await open(settled, module)).info.valid).toBe(true);
  expect((await open(source, module)).recalculate()).toBe(source);
});

test("a layout section that is not the layout of the document is told apart", async () => {
  const source = await Bun.file(`${here}/pmd-rs/spec/samples/form.pmd`).text();
  const recorded = (await open(source, module)).recorded();
  const whole = await open(recorded, module);
  expect([
    whole.info.recorded,
    whole.info.stale,
    whole.info.problems.length,
  ]).toEqual([true, false, 0]);

  // An answer is changed by hand: the pages are still those of the section.
  const file = await open(
    recorded.replace(
      "\nfull-name: Ada Lovelace\n",
      "\nfull-name: Grace Hopper\n",
    ),
    module,
  );
  expect([file.info.valid, file.info.stale]).toEqual([true, true]);
  expect(file.info.problems.map((problem) => problem.code)).toEqual([
    "stale-layout",
  ]);
  expect(file.page(0)).toBe(whole.page(0));
  expect(file.json().form[0]).toEqual(["full-name", "Grace Hopper"]);
  expect(() => file.pdf()).toThrow("not the layout");

  const again = await open(file.recorded(), module);
  expect([again.info.valid, again.info.stale]).toEqual([true, false]);
  expect(again.page(0)).not.toBe(whole.page(0));

  // A field that is filled in takes the layout section with it.
  const filled = await open(
    whole.fill("organisation", "Analytical Engines"),
    module,
  );
  expect([filled.info.recorded, filled.info.stale]).toEqual([true, false]);
});

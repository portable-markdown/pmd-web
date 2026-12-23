// Goes through the viewer in real browser engines.
//
//   bun run browsers                 Chrome, WebKit (on a Mac) and Firefox
//   bun run browsers webkit firefox  only these
//
// It serves the page of this repository on a free port, opens it in each
// engine without a window, and fails if a check fails. What is checked is in
// checks.js. Chrome and WebKit, which is the engine of Safari, are views of
// Bun.WebView. Firefox is a FirefoxView, which has the same shape.
//
// Another page that holds the viewer can be gone through in the same way:
// `across` opens it in the engines, and `viewer` is the checks of this file.

import { serve } from "../serve.js";
import { checks, ends, ready, selected } from "./checks.js";
import { FirefoxView } from "./firefox.js";

const [width, height] = [1440, 1000];
const engines = {
  chrome: () => new Bun.WebView({ backend: "chrome", width, height }),
  webkit: () => new Bun.WebView({ backend: "webkit", width, height }),
  firefox: () => new FirefoxView({ width, height }),
};

/**
 * The checks of the viewer. `call` runs a function inside the page and gives
 * its answer, and `view` is the page. Gives `[{ name, ok, said }]`.
 */
export async function viewer(call, view) {
  // The clicks are the engine's own, so this is a selection as a reader makes it.
  const { from, to } = JSON.parse(await call(ends));
  await view.click(...from);
  await view.click(...to, { modifiers: ["Shift"] });
  const text = await call(selected);
  const whole =
    text.includes("A page that does not move") &&
    text.includes("A sample of running text");
  const selection = {
    name: "a click and a shift-click select the text of the page",
    ok: whole,
    said: `it selected ${JSON.stringify(text.slice(0, 80))}`,
  };
  return [selection, ...JSON.parse(await call(checks))];
}

/**
 * Opens the page at `url` in each engine that is asked for, goes through it
 * with `through(call, view)`, and prints what the checks found. Gives the
 * number of checks that failed.
 */
export async function across(url, through, asked = process.argv.slice(2)) {
  const here = Object.keys(engines).filter(
    (name) => name !== "webkit" || process.platform === "darwin",
  );
  const strange = asked.filter((name) => !(name in engines));
  if (strange.length) {
    console.error(
      `Not an engine that is known here: ${strange.join(", ")}. There are ${Object.keys(engines).join(", ")}.`,
    );
    return strange.length;
  }
  let failures = 0;
  for (const name of asked.length ? asked : here) {
    const results = [];
    let said = name;
    try {
      await using view = engines[name]();
      await view.navigate(url);
      const call = (inPage) => view.evaluate(`(${inPage})()`);
      said = `${name}: ${await call(ready)}`;
      results.push(...(await through(call, view)));
    } catch (error) {
      results.push({
        name: "the engine was driven to the end",
        ok: false,
        said: error.message,
      });
    }
    console.log(said);
    for (const { name: step, ok, said } of results) {
      console.log(
        `  ${ok ? "ok    " : "FAILED"} ${step}${ok || !said ? "" : `: ${said}`}`,
      );
      if (!ok) failures++;
    }
  }
  if (failures)
    console.error(
      `\n${failures} ${failures === 1 ? "check" : "checks"} failed.`,
    );
  return failures;
}

if (import.meta.main) {
  const server = serve(0);
  const failures = await across(`http://localhost:${server.port}/`, viewer);
  server.stop(true);
  process.exit(failures ? 1 : 0);
}

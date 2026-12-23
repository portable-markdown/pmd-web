// Serves the viewer to this machine: the files of this directory, and the
// samples of the specification at /samples/.
//
//   bun run serve
//
// A page of another repository is served with the viewer if `serve` is given
// its directory: the files of that directory come before the ones here.

import { stat } from "node:fs/promises";
import { join, sep } from "node:path";

const here = import.meta.dir;
const samples = join(here, "pmd-rs", "spec", "samples");

/** The file of a directory that an address stands for, if it is inside it. */
function inside(root, pathname) {
  const path = join(root, pathname);
  return path === root || path.startsWith(root + sep) ? path : null;
}

async function answer(request, page) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const sample = pathname.startsWith("/samples/");
  const places = sample
    ? [inside(samples, pathname.slice("/samples".length))]
    : [page && inside(page, pathname), inside(here, pathname)];
  for (let path of places) {
    if (!path) continue;
    const found = await stat(path).catch(() => null);
    if (found?.isDirectory()) {
      if (!pathname.endsWith("/"))
        return Response.redirect(`${pathname}/`, 302);
      path = join(path, "index.html");
    }
    const file = Bun.file(path);
    // A file that was changed is read again by the browser.
    if (await file.exists())
      return new Response(file, { headers: { "Cache-Control": "no-cache" } });
  }
  return new Response("Not found", { status: 404 });
}

/**
 * Starts the server. Without a port it takes `$PORT`, or 3000. With 0 it
 * takes one that is free. `page` is the directory of a page to serve with
 * the viewer.
 */
export function serve(port, page) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    fetch: (request) => answer(request, page),
  });
}

if (import.meta.main) {
  console.log(`The page is at http://localhost:${serve().port}/`);
}

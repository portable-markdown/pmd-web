# Portable Markdown on the web

A viewer for [Portable Markdown](https://github.com/portable-markdown/spec) files that runs in a browser, on the reference implementation compiled to WebAssembly. It has no dependencies and no build step other than compiling the module. Its scripts and its tests run with [Bun](https://bun.sh).

| File | What it is |
|:--|:--|
| `pmd.wasm` | The `pmd-web` crate of the implementation, compiled. `bun run build` builds it. It is not in the repository. |
| `pmd.js` | Opens a file with the module and gives its pages as SVG, its text, its fonts and its PDF. It also fills in a form field and works the tables out again. |
| `pmd-read.js` | Works out what a file says to a reader who does not see its pages: the body as a tree of HTML elements, the part of the body that each word and each link box of a page belongs to, the names of the form fields, and the warnings for a valid file. It uses no DOM, so it runs in a test. |
| `pmd-view.js` | The `<pmd-view>` element, which shows a file on a page: `<pmd-view src="report.pmd"></pmd-view>`. With `editable`, a reader can change the text and the pages follow. A form is filled in on its pages, and a table whose numbers no longer agree with its formulas is worked out again at a click. |
| `index.html` | A bare page that shows the samples of the specification in the viewer. |
| `proposals/` | A [test document](proposals/README.md) for each accessibility proposal for the specification. |

## The implementation

The implementation is in the `pmd-rs` directory, which is the [`pmd-rs`](https://github.com/portable-markdown/pmd-rs) repository as a submodule. The specification and its samples are a submodule of that one. The module is built from the first and the tests read the second, so clone with both:

```
git clone --recurse-submodules https://github.com/portable-markdown/pmd-web.git
```

In a clone without them, run `git submodule update --init --recursive`.

## Build and test

```
rustup target add wasm32-unknown-unknown
bun run build
bun test
```

`bun run build` compiles the module, which needs Rust. `bun test` checks that the module lays the samples out as the native build does, and that `pmd-read.js` reads the samples and the documents of `proposals` as it should.

`bun run check`, or `bun check`, goes through the formatting of the scripts and then runs the tests. `bun run format` formats them. There is no type check, because the scripts are plain JavaScript.

`bun run serve` serves the page to this machine and prints its address. The samples of the specification are at `/samples/`. A page of another repository can be served with the viewer: `serve(port, directory)` in `serve.js` serves the files of the directory before its own.

`bun run browsers` goes through the viewer in Chrome, WebKit and Firefox, and fails if a check fails: it selects text with the mouse, changes the source and the style, follows a link, works the invoice out again and fills in the form. `bun run browsers webkit` runs one of them. None opens a window. Chrome and WebKit, the engine of Safari, are driven by [`Bun.WebView`](https://bun.com/docs/runtime/webview), which is experimental, and has WebKit on a Mac only. Firefox is driven by `browsers/firefox.js`, which has the same shape.

## Licence

MIT. See [`LICENSE`](LICENSE).

# Portable Markdown on the web

A viewer for [Portable Markdown](https://github.com/portable-markdown/spec) files that runs in a browser, on the reference implementation compiled to WebAssembly. It has no dependencies and no build step other than compiling the module. Its scripts and its tests run with [Bun](https://bun.sh).

| File | What it is |
|:--|:--|
| `pmd.wasm` | The `pmd-web` crate of the implementation, compiled. `bun run build` builds it. It is not in the repository. |
| `pmd.js` | Opens a file with the module and gives its pages as SVG, its text, its fonts and its PDF. It also fills in a form field and works the tables out again. |
| `pmd-read.js` | Works out what a file says to a reader who does not see its pages: the body as a tree of HTML elements, the part of the body that each word and each link box of a page belongs to, the names of the form fields, and the warnings for a valid file. It uses no DOM, so it runs in a test. |
| `pmd-view.js` | The `<pmd-view>` element, which shows a file on a page: `<pmd-view src="report.pmd"></pmd-view>`. With `editable`, a reader can change the text and the pages follow. A form is filled in on its pages, and a table whose numbers no longer agree with its formulas is worked out again at a click. |
| `pmd-still.js` | Makes an image one still picture, for the pages and for the reading view: an animated PNG without its animation, and an SVG image without its animations and its scripts. |
| `index.html` | A bare page that shows the samples of the specification in the viewer. |
| `proposals/` | A test document for each [accessibility proposal](proposals/README.md) for the specification, and a page that shows them in the viewer. |

## The viewer and a reader who does not see the pages

The pages of a file are pictures. Over each picture the viewer puts the text of the page, so that it can be selected, searched and read aloud. That text is in the order of the body, a heading in it has its level, a link is one link with the name that the body gives it, and a form field is named by its label.

The `Reading` button shows the body as one column of text beside the pages, or in their place: `<pmd-view panes="reading pages">`. The names for `panes` are `source`, `reading` and `pages`. The reading view has the structure of the body: headings, lists, tables with their header cells, figures, notes and the form, which can be filled in there. It shows where each page starts. A reader chooses its font, its text size, the space between lines and letters, the width of the column and its colours under `How the text looks`, and the browser keeps the choices. A file that cannot be laid out but whose text can be read has a reading view and no pages.

The `Size of the pages` control makes the pages larger than the pane, up to 400%.

The `warnings` property of the element lists what a valid file does not give to some readers, such as no title, no language, a first heading that is not of level 1, a heading that skips a level or a link with no name. Each is `{ code, line, message }`. The viewer shows the list when the source is open.

## The implementation

The implementation is in the `pmd-rs` directory, which is the [`pmd-rs`](https://github.com/portable-markdown/pmd-rs) repository as a submodule. The specification and its samples are a submodule of that one. The module is built from the first and the tests read the second, so clone with both:

```
git clone --recurse-submodules git@github.com:portable-markdown/pmd-web.git
```

In a clone without them, run `git submodule update --init --recursive`.

## Build and test

```
rustup target add wasm32-unknown-unknown
bun run build
bun test
```

`bun run build` compiles the module, which needs Rust. `bun test` checks that the module lays the samples out as the native build does, and that `pmd-read.js` reads the samples and the documents of `proposals` as it should.

`bun run serve` serves the page to this machine and prints its address. The samples of the specification are at `/samples/`. A page of another repository can be served with the viewer: `serve(port, directory)` in `serve.js` serves the files of the directory before its own.

`bun run browsers` goes through the viewer in Chrome, WebKit and Firefox, and fails if a check fails: it selects text with the mouse, makes the pages larger, changes the source and the style, follows a link, works the invoice out again, fills in the form on its pages and in the reading view, and changes how the reading view looks. `bun run browsers webkit` runs one of them. None opens a window. Chrome and WebKit, the engine of Safari, are driven by [`Bun.WebView`](https://bun.com/docs/runtime/webview), which is experimental, and has WebKit on a Mac only. Firefox is driven by `browsers/firefox.js`, which has the same shape.

## Licence

MIT. See [`LICENSE`](LICENSE).

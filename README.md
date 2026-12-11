# Portable Markdown on the web

A viewer for [Portable Markdown](https://github.com/portable-markdown/spec) files that runs in a browser, on the reference implementation compiled to WebAssembly. It has no dependencies and no build step other than compiling the module. Its scripts and its tests run with [Bun](https://bun.sh).

| File | What it is |
|:--|:--|
| `pmd.wasm` | The `pmd-web` crate of the implementation, compiled. `bun run build` builds it. It is not in the repository. |
| `pmd.js` | Opens a file with the module and gives its pages as SVG, its text, its fonts and its PDF. |
| `pmd-view.js` | The `<pmd-view>` element, which shows a file on a page: `<pmd-view src="report.pmd"></pmd-view>`. |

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

`bun run build` compiles the module, which needs Rust. `bun test` checks that the module lays the samples out as the native build does.

## Licence

MIT. See [`LICENSE`](LICENSE).

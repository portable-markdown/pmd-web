#!/bin/sh
# Builds the WebAssembly module that pmd.js loads, as pmd.wasm, from the
# implementation in the pmd-rs directory.
set -e
cd "$(dirname "$0")/pmd-rs"
cargo build -p pmd-web --target wasm32-unknown-unknown --release
cp target/wasm32-unknown-unknown/release/pmd_web.wasm ../pmd.wasm
ls -l ../pmd.wasm | awk '{ print "pmd.wasm: " $5 " bytes" }'

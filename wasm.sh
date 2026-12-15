#!/bin/sh
set -eu
export PATH="$PWD/target/bin:$PATH"
if [ -d target/sysroot/lib/rustlib/wasm32-unknown-unknown ]; then
  export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--sysroot=$PWD/target/sysroot"
fi
cargo build --locked --lib --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/spm.wasm --target web --out-dir web/pkg

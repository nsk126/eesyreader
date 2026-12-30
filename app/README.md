# eesyreader desktop reader

A Tauri 2 window with the papers in the repo's `papers/` folder on the left and a PDF reader on the right.
Titles come from the repo's `library/graph.json` when the paper is in it, otherwise the file name is shown.

Needs Node 24+ and Rust (on Windows, also the VS Build Tools with C++; on macOS, the Xcode command line tools).

```
npm install
npm run tauri dev       # open the app
npm run build           # type-check and build the front end
cd src-tauri && cargo test --lib
```

The papers folder is fixed to `../papers` at build time; this is a development setup, not an installer yet.

mod papers;

use std::path::Path;

// shortcut: fixed to the repo's papers/ and graph.json (dev setup); becomes a user-chosen library folder with file import.
const PAPERS_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../papers");
const GRAPH_FILE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../graph.json");

#[tauri::command]
fn list_papers() -> Vec<papers::Paper> {
    papers::list_papers_in(Path::new(PAPERS_DIR), Path::new(GRAPH_FILE))
}

/// The PDF's bytes as a raw binary response (an ArrayBuffer in JS), not a JSON array.
#[tauri::command]
fn read_paper(file: String) -> Result<tauri::ipc::Response, String> {
    if !papers::is_safe_pdf_name(&file) {
        return Err(format!("not a paper file name: {file}"));
    }
    std::fs::read(Path::new(PAPERS_DIR).join(&file))
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![list_papers, read_paper])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

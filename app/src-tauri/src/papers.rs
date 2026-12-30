use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Serialize)]
pub struct Paper {
    pub file: String,
    pub title: String,
}

/// Every PDF in `dir`, titled from graph.json (matched by arXiv id = file stem), sorted by title.
pub fn list_papers_in(dir: &Path, graph: &Path) -> Vec<Paper> {
    let titles = graph_titles(graph);
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut papers: Vec<Paper> = entries
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|f| is_safe_pdf_name(f))
        .map(|file| {
            let title = titles.get(&file[..file.len() - 4]).cloned().unwrap_or_else(|| file.clone()); // stem: ".pdf" in any case is 4 bytes
            Paper { file, title }
        })
        .collect();
    papers.sort_by_key(|p| p.title.to_lowercase());
    papers
}

/// arXiv id -> title, from graph.json's papers map. Missing or unreadable graph gives no titles.
fn graph_titles(graph: &Path) -> HashMap<String, String> {
    let json: serde_json::Value = std::fs::read_to_string(graph)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    json["papers"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, p)| Some((p["arxiv"].as_str()?.to_string(), p["title"].as_str()?.to_string())))
        .collect()
}

/// A bare `*.pdf` file name (any case): nothing that could reach outside the papers folder (`:` blocks Windows `C:x.pdf`).
pub fn is_safe_pdf_name(name: &str) -> bool {
    let ext = name.len().checked_sub(4).and_then(|i| name.get(i..)); // None when too short or not on a char boundary
    name.len() > 4 && ext.is_some_and(|e| e.eq_ignore_ascii_case(".pdf")) && !name.contains(['/', '\\', ':']) && !name.contains("..")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn library(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("eesyreader-test-{name}"));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("papers")).unwrap();
        for f in ["a.pdf", "2507.13097.pdf", "notes.txt"] {
            fs::write(dir.join("papers").join(f), b"x").unwrap();
        }
        fs::write(
            dir.join("graph.json"),
            r#"{"papers":{"s2id":{"title":"GraspGen: X","arxiv":"2507.13097"},"other":{"title":"Unrelated","arxiv":null}},"cites":[]}"#,
        )
        .unwrap();
        dir
    }

    #[test]
    fn uses_graph_titles() {
        let dir = library("titles");
        let papers = list_papers_in(&dir.join("papers"), &dir.join("graph.json"));
        let p = papers.iter().find(|p| p.file == "2507.13097.pdf").unwrap();
        assert_eq!(p.title, "GraspGen: X");
    }

    #[test]
    fn falls_back_to_file_name() {
        let dir = library("fallback");
        let papers = list_papers_in(&dir.join("papers"), &dir.join("graph.json"));
        let files: Vec<&str> = papers.iter().map(|p| p.file.as_str()).collect();
        assert_eq!(files, ["a.pdf", "2507.13097.pdf"]); // case-insensitive title sort: "a.pdf" < "graspgen: x"; notes.txt skipped
        assert_eq!(papers[0].title, "a.pdf");
    }

    #[test]
    fn missing_dir_is_empty() {
        let dir = library("missing");
        assert!(list_papers_in(&dir.join("nope"), &dir.join("graph.json")).is_empty());
        let papers = list_papers_in(&dir.join("papers"), &dir.join("no-graph.json"));
        assert!(papers.iter().all(|p| p.title == p.file));
        assert_eq!(papers.len(), 2);
    }

    #[test]
    fn rejects_unsafe_names() {
        for bad in ["../graph.json", "a/b.pdf", "a\\b.pdf", "x.txt", "../x.pdf", ".pdf", "", "C:foo.pdf"] {
            assert!(!is_safe_pdf_name(bad), "{bad} should be rejected");
        }
        assert!(is_safe_pdf_name("2507.13097.pdf"));
        assert!(is_safe_pdf_name("Scan.PDF"));
        assert!(!is_safe_pdf_name("é.pd")); // 4 bytes from the end falls inside é: must not panic
    }

    #[test]
    fn lists_uppercase_extension() {
        let dir = library("uppercase");
        fs::write(dir.join("papers").join("2511.07820.PDF"), b"x").unwrap();
        fs::write(dir.join("graph.json"), r#"{"papers":{"k":{"title":"SONIC","arxiv":"2511.07820"}},"cites":[]}"#).unwrap();
        let papers = list_papers_in(&dir.join("papers"), &dir.join("graph.json"));
        let p = papers.iter().find(|p| p.file == "2511.07820.PDF").unwrap();
        assert_eq!(p.title, "SONIC");
    }
}

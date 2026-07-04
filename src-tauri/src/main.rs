#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub id: String,
    #[serde(rename = "type")]
    pub note_type: String,
    pub title: String,
    pub content: String,
    pub tags: Vec<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub completed: bool,
    #[serde(rename = "createdAt")]
    pub created_at: String,
    #[serde(rename = "updatedAt")]
    pub updated_at: String,
}

pub struct AppState {
    pub data_dir: Mutex<PathBuf>,
}

#[tauri::command]
fn get_notes(state: State<AppState>) -> Result<Vec<Note>, String> {
    let data_dir = state.data_dir.lock().map_err(|e| e.to_string())?;
    let notes_dir = data_dir.join("notes");

    if !notes_dir.exists() {
        fs::create_dir_all(&notes_dir).map_err(|e| e.to_string())?;
        return Ok(vec![]);
    }

    let mut notes = Vec::new();
    let entries = fs::read_dir(&notes_dir).map_err(|e| e.to_string())?;

    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
            if let Ok(note) = serde_json::from_str::<Note>(&content) {
                notes.push(note);
            }
        }
    }

    notes.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(notes)
}

#[tauri::command]
fn save_note(state: State<AppState>, note: Note) -> Result<Note, String> {
    let data_dir = state.data_dir.lock().map_err(|e| e.to_string())?;
    let notes_dir = data_dir.join("notes");

    if !notes_dir.exists() {
        fs::create_dir_all(&notes_dir).map_err(|e| e.to_string())?;
    }

    let file_path = notes_dir.join(format!("{}.json", note.id));
    let json = serde_json::to_string_pretty(&note).map_err(|e| e.to_string())?;
    fs::write(&file_path, json).map_err(|e| e.to_string())?;

    Ok(note)
}

#[tauri::command]
fn delete_note(state: State<AppState>, id: String) -> Result<(), String> {
    let data_dir = state.data_dir.lock().map_err(|e| e.to_string())?;
    let file_path = data_dir.join("notes").join(format!("{}.json", id));

    if file_path.exists() {
        fs::remove_file(&file_path).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn create_note(state: State<AppState>, note_type: String) -> Result<Note, String> {
    let data_dir = state.data_dir.lock().map_err(|e| e.to_string())?;
    let notes_dir = data_dir.join("notes");

    if !notes_dir.exists() {
        fs::create_dir_all(&notes_dir).map_err(|e| e.to_string())?;
    }

    let now = chrono_now();
    let note = Note {
        id: Uuid::new_v4().to_string(),
        note_type,
        title: String::new(),
        content: String::new(),
        tags: vec![],
        priority: None,
        due_date: None,
        completed: false,
        created_at: now.clone(),
        updated_at: now,
    };

    let file_path = notes_dir.join(format!("{}.json", note.id));
    let json = serde_json::to_string_pretty(&note).map_err(|e| e.to_string())?;
    fs::write(&file_path, json).map_err(|e| e.to_string())?;

    Ok(note)
}

fn chrono_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = duration.as_secs();
    let nanos = duration.subsec_nanos();
    format!("{}.{:09}", secs, nanos)
}

#[tauri::command]
fn get_data_dir(state: State<AppState>) -> Result<String, String> {
    let data_dir = state.data_dir.lock().map_err(|e| e.to_string())?;
    Ok(data_dir.to_string_lossy().to_string())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
            let data_dir = home.join("NoteMark");

            if !data_dir.exists() {
                fs::create_dir_all(&data_dir).expect("Failed to create data directory");
            }

            app.manage(AppState {
                data_dir: Mutex::new(data_dir),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_notes,
            save_note,
            delete_note,
            create_note,
            get_data_dir
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
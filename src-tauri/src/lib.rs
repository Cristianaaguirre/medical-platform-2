mod cache;
use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("No se pudo obtener la carpeta de datos: {e}"))?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo crear la carpeta de datos: {e}"))?;
    Ok(dir.join("gestion_medica.db"))
}

fn open_db(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let conn =
        Connection::open(path).map_err(|e| format!("No se pudo abrir SQLite local: {e}"))?;
    conn.execute(
        "CREATE TABLE IF NOT EXISTS app_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )",
        [],
    )
    .map_err(|e| format!("No se pudo inicializar tabla SQLite: {e}"))?;
    Ok(conn)
}

#[tauri::command]
fn load_local_state(app: AppHandle) -> Result<Option<String>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT payload FROM app_state WHERE id = 1")
        .map_err(|e| format!("Error al preparar lectura SQLite: {e}"))?;
    let mut rows = stmt
        .query([])
        .map_err(|e| format!("Error al consultar SQLite: {e}"))?;
    if let Some(row) = rows
        .next()
        .map_err(|e| format!("Error al leer fila SQLite: {e}"))?
    {
        let payload: String = row
            .get(0)
            .map_err(|e| format!("Error al leer payload SQLite: {e}"))?;
        Ok(Some(payload))
    } else {
        Ok(None)
    }
}

#[tauri::command]
fn save_local_state(app: AppHandle, payload: String, updated_at: String) -> Result<(), String> {
    let conn = open_db(&app)?;
    conn.execute(
        "INSERT INTO app_state (id, payload, updated_at)
         VALUES (1, ?1, ?2)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
        params![payload, updated_at],
    )
    .map_err(|e| format!("Error al guardar en SQLite: {e}"))?;
    Ok(())
}

#[tauri::command]
fn open_study_native(
    app: AppHandle,
    file_name: String,
    data_url: String,
) -> Result<(), String> {
    let extension = file_name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    if !matches!(extension.as_str(), "pdf" | "png" | "jpg" | "jpeg" | "txt") {
        return Err("Formato no permitido".to_string());
    }
    let base64_data = data_url
        .split_once(',')
        .map(|(_, b64)| b64)
        .unwrap_or(data_url.as_str());

    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("No se pudo decodificar el archivo: {e}"))?;

    let safe_name: String = file_name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();

    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("No se pudo obtener caché temporal: {e}"))?
        .join("estudios");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("No se pudo crear carpeta de estudios: {e}"))?;

    let file_path = dir.join(if safe_name.is_empty() {
        "estudio".to_string()
    } else {
        safe_name
    });

    fs::write(&file_path, bytes)
        .map_err(|e| format!("No se pudo escribir el archivo temporal: {e}"))?;

    app.opener()
        .open_path(file_path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("No se pudo abrir con el programa por defecto: {e}"))?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            cache::cache_read, cache::cache_write, load_local_state,
            save_local_state,
            open_study_native
        ])
        .run(tauri::generate_context!())
        .expect("Error al iniciar Gestión Médica");
}

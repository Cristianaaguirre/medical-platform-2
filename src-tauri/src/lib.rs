mod cache;
use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection};
use std::fs;
use std::path::PathBuf;
use std::path::Path;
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

fn study_cache_path(root: &Path, cache_key: &str, file_name: &str) -> Result<PathBuf, String> {
    if cache_key.is_empty()
        || cache_key.len() > 128
        || !cache_key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Identificador de caché de estudio inválido".to_string());
    }

    let extension = file_name
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "pdf" | "png" | "jpg" | "jpeg" | "txt") {
        return Err("Formato no permitido".to_string());
    }

    let safe_name: String = file_name
        .chars()
        .map(|character| {
            if character.is_alphanumeric() || matches!(character, '.' | '-' | '_') {
                character
            } else {
                '_'
            }
        })
        .collect();
    let safe_name = if safe_name.is_empty() {
        format!("estudio.{extension}")
    } else {
        safe_name
    };
    let directory = root.join("estudios").join(cache_key);
    fs::create_dir_all(&directory)
        .map_err(|e| format!("No se pudo crear la caché local de estudios: {e}"))?;
    Ok(directory.join(safe_name))
}

fn study_cache_root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_cache_dir()
        .map_err(|e| format!("No se pudo obtener la carpeta de caché: {e}"))
}

#[tauri::command]
fn open_cached_study(
    app: AppHandle,
    cache_key: String,
    file_name: String,
) -> Result<bool, String> {
    let path = study_cache_path(&study_cache_root(&app)?, &cache_key, &file_name)?;
    match fs::metadata(&path) {
        Ok(metadata) if metadata.is_file() => {
            app.opener()
                .open_path(path.to_string_lossy().to_string(), None::<&str>)
                .map_err(|e| format!("No se pudo abrir el estudio local: {e}"))?;
            Ok(true)
        }
        Ok(_) => Ok(false),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(format!("No se pudo leer la caché local del estudio: {error}")),
    }
}

#[tauri::command]
fn open_study_native(
    app: AppHandle,
    cache_key: String,
    file_name: String,
    data_url: String,
) -> Result<(), String> {
    let base64_data = data_url
        .split_once(',')
        .map(|(_, b64)| b64)
        .unwrap_or(data_url.as_str());

    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("No se pudo decodificar el archivo: {e}"))?;

    let file_path = study_cache_path(&study_cache_root(&app)?, &cache_key, &file_name)?;
    fs::write(&file_path, bytes)
        .map_err(|e| format!("No se pudo guardar el estudio en la caché local: {e}"))?;

    app.opener()
        .open_path(file_path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("No se pudo abrir con el programa por defecto: {e}"))?;

    Ok(())
}

#[cfg(test)]
mod study_cache_tests {
    use super::study_cache_path;
    use std::path::Path;

    #[test]
    fn study_cache_path_is_stable_and_scoped_by_study() {
        let root = std::env::temp_dir().join(format!(
            "gestion-medica-study-cache-test-{}",
            std::process::id()
        ));
        let first = study_cache_path(&root, "s-study-one", "imagen.jpg").unwrap();
        let same = study_cache_path(&root, "s-study-one", "imagen.jpg").unwrap();
        let other = study_cache_path(&root, "s-study-two", "imagen.jpg").unwrap();

        assert_eq!(first, same);
        assert_ne!(first, other);
        assert!(first.starts_with(Path::new(&root).join("estudios")));
        assert!(study_cache_path(&root, "../outside", "imagen.jpg").is_err());

        std::fs::remove_dir_all(root).unwrap();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            cache::cache_read, cache::cache_write, load_local_state,
            save_local_state, open_cached_study, open_study_native
        ])
        .run(tauri::generate_context!())
        .expect("Error al iniciar Gestión Médica");
}

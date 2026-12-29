# Gestión Médica

Aplicación de escritorio para Windows con agenda, pacientes, estudios y consultas compartidas. Usa React, TypeScript, Vite, Tauri 2, Rust y Supabase.

## Inicio rápido

Requiere Node.js con npm, Rust estable, herramientas de C++ de Visual Studio y WebView2.

1. Ejecutá `npm ci` desde la raíz.
2. En un clon nuevo, copiá `src/project.example.json` a `src/project.json`. Completá la URL y la clave publicable de Supabase. Nunca uses una clave administrativa en la app.
3. Para un proyecto vacío, seguí [Activar Supabase](ACTIVAR-SUPABASE.md). Si ya está configurado, ingresá con tu cuenta.
4. Ejecutá `npm run tauri:dev` para desarrollar o `npm run tauri:build` para generar los instaladores en `src-tauri/target/release/bundle/`.

Usá datos ficticios en desarrollo. Consultá [AGENTS.md](AGENTS.md) para las pruebas y los próximos pasos.
Consulta la [guía de funcionamiento sin conexión en Windows](OFFLINE-1.2.6.md).

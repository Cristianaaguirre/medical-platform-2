# Guía para continuar Gestión Médica

## Ubicación

La carpeta original es `C:\Users\ACER\Desktop\medical-platform-1.2`. En otra máquina usá la raíz del clon. La carpeta vecina `medical-platform` corresponde a la primera versión. El repositorio actual es [medical-platform-2](https://github.com/Cristianaaguirre/medical-platform-2), rama `main`.

Desde la raíz, ejecutá `Start-Process .\src-tauri\target\release\gestion-medica.exe` en PowerShell. Para probar dos cuentas, repetí el comando. Los instaladores están en `src-tauri/target/release/bundle/nsis` y `msi`. Los binarios se generan localmente según el README. Una ventana abierta puede bloquear la recompilación. Conservá la configuración existente en `src/project.json`, excluida de Git.

## Estado de entrega

Versión de desarrollo 1.2.6 sin instalar. Los ejecutables existentes pueden ser anteriores. Configuración en `src-tauri/tauri.conf.json`. Los manifiestos npm y Cargo aún indican 0.1.0. Desde Inicio se puede iniciar una consulta o abrir el borrador del turno. El nombre del paciente abre la ficha.

- `src/App.tsx`, `src/screens/HomeScreen.tsx` y `src/store/useAppStore.ts` coordinan navegación y operaciones.
- `src/cloud.ts` gestiona sincronización, revisiones y pendientes mediante src/cache.ts en escritorio. `src/live.ts` y `src/evolution.ts` manejan Presence, Broadcast privado cada 200 ms y combinación de texto. Guardado tras dos segundos de pausa. Mantener presión, peso y talla.
- `src-tauri/src/lib.rs` gestiona SQLite del modo local y apertura de estudios. Las cuentas de demostración son independientes de Supabase Auth.
- Supabase usa funciones públicas gm12_*, esquema privado gm12 y Storage privado. `db/activar_12.sql` es para instalaciones nuevas. Para proyectos existentes revisar las migraciones por versión. `db/supabase_schema.sql` es histórico. No exponer gm12.

## Próximos pasos propuestos

El usuario dejó el resto para más adelante. Retomar según su prioridad.

1. Validar Inicio con dos cuentas reales y pacientes ficticios. Verificar borrador único, colaboración y cierre. Confirmar si producción ya tiene gm12_delta. Sin esa función se usa lectura completa. Ver [optimización](OPTIMIZACION-1.2.4.md).
2. Validar la caché y cola implementadas en Windows con dos equipos. Ver [guía offline](OFFLINE-1.2.6.md). Ejecutar cargo test --manifest-path src-tauri/Cargo.toml --lib cache_roundtrip y repetir la prueba de navegador con TEST_OFFLINE=1. Dejar instalación y empaquetado para el final por pedido del usuario.
3. Revisar permisos de lectura, auditoría, archivos temporales y restauración de respaldos antes de usar datos clínicos reales. Después evaluar actualizaciones automáticas.

## Pruebas

Ejecutá `npm run build` y `node db/test.mjs`. Con Edge y playwright-core disponibles, ejecutá `node db/realtime.test.cjs`. Repetí con la variable de entorno TEST_HOME en Programado, Confirmado y En espera. Las pruebas de navegador usan respuestas simuladas. La prueba SQL usa PostgreSQL embebido.

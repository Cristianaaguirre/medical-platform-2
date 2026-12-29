# Cloudflare R2 para estudios

El Worker mantiene privado el bucket y autoriza cada lectura y escritura con la RPC `gm12_topic()` de Supabase. Esa función solo devuelve el consultorio para un perfil activo. No se guardan credenciales de R2 en la app.

## Preparar el servicio

1. Crear el bucket privado `gestion-medica-studies` en Cloudflare R2.
2. En `wrangler.jsonc`, reemplazar `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `ALLOWED_ORIGINS`. La clave publishable/anon de Supabase es la pública; no usar la service-role key.
3. Instalar Wrangler y autenticar la cuenta Cloudflare desde la terminal.
4. Desde la raíz del repositorio ejecutar `npx wrangler deploy --config workers/study-storage/wrangler.jsonc`.
5. Copiar la URL `workers.dev` resultante a `.env.local`:

   ```env
   VITE_STUDY_STORAGE_URL=https://gestion-medica-study-storage.<cuenta>.workers.dev
   ```

6. Reconstruir la app para incorporar esa URL.

Sin `VITE_STUDY_STORAGE_URL`, las cargas nuevas siguen usando Supabase Storage. Con la variable configurada, las cargas nuevas van a R2; los archivos ya existentes conservan su proveedor y siguen abriéndose desde Supabase.

En Windows, la primera apertura descarga el estudio y lo conserva en la caché local de la app. Las aperturas posteriores usan esa copia sin volver a descargar; si el archivo ya no está, la app intenta obtenerlo otra vez del proveedor guardado. La caché no se elimina automáticamente y no está cifrada por la protección DPAPI usada para la caché de datos.

## Revocar el acceso

Desactivar el perfil de la persona en Gestión Médica (`active = false`). El Worker consulta `gm12_topic()` en cada operación y deniega las siguientes lecturas y escrituras. Esto no puede borrar archivos que la persona ya haya descargado o copiado a otro dispositivo.

El bucket no debe hacerse público. El Worker limita objetos al consultorio autenticado, acepta solo PDF/PNG/JPG/TXT y aplica el tope actual de 4 MB.

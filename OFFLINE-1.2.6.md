# Uso sin conexión en Windows · 1.2.6

Versión de desarrollo. No necesita cambios en Supabase. No se generó instalador.

1. Iniciá sesión con internet en esta computadora. La primera carga descarga la copia inicial. Con gm12_delta, los ingresos posteriores piden las diferencias.
2. Si se corta la conexión, seguí trabajando y esperá a que termine «Guardando en SQLite». Para salir sin perder la posibilidad de entrar offline, cerrá la ventana. Cerrar sesión deshabilita el acceso sin conexión hasta un ingreso online.
3. Para volver a abrir sin internet elegí «Ingresar sin conexión» con el mismo correo y contraseña. La ventana de acceso es de 24 horas desde el último ingreso online. El modo local de demostración sigue separado.
4. Al volver internet la app intenta renovar la sesión y sincronizar. Si la sesión ya no es válida, volvé a identificarte en línea. Los pendientes siguen en el equipo. Revisá los conflictos antes de descartar un registro completo. Finalizar una consulta requiere confirmación de Supabase.
5. Los archivos de estudios remotos requieren conexión. La copia de la ficha incluye sus metadatos. No hay respaldo externo ni eliminación automática de las copias al salir.

## Protección y límites

SQLite usa la tabla cloud_cache de gestion_medica.db. El contenido se protege con DPAPI del usuario de Windows. La clave de búsqueda deriva del proyecto y correo. La copia incluye el consultorio, identificador de usuario, permisos y cursor. La cola incluye la credencial de renovación protegida. La verificación offline usa PBKDF2 y sal aleatoria. La app migra los pendientes anteriores al iniciar en línea y elimina la clave antigua tras confirmar la escritura.

DPAPI no aísla procesos con acceso al mismo perfil de Windows. Usar perfiles individuales y cifrado de disco. La protección se limita a la caché conectada. No cubre la demostración, archivos temporales abiertos ni exportaciones. Sin red no se pueden comprobar revocaciones de inmediato. La caducidad depende del reloj local. Antes de usar datos reales, revisar retención, permisos y revocación.

## Verificación pendiente

Probar en desarrollo con dos equipos Windows y datos ficticios. Cortar la red, editar, cerrar la ventana, volver a entrar offline, modificar el mismo campo en otro equipo y reconectar. Comprobar revisión de conflictos, renovación y cierre seguro. Verificar además que salir explícitamente impide el ingreso offline. No desinstalar ni borrar la base con pendientes.

# Gestión Médica 1.2.0

## Activación inicial

1. Abrí la app y desplegá Configurar Supabase por primera vez. Pulsá Copiar SQL. El mismo contenido está en db/activar_12.sql. No ejecutes este script sobre una instalación existente.
2. Con una cuenta con acceso al panel del proyecto, abrí el editor SQL del proyecto configurado en src/project.json y pegá el contenido en una consulta nueva. Ejecutá Run una sola vez. El esquema gm12 queda separado de consultorio. No se importan datos anteriores.
3. Guardá en privado el valor de codigo_unico_de_activacion. Si perdiste el resultado, en el editor SQL ejecutá SELECT code FROM gm12.clinics; Si devuelve NULL, ya fue usado.
4. En la aplicación elegí Crear cuenta con un correo propio y una contraseña de al menos 10 caracteres. Confirmá el correo recibido. Si ya tenías cuenta verificada en este proyecto, usá esa cuenta. Si no llega el mensaje, revisá Authentication > Users y la configuración de envío SMTP del proyecto.
5. Volvé a la app y elegí Activar consultorio. Ingresá el correo, la contraseña, tu nombre y el código. La primera cuenta recibe el rol médica con administración. Para los siguientes accesos elegí Ingresar.
6. Cada integrante crea su cuenta y confirma su correo. En Ajustes y usuarios > Agregar usuario, la administradora ingresa el mismo correo, nombre y rol. Verificá la identidad antes de habilitar a alguien. El permiso Administrar cuentas y permisos permite otorgar otros permisos.

## Prueba con datos ficticios

Instalá la misma versión en ambas PC. Ingresá con dos cuentas distintas. Creá un paciente ficticio, abrí un turno y comprobá que aparece en la segunda PC. Abrí la misma consulta en ambas. Probá peso y evolución por separado, esperá el guardado y verificá el resultado. Desconectá una PC, modificá un signo, reconectá y revisá el estado. Si hay conflicto, usá Revisar pendientes en la barra lateral. Copiá los datos que necesites recuperar antes de descartar un cambio. Cerrá con la médica y verificá que la consulta quedó bloqueada en ambas.

## Alcance de esta versión de prueba

- El canal privado del consultorio usa Presence y avisos Broadcast después del guardado. Se vuelve a leer el conjunto del consultorio. No hay transmisión tecla por tecla ni edición conjunta de una misma frase.
- Cada perfil activo puede leer el conjunto de datos del consultorio. Los permisos controlan escrituras. Las fichas, coberturas, notas y metadatos de estudios se guardan juntos por paciente en gm12.records. Los adjuntos usan gm12-studies y enlaces de 60 segundos.
- El modo conectado requiere internet al ingresar. Los pendientes se mantienen en el almacenamiento local de WebView por usuario, sin cifrado propio. El modo local anterior usa su propia base y sus cuentas de prueba. Los archivos abiertos pueden quedar en la caché de Windows. No usar datos clínicos reales sin revisar permisos, protección de equipos, respaldo y recuperación.
- Para probar el SQL sin tocar el servidor ejecutá node db/test.mjs desde el proyecto. La prueba usa PostgreSQL embebido con sustitutos locales de Auth, Storage y Realtime.

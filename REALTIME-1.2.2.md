# Gestión Médica 1.2.2

## Actualizar desde 1.2.1

1. Guardá y sincronizá los pendientes en cada computadora. Cerrá la versión anterior.
2. En el editor SQL de tu proyecto, ejecutá el contenido de db/actualizar_1_2_2.sql. Este script agrega una función de autorización y dos políticas sobre realtime.messages. Se puede volver a ejecutar y no modifica fichas, cuentas ni versiones. No ejecutes activar_12.sql sobre una instalación existente.
3. Instalá Gestión Médica 1.2.2 en los dos equipos e ingresá con dos usuarios distintos del mismo consultorio. No se necesita otro código de activación. El esquema gm12 sigue siendo privado.
4. Con datos ficticios, abrí el mismo turno en espera en ambos equipos. Si todavía no tiene consulta, abrila primero en uno, esperá la sincronización y después abrila en el otro.

## Prueba de recepción

- Confirmá que aparezca «En vivo» y «Médica y Secretaría en línea». Si aparece «Solo al guardar», revisá la migración, la conexión y los permisos del canal. Para una nueva prueba salí de la consulta y volvé a abrirla.
- Escribí el peso en Secretaría y la evolución en Médica. La otra pantalla debería mostrar el borrador y bloquear solo el campo que recibe. Esperá dos segundos sin escribir y comprobá que desaparezca el aviso de borrador. Confirmá los valores al volver a abrir la ficha.
- Si dos equipos escriben a la vez en el mismo campo, revisá los pendientes y conservá una copia del texto que necesites antes de descartar un cambio. El botón de descarte afecta al cambio local del registro mostrado, que puede incluir varios campos.
- Finalizá desde Médica y verificá la consulta de solo lectura en Secretaría y el turno atendido. Si hay un borrador remoto, esperá que se confirme antes de cerrar.
- Probá también un cambio de estado de otro turno y comprobá que llegue a la agenda del segundo equipo.

## Funcionamiento y límites

Los borradores usan Broadcast privado por consulta, separado en signos y evolución. La interfaz agrupa los cambios cada 200 ms más el tiempo de red. No se guarda cada tecla en Postgres. Los campos sin confirmar de otro equipo quedan separados de la cola local. Una vista previa caduca a los 12 segundos sin novedades. Textos de evolución mayores de 64.000 caracteres y signos mayores de 100 caracteres se muestran en el otro equipo después del guardado. La agenda y el cierre se actualizan al recibir confirmación. Los avisos de guardado todavía vuelven a leer el conjunto de datos del consultorio.

La presencia informa quién comparte la consulta. No reemplaza los permisos de escritura. Los permisos de canales privados se evalúan al conectar. Cuando cambies permisos, cerrá y volvé a iniciar las sesiones afectadas. En un corte de conexión otro equipo puede tener cambios que todavía no llegaron. El cierre protege la versión confirmada y los cambios locales pendientes quedan para revisión.

## Pruebas de desarrollo

Ejecutá node db/test.mjs para las reglas SQL con PostgreSQL embebido. Con Edge y playwright-core disponibles, ejecutá npm run build y después node db/realtime.test.cjs. Las sesiones de navegador usan respuestas simuladas de Auth, RPC y WebSocket. Estas pruebas no acceden a producción.

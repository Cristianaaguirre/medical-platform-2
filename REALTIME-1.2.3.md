# Gestión Médica 1.2.3

Esta versión usa los mismos canales de Supabase que la 1.2.2. Si ya ejecutaste actualizar_1_2_2.sql, no se necesita SQL adicional. No vuelvas a ejecutar activar_12.sql.

1. Sincronizá los cambios, cerrá las ventanas anteriores y actualizá todos los equipos. Las versiones anteriores pueden ignorar los mensajes compactos.
2. Cada persona ingresa con su cuenta. En Ajustes y usuarios, comprobá el permiso «Escribir y editar evolución» de cada rol autorizado. Los cambios de permisos se aplican a todo el rol. Si los cambiás, volvé a iniciar sesión en ambos equipos.
3. Abrí la misma consulta ficticia en ambas ventanas. Confirmá que figure «En vivo». Probá escribir al principio de un texto ya guardado desde una ventana y al final desde la otra. Ambas deberían seguir permitiendo escribir y mostrar los dos cambios. Probá también editar peso mientras la otra cuenta edita la evolución.
4. Esperá dos segundos de pausa o usá Guardar. Reabrí la consulta y comprobá que se conservaron los datos. Finalizar requiere confirmación del servidor y que no haya borradores remotos visibles. Verificá el cierre en ambas ventanas.

## Alcance

- La evolución se comparte mediante Broadcast privado en intervalos de 200 ms más la latencia de red. Para textos largos, se envía el tramo modificado cuando es más corto. Si falta la versión de referencia, se espera al guardado. Los textos de más de 64.000 caracteres se sincronizan al guardar.
- Las ediciones separadas se combinan respecto del último texto confirmado. Las ediciones incompatibles pueden dejar una versión pendiente. No hay fusión carácter por carácter tipo Yjs. En Revisar pendientes, compará ambos textos y copiá lo que necesites preservar antes de descartar un cambio. Descartar afecta al registro pendiente completo.
- La presión arterial, el peso y la talla se sincronizan por separado. Mientras llega un borrador remoto de un signo vital, solo ese dato queda temporalmente en lectura.
- Guardar confirma las ediciones propias. El borrador recibido de otro equipo es provisional. Si escribís sobre ese borrador, el texto que editás pasa a formar parte de tu versión.
- La app sigue leyendo los datos del consultorio al actualizarse después del guardado. El consumo real depende de la cantidad de registros, mensajes y equipos.

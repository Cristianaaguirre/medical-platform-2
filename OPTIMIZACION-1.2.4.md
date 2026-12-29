# Gestión Médica 1.2.4

1. Sincronizá cada sesión y cerrá las ventanas anteriores.
2. En el editor SQL de Supabase, ejecutá db/actualizar_1_2_4.sql sobre la versión 1.2.2 o 1.2.3. El script es transaccional y se puede repetir. No hace falta exponer gm12 ni volver a activar cuentas.
3. Instalá 1.2.4 en cada equipo y volvé a iniciar sesión. Si al iniciar faltaba la función gm12_delta, la app usa la lectura anterior hasta el siguiente inicio de sesión.
4. Probá con un paciente ficticio. Ingresá desde ambas cuentas. Modificá un turno y verificá que se actualice en ambas pantallas. Editá la evolución y el peso desde equipos diferentes. Confirmá que se mantienen al reiniciar. Verificá que al resolver una alerta desaparezca en ambos equipos.

## Qué cambia

Cada sesión empieza con una carga completa. Después se transfieren las filas modificadas, identificadores de bajas y datos de equipo y permisos. Se conserva una posición de sincronización por consultorio y una referencia por registro modificado, incluidas bajas. No se duplican las historias clínicas en ese índice. La nueva versión aún descarga toda la ficha de un paciente cuando cambia un dato de esa ficha.

Los borradores solo salen si Presence detecta otra cuenta activa en la misma consulta. Los guardados y sus avisos se mantienen incluso al trabajar solo. Sin el SQL nuevo los clientes conservan la compatibilidad con la lectura completa.

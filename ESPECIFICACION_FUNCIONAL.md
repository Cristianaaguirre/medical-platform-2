# Especificación Funcional — Gestión Médica

Documento base acordado para el sistema clínico de consultorio (médica y secretaría).

## 1. Roles, cuentas y permisos
- **Cuentas del equipo:** gestión de usuarias y usuarios habilitados en el consultorio (médica y secretaría).
- **Permisos por rol totalmente editables** desde *Ajustes y usuarios*. Todos los permisos pueden activarse o desactivarse según la necesidad de cada consultorio:
  - Gestionar agenda y recepción de pacientes.
  - Cargar signos vitales y datos previos en consulta.
  - Escribir y editar en la historia clínica (evolución).
  - Revisar, firmar y finalizar la consulta.
  - Administrar cuentas y permisos.
- **Trazabilidad:** se registra qué persona ingresó o modificó información y quién revisó y finalizó cada versión.

## 2. Acceso
- Ingreso con usuario y contraseña (con opción para mostrar u ocultar la contraseña).
- Cierre de sesión desde *Ajustes y usuarios*.

## 3. Inicio (Resumen del día)
- Contadores del estado de la agenda del día.
- Listado de *Próximos turnos* con acceso directo a *Abrir ficha* o *Iniciar consulta*.
- Panel *Requieren atención* (por ejemplo, estudios alterados recibidos o renovaciones de medicación pendientes) con acceso rápido.

## 4. Pacientes y Ficha del paciente
- **Listado de pacientes:**
  - Búsqueda por nombre o DNI.
  - Filtro por **cobertura médica**.
  - Ordenamiento configurable.
  - Pestañas **Activos / Archivados**.
  - Alta de nuevo paciente (incluyendo datos personales, contacto de emergencia y **coberturas médicas**).
- **Ficha del paciente:**
  - Datos personales, teléfono de emergencia y coberturas médicas (principal y adicional).
  - Acciones: *Editar datos*, *Archivar / Reactivar*, *Iniciar consulta*.
  - Pestañas:
    1. **Historia clínica:** consultas anteriores con estado, fecha, responsable e historial de versiones.
    2. **Estudios:** carga, clasificación y consulta de documentos directamente en la ficha del paciente.
    3. **Medicación:** medicación actual e histórica.
    4. **Antecedentes:** antecedentes clínicos del paciente.
    5. **Notas:** notas generales de la ficha.

## 5. Agenda y turnos
- Navegación por fecha (anterior, Hoy, siguiente).
- Vista **Día / Semana**.
- Alta y edición de turnos (*+ Nuevo turno*).
- **Estados de turno (6):**
  1. `Programado`
  2. `Confirmado`
  3. `En espera`
  4. `Atendido`
  5. `Finalizado`
  6. `Ausente`
- Acciones rápidas por turno: *Editar*, *Abrir ficha*, *Iniciar consulta*.

## 6. Consulta compartida (historia clínica abierta)
- Vista enfocada con acceso de regreso y **panel lateral de la ficha del paciente** (con las 5 pestañas para consultar estudios, medicación, antecedentes, notas e historial sin salir de la consulta).
- **Dos bloques simples:**
  1. **Signos vitales:** presión arterial, frecuencia cardíaca, temperatura, peso y talla.
  2. **Evolución:** texto único compartido de la consulta actual.
- **Edición simultánea:** habilitada siempre que la historia esté abierta (borrador). No es un chat separado ni dos borradores que luego haya que combinar.
- **Flexibilidad para otros consultorios:** funciona tanto en simultáneo (médica y secretaría), como de forma secuencial o individual (solo la médica).
- **Indicadores de estado:**
  - Quién está en línea.
  - Estado de conexión (*Conectado* / *Sin conexión*).
  - Estado de guardado y sincronización (*Sincronización activa*, *Cambios pendientes*, *Solo guardado local*).
- **Cierre y versionado:**
  - Al finalizar la consulta, la versión queda cerrada y deja de editarse en vivo.
  - Para corregir una historia ya cerrada, tanto la médica como la secretaría (si tiene el permiso habilitado) pueden editarla como texto normal **sin obligación de indicar motivo**.
  - Cada corrección conserva intacta la versión anterior y crea una nueva versión identificada (`v2`, `v3`, etc.).

## 7. Ajustes y usuarios
- Preferencia de apariencia **Clara / Oscura**.
- Administración de cuentas del equipo (*Agregar* / *Editar*).
- Matriz editable de permisos por rol.
- Cierre de sesión.

## 8. Puntos pendientes para revisar en una siguiente etapa
- Detalle fino del comportamiento ante pérdida de conexión prolongada, cambios guardados solo en un equipo, conflictos entre versiones y cambios tardíos recibidos después del cierre de una historia (manteniendo como principio no perder información, avisar cuando no está sincronizado y no mezclar cambios en silencio en una historia cerrada).
- Integración con servidor/base de datos real para sincronización entre distintas computadoras y almacenamiento persistente de archivos adjuntos.

# Nota inicial y decisiones — prueba técnica NetSat

**Estado:** propuesta inicial previa a la implementación  
**Fecha:** 2 de diciembre de 2026

## Nota breve para compartir con NetSat

Revisé el alcance y las cuatro notas de producto. Mi prioridad será conservar el aislamiento entre Alba y Brisa y hacer cumplir los permisos en el servidor. Propongo una API modular en un solo servicio con una base de datos persistente sencilla, identidad local de demostración y pruebas automatizadas de los flujos críticos. Con el volumen indicado (ocho usuarios y unas 3.000 solicitudes mensuales) esto permite demostrar el comportamiento dentro del límite de cinco horas y deja abierta la evolución futura.

No trataré como autoridad la empresa enviada por el cliente, no confiaré en que la interfaz oculte operaciones restringidas y no registraré credenciales ni cuerpos completos sin límites. Las decisiones de aprobación/rechazo se guardarán de forma atómica para impedir que dos decisiones simultáneas sobrescriban el resultado. Si no recibo respuesta a las preguntas siguientes, aplicaré los supuestos propuestos en esta nota y los dejaré documentados.

## Decisiones sobre las notas recibidas

| Nota | Decisión inicial | Impacto, alternativa y validación |
|---|---|---|
| **N1 — `X-Company-Id` define la empresa** | **Rechazar como fuente de autoridad.** La empresa se obtiene de la identidad validada en el servidor. Si se recibe el encabezado, se valida contra esa identidad y una discrepancia se rechaza. | Confiar en el encabezado permitiría acceso cruzado alterando una petición. El costo de la alternativa es que el cliente no puede cambiar de empresa con un parámetro; es coherente con que cada usuario pertenece a una sola empresa. Validaré listados, detalle y decisiones con ambas identidades y cambios de ID/encabezado. |
| **N2 — basta con ocultar el botón de aprobar** | **Rechazar.** El endpoint valida identidad, rol de aprobador, empresa y estado pendiente. | La interfaz puede alterarse o saltarse. La validación adicional es pequeña y evita decisiones no autorizadas. Probaré que un solicitante no puede decidir aunque invoque la ruta directamente. |
| **N3 — registrar todos los encabezados y cuerpos indefinidamente** | **Rechazar esa retención.** Registraré solo metadatos útiles (por ejemplo, ruta, resultado, fecha e identificador de correlación), con secretos redactados y retención limitada. | `Authorization` puede contener credenciales y el cuerpo puede tener datos de negocio. No se guardarán tokens ni cuerpos completos. Validaré que los logs de errores no incluyan el token ni información interna. |
| **N4 — seis microservicios y Kubernetes desde el inicio** | **Aplazar.** Haré un servicio modular único y documentaré límites de módulos y una posible separación futura. | Microservicios y Kubernetes consumen tiempo de configuración y operación sin aportar valor demostrable al volumen indicado. La alternativa reduce complejidad, aunque no demuestra despliegue distribuido. No se requiere despliegue público; validaré el flujo local reproducible. |

## Supuestos iniciales

- SQLite es suficiente para esta prueba, salvo que NetSat indique una restricción tecnológica concreta.
- Cuatro usuarios ficticios se asocian en el servidor con usuario, empresa y rol. Los tokens son solo para entorno local, no son credenciales reales y se documentará cómo reemplazarlos en producción por un proveedor de identidad y gestión segura de secretos.
- Solo el rol solicitante crea; ambos roles consultan su propia empresa; solo el aprobador decide.
- Los montos son enteros mayores que cero en COP. El rechazo exige una justificación no vacía.
- Las únicas transiciones son `PENDIENTE → APROBADA` y `PENDIENTE → RECHAZADA`. La transición y el evento de historial se guardan en una transacción. Si dos decisiones compiten, solo una puede cambiar el estado; la otra recibe conflicto y no agrega un segundo evento.
- Solicitudes de otra empresa se tratarán como no visibles (respuesta `404`) para no revelar su existencia.
- Limitaré y documentaré longitud de título, descripción y justificación, así como el tamaño máximo de página. Propongo título 120 caracteres, descripción 2.000, justificación 1.000 y página de hasta 100 registros, salvo que el equipo prefiera otros límites.
- No se almacenarán datos reales ni se desplegará públicamente la demo.

## Preguntas iniciales para el equipo

Estas preguntas buscan confirmar decisiones que podrían cambiar el contrato o el alcance. Si no hay respuesta, seguiré con el supuesto indicado.

1. **¿Hay restricciones de lenguaje, framework o base de datos?** Propongo elegir un stack disponible localmente y SQLite para mantener la instalación reproducible.
2. **¿Cómo esperan entregar las cuatro identidades de demostración?** Propongo tokens ficticios precargados solo en entorno local, asociados en el servidor a usuario, empresa y rol; no habrá registro ni recuperación de contraseña.
3. **¿Qué longitudes máximas prefieren para título, descripción y justificación?** Propongo 120, 2.000 y 1.000 caracteres, respectivamente, y un máximo de 100 elementos por página.
4. **¿Confirman que una identidad pertenece a una sola empresa y que la empresa del token prevalece sobre cualquier `X-Company-Id` enviado por el cliente?** Es lo que entiendo del objetivo de aislamiento.
5. **¿Qué política de logs y retención aplica al ejercicio?** Propongo no registrar `Authorization` ni cuerpos completos, redactar datos sensibles y conservar solo metadatos mínimos durante la ejecución local.
6. **¿Hay un formato esperado para el error cuando una solicitud pertenece a otra empresa?** Propongo `404` para no revelar que el identificador existe.
7. **¿Cuál es la fecha y hora límite exacta de entrega y el entorno previsto para ejecutar la demostración?** El documento indica tres días desde el envío, pero remite la fecha exacta a la invitación.

## Validación realizada

La suite automatizada cubre crear y aprobar; rechazar con justificación e inspeccionar historial; montos inválidos; rechazo sin justificación; identidad no válida; intento de decisión por solicitante; acceso cruzado alterando identificador o encabezado; segunda y simultánea decisión; filtros, paginación válida e inválida; disponibilidad de documentación; y persistencia tras reiniciar el servicio de prueba. Las 13 pruebas pasan. La persona candidata confirmó además la prueba manual de aislamiento entre empresas. La demostración manual de rechazo, filtro/paginación y persistencia queda como preparación de sustentación.

## Registro final (completar al cerrar)

- **Preguntas iniciales:** enviadas al equipo NetSat; respuestas pendientes según informó la persona candidata.
- **Decisiones o supuestos modificados tras recibir respuestas:** pendiente.
- **Validaciones ejecutadas y resultados:** 13 pruebas automatizadas aprobadas; flujo HTTP completo de creación/aprobación comprobado; prueba manual de aislamiento entre empresas reportada por la persona candidata.
- **Tiempo efectivo aproximado:** 4 horas, estimadas a partir del trabajo y las pruebas de esta conversación; no se cronometró. Referencia de la prueba: objetivo 4 horas, máximo 5 horas efectivas.
- **Pendientes al entregar:** completar demostración manual de rechazo, filtros/paginación y persistencia tras reinicio; registrar tiempo real; incorporar respuestas de NetSat si llegan.

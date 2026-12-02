# Preguntas probables de sustentación

> Úsalas para practicar con tus palabras. Las respuestas describen la implementación de esta prueba; no afirmes experiencia o validaciones que no realizaste.

## 1. ¿Cómo se protege el aislamiento entre Alba y Brisa?

La identidad bearer de demostración se resuelve en el servidor y determina el usuario, la empresa y el rol. Las consultas siempre incluyen esa empresa, y las decisiones verifican la misma pertenencia antes de cambiar el registro. No acepto la empresa enviada en el cuerpo como autoridad. Si llega `X-Company-Id`, debe coincidir con la identidad; si se intenta consultar una solicitud ajena, respondo `404` para no revelar su existencia.

## 2. ¿Por qué no confiaste en ocultar el botón de aprobar?

La interfaz no es una frontera de seguridad: cualquier usuario puede llamar la ruta directamente. Por eso el servidor comprueba el rol de aprobador, además de identidad, empresa y estado pendiente.

## 3. ¿Qué pasa si dos aprobadores deciden a la vez?

La decisión se ejecuta dentro de una transacción SQLite iniciada con `BEGIN IMMEDIATE`, y la actualización solo afecta una solicitud cuyo estado siga siendo `PENDIENTE`. La actualización y el evento de historial se confirman juntos. Una decisión gana; la otra recibe `409 INVALID_TRANSITION` y no agrega otro evento. La prueba automatizada concurrente verifica que el historial tenga un solo evento de decisión.

## 4. ¿Cómo conservas quién decidió y por qué?

La fila de solicitud guarda estado final, usuario que decidió, fecha y justificación. Además, la tabla de historial conserva el actor, la acción, estado anterior y nuevo, justificación y fecha. Rechazar sin una justificación no vacía devuelve `400`.

## 5. ¿Por qué usaste un servicio único y SQLite en vez de microservicios?

El enunciado indica ocho usuarios y unas 3.000 solicitudes mensuales, limita el trabajo a cinco horas y no exige despliegue público. Un servicio modular y SQLite cubren persistencia y flujo principal con menos infraestructura que seis servicios y Kubernetes. Si creciera el volumen o hubiera requisitos de disponibilidad distribuida, revisaría base de datos y separación de módulos con métricas y necesidades concretas.

## 6. ¿Cómo está resuelta la autenticación y qué falta para producción?

Para la demo, cuatro tokens ficticios configurados en variables de entorno se asocian en el servidor a usuarios, roles y empresas. La aplicación solo permite iniciar con `APP_ENV=local`, escucha en loopback y no usa identidades reales. En producción integraría un proveedor de identidad, tokens con expiración, rotación y validación adecuada, TLS y un gestor de secretos; también revisaría despliegue, auditoría y recuperación de la base.

## 7. ¿Qué información registras para diagnosticar errores?

La demo no registra encabezados ni cuerpos de las peticiones y responde errores internos genéricos. Así evita guardar tokens o datos de negocio. En producción agregaría logs estructurados con identificador de correlación y retención definida, después de acordar qué datos son necesarios y redactar secretos.

## 8. ¿Cómo verificaste que el sistema funciona?

Ejecuté `npm test`: 13 pruebas automatizadas pasaron y ninguna falló. Cubren creación y aprobación, rechazo y justificación, errores de validación, identidad, rol, aislamiento entre empresas, doble y simultánea decisión, filtros y paginación con resultados reales, persistencia tras reiniciar y disponibilidad de `/docs` y OpenAPI. Además, inicié el servidor con la configuración de ejemplo y comprobé `/health` y el flujo HTTP completo. No ejecuté una prueba de carga porque no se solicita.

## 9. ¿Qué simplificaciones hiciste?

No hay registro ni recuperación de usuarios, proveedor de identidad, interfaz, despliegue público, Kubernetes, microservicios, reportes ni notificaciones. La identidad demo es local y SQLite local no promete alta disponibilidad. Documenté esos límites y los cambios necesarios para producción.

## 10. ¿Cómo usaste IA y cómo verificaste sus resultados?

Usé Codex como apoyo para estructurar código, documentación y pruebas; revisé el alcance contra el documento y ejecuté las 13 pruebas. Intenté usar OpenCode 1.19.5 porque era la herramienta prevista, pero el proveedor no respondió y OpenCode no generó archivos. El archivo `USO_IA.md` deja constancia. Un ejemplo de decisión revisada es rechazar `X-Company-Id` como autoridad y verificar el rechazo de accesos cruzados con pruebas.

## 11. ¿Qué cambiarías primero con más tiempo?

Primero confirmaría con NetSat los límites de textos, la política de logs y la fecha de entrega; después agregaría validación automatizada de contrato OpenAPI, migraciones/versionado de esquema, pruebas adicionales de entradas grandes y una revisión independiente de seguridad. Para producción, reemplazaría los tokens demo y SQLite local antes de exponer la API.

## Flujo de demostración sugerido

1. Iniciar la API local y crear una solicitud como solicitante de Alba.
2. Consultar el detalle y mostrar estado `PENDIENTE` e historial de creación.
3. Aprobar o rechazar como aprobador de Alba y volver a consultar el historial.
4. Intentar consultar esa solicitud con identidad de Brisa: debe ser `404`.
5. Intentar una segunda decisión: debe ser `409` y el historial no debe duplicarse.
6. Mostrar `npm test` y explicar la prueba de concurrencia.

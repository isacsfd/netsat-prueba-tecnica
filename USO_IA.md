# Uso de IA y revisión

## Herramientas

- **OpenCode 1.19.5:** se intentó consultar los modelos y luego encargar la implementación. El comando no recibió respuesta del servicio configurado durante más de un minuto y no produjo archivos; se detuvo para continuar el trabajo. No se atribuye código a OpenCode.
- **Codex:** se utilizó para resumir requisitos, proponer decisiones, escribir la implementación y preparar pruebas y documentación.

## Trabajo apoyado y revisión

Codex ayudó a estructurar la API HTTP, la persistencia SQLite, validaciones, autorización por identidad/rol/empresa, historial, especificación OpenAPI y pruebas. El resultado se revisó contra el documento de la prueba y se ejecutó con `npm test`.

Tras la primera prueba manual, se añadió una interfaz Swagger UI local en `/docs` que carga el contrato OpenAPI existente y permite autorizar las peticiones con las identidades ficticias. Las rutas siguen validando el token; la documentación solo evita tener que armar cada llamada a mano.

## Ejemplo concreto de una decisión revisada

Se rechazó la sugerencia de aceptar `X-Company-Id` como autoridad para seleccionar una empresa. La API obtiene la compañía de la identidad local validada y, si se envía el encabezado, rechaza discrepancias. Se verificó con una petición de Alba que envía `X-Company-Id: BRISA` (debe responder `403`) y con intentos de Brisa de leer y decidir una solicitud de Alba (deben responder `404`).

## Límites

Las identidades y sus tokens son exclusivamente ficticios y locales. La revisión y las pruebas no sustituyen una revisión independiente antes de cualquier uso real. La llamada de OpenCode quedó sin respuesta y no fue utilizada para generar código.

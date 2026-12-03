# Uso de IA y revisión

## Herramientas y tareas

- **OpenCode 1.19.5:** intenté consultar los modelos y encargarle la implementación. El proveedor no respondió durante más de un minuto y OpenCode no produjo archivos. No se atribuye código a esa herramienta.
- **Codex:** lo usé para analizar la prueba, convertir sus requisitos en decisiones, implementar la API y su documentación, crear pruebas automatizadas, añadir Swagger UI local y preparar material privado para practicar la sustentación. Ese material no se incluye en la entrega.

## Revisión del resultado

El código se contrastó con los requisitos y se ejecutó `npm test`: 13 pruebas pasaron. También se comprobó el flujo HTTP de creación, aprobación e historial con los tokens de demostración. La persona candidata verificó manualmente que una identidad no puede autorizar solicitudes de la otra empresa.

## Ejemplo concreto de una sugerencia de IA

Codex recomendó que la empresa de cada operación se derive de la identidad validada en el servidor, en vez de confiar en `X-Company-Id`, que el cliente puede cambiar. Acepté esa recomendación: si llega el encabezado, el servidor solo comprueba que coincida con la empresa de la identidad.

La verificación automatizada comprueba que una identidad de Alba con `X-Company-Id: BRISA` recibe `403`, y que una identidad de Brisa no puede leer ni decidir una solicitud de Alba (`404`). La persona candidata confirmó además la prueba manual de aislamiento.

## Límites

Las cuatro identidades y sus tokens son ficticios y sirven solo para la ejecución local. La llamada a OpenCode no generó código. Antes de cualquier uso real se necesitarían una revisión de seguridad independiente y una identidad de producción.

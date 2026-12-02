# Informe de avance — NetSat

**Fecha:** 2 de diciembre de 2026  
**Estado:** API local implementada con documentación interactiva; 13 pruebas automatizadas pasan.

**Tiempo efectivo aproximado:** 4 horas, estimadas a partir del trabajo y las pruebas de esta conversación; no se cronometró. La prueba establece un máximo de 5 horas efectivas.

## Actividades realizadas

1. **Revisión del entorno:** confirmé que esta carpeta es independiente de SmartVial; Node.js `v24.21.0`, npm `11.19.0` y OpenCode `1.19.5` están instalados.
2. **Intento de trabajo con OpenCode:** OpenCode tenía credenciales de proveedor configuradas, pero la consulta de modelos y el encargo de implementación no respondieron. Detuve la espera; no se generaron archivos con OpenCode. Está explicado en `USO_IA.md`.
3. **Implementación:** añadí API HTTP nativa, base SQLite local, cuatro identidades ficticias, autorización por rol y empresa, creación/listado/detalle/decisión, historial y transacciones para decisiones únicas.
4. **Pruebas automatizadas:** `npm test` pasó 13 casos, incluidos aislamiento, autorización, historial, rechazo inválido, persistencia tras reinicio, segunda y simultánea decisión, filtro/paginación con datos reales, credenciales demo exactas y rutas de documentación.
5. **Documentación:** completé instrucciones de ejecución, ejemplos, límites, errores, riesgos, esquema OpenAPI y registro honesto del uso de IA; OpenAPI se pudo leer como YAML válido.
6. **Arranque local:** inicié una instancia de comprobación con `.env.example`, confirmé que `GET /health` devuelve `{"status":"ok"}` y cerré el proceso. La instancia no requería modificar el `.env` local.
7. **Sustentación:** preparé preguntas probables con respuestas basadas en el código y un flujo breve de demostración en `PREGUNTAS_SUSTENTACION.md`.
8. **Documentación interactiva:** añadí Swagger UI en `/docs` con los tokens ficticios exactos del `.env.example`, autorización Bearer y OpenAPI servido desde el mismo servidor. La página no persiste autorización al recargar.
9. **Prueba HTTP completa:** arranqué una instancia temporal en el puerto 3001; `/docs` y `/openapi.json` respondieron, creé una solicitud con el token de solicitante de Alba, la aprobé con su token de aprobador y confirmé que el detalle tenía dos eventos de historial. Retiré únicamente esa solicitud temporal.
10. **Prueba manual de aislamiento:** la persona candidata confirmó que comprobó desde la interfaz que una identidad de una empresa no puede autorizar una solicitud de la otra.
11. **Entrega sencilla en Windows:** agregué `INICIAR.bat` para preparar dependencias/configuración e iniciar la API, y `PROBAR.bat` para correr las pruebas. Ambos usan rutas relativas al propio proyecto y no sobrescriben `.env` existente.

## Resultado de validación más reciente

`npm test`: 13 pruebas, 13 aprobadas, 0 fallidas. La suite comprueba `/docs`, los activos de Swagger UI, OpenAPI, encabezado de empresa coincidente/contradictorio, y que el filtro y la paginación válidos devuelvan estados correctos y páginas distintas. La comprobación HTTP completa confirmó creación `PENDIENTE`, aprobación `APROBADA` e historial con dos eventos usando los mismos tokens que aparecen en la pantalla.

## Pendientes

- Practicar preguntas de sustentación; el tiempo informado es una estimación, no un registro cronometrado.
- Esperar respuesta del equipo NetSat a las preguntas iniciales ya enviadas; ajustar solo si cambia algún supuesto.
- Hacer la demostración manual de rechazo, filtro/paginación y persistencia al reiniciar.

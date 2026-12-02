# NetSat — API de solicitudes y aprobaciones

API local de demostración para registrar solicitudes de compra de Alba y Brisa y permitir que sus aprobadores las resuelvan. La identidad determina la empresa y el rol en el servidor; los parámetros enviados por el cliente nunca otorgan acceso.

## Estado

Implementación funcional con SQLite local, historial persistente, identidades ficticias, documentación OpenAPI y pruebas automatizadas. Esta carpeta es independiente del proyecto SmartVial. La demo está limitada a uso local y no está configurada para producción.

## Requisitos

- Node.js **24.21.0** (el proyecto declara `>=24.0.0`).
- npm **11.19.0** (incluido con el runtime usado durante el desarrollo).
- Dependencias de la documentación interactiva: `swagger-ui-dist` y `yaml`, fijadas en `package-lock.json`.
- Windows, macOS o Linux con soporte para `node:sqlite`.

## Instalación y arranque

### Windows: inicio sencillo

1. Extrae la carpeta del proyecto.
2. Haz doble clic en `INICIAR.bat`.
3. Cuando veas que el servidor está disponible, abre `http://127.0.0.1:3000/docs`.

El lanzador comprueba Node.js 24+, crea `.env` solo si aún no existe, instala dependencias cuando faltan y arranca la API. Para ejecutar las pruebas, haz doble clic en `PROBAR.bat`. Desde PowerShell, puedes ejecutarlos como `INICIAR.bat` y `PROBAR.bat` desde la carpeta del proyecto.

No envíes el archivo `.env`; se genera localmente y está excluido por `.gitignore`. Incluye `.env.example` en la entrega.

Desde la carpeta del proyecto:

```sh
npm ci
cp .env.example .env
```

En PowerShell se puede usar:

```powershell
npm ci
Copy-Item .env.example .env
```

Los cuatro valores de `.env` son tokens ficticios exclusivos de esta demostración local. El servidor solo inicia con `APP_ENV=local`, escucha en `127.0.0.1` y no debe exponerse a Internet. La base se crea automáticamente en `data/netsat.sqlite`.

```sh
npm start
```

La API queda en `http://127.0.0.1:3000`. `GET /health` es público; las rutas de solicitudes requieren `Authorization: Bearer <token>`.

### Probar desde el navegador

Abre [`http://127.0.0.1:3000/docs`](http://127.0.0.1:3000/docs). Esta página presenta las rutas y permite ejecutarlas directamente. Pulsa **Authorize** e introduce uno de los tokens de ejemplo que aparecen en la página, sin escribir `Bearer` delante. Usa el token solicitante para crear/listar y el de aprobador para decidir. La documentación y sus archivos se sirven localmente; no dependen de CDN. La API no tiene una página en `/`.

Si `npm start` muestra `EADDRINUSE`, ya hay un proceso usando el puerto. Comprueba `/health`; si devuelve `status: ok`, no inicies una segunda instancia.

## Identidades de demostración

| Variable en `.env` | Usuario | Empresa | Rol |
|---|---|---|---|
| `DEMO_ALBA_SOLICITANTE_TOKEN` | `alba-solicitante` | Alba | Solicitante |
| `DEMO_ALBA_APROBADOR_TOKEN` | `alba-aprobador` | Alba | Aprobador |
| `DEMO_BRISA_SOLICITANTE_TOKEN` | `brisa-solicitante` | Brisa | Solicitante |
| `DEMO_BRISA_APROBADOR_TOKEN` | `brisa-aprobador` | Brisa | Aprobador |

Los tokens del archivo de ejemplo son señuelos locales, no secretos reales. No reutilizarlos fuera de la demo. Los tokens deben ser distintos y tener al menos 16 caracteres.

## API

La especificación completa está en [`openapi.yaml`](openapi.yaml).

| Método y ruta | Uso | Permiso |
|---|---|---|
| `GET /health` | Estado del proceso | Público |
| `POST /requests` | Crear una solicitud `PENDIENTE` | Solicitante |
| `GET /requests?status=PENDIENTE&page=1&pageSize=20` | Listar solicitudes de la empresa autenticada | Solicitante o aprobador |
| `GET /requests/{id}` | Ver detalle e historial | Solicitante o aprobador de la misma empresa |
| `POST /requests/{id}/decision` | Aprobar o rechazar | Aprobador de la misma empresa |

### Crear solicitud

```sh
curl http://127.0.0.1:3000/requests \
  -H 'Authorization: Bearer demo-alba-solicitante-cambiar' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Compra de papelería","description":"Resmas de papel para oficina","amountCop":250000}'
```

El servidor fija el ID, empresa, creador, estado y fechas. No acepta esos campos como autoridad desde el cliente.

### Aprobar

```sh
curl http://127.0.0.1:3000/requests/ID_DE_SOLICITUD/decision \
  -H 'Authorization: Bearer demo-alba-aprobador-cambiar' \
  -H 'Content-Type: application/json' \
  -d '{"decision":"APROBADA"}'
```

### Rechazar

```sh
curl http://127.0.0.1:3000/requests/ID_DE_SOLICITUD/decision \
  -H 'Authorization: Bearer demo-alba-aprobador-cambiar' \
  -H 'Content-Type: application/json' \
  -d '{"decision":"RECHAZADA","justification":"El monto supera el presupuesto disponible."}'
```

Una respuesta de detalle contiene `history` con actor, acción, estado anterior/nuevo, justificación y fecha. Las solicitudes de otra empresa devuelven `404` para no revelar que existen.

## Reglas y límites

- Monto: entero seguro mayor que cero, en pesos colombianos.
- Título: 1–120 caracteres; descripción: 1–2.000; justificación: hasta 1.000.
- Rechazo: requiere justificación no vacía.
- Paginación: `page >= 1`; `pageSize` de 1 a 100 (por defecto 20).
- Cuerpo HTTP: máximo 16 KiB.
- Estados: `PENDIENTE → APROBADA` o `PENDIENTE → RECHAZADA`; no se editan ni eliminan registros en este alcance.
- Creación y decisión se escriben junto con su evento de historial en una transacción SQLite.
- Las decisiones concurrentes compiten por una actualización condicional del registro pendiente dentro de `BEGIN IMMEDIATE`; solo una puede ganar. La otra recibe `409 INVALID_TRANSITION` y no agrega evento.
- `X-Company-Id`, si se envía, debe coincidir con la empresa de la identidad autenticada. La empresa del cuerpo se ignora.
- No se registran encabezados ni cuerpos de petición. Las respuestas internas no muestran trazas ni detalles de SQLite.

## Errores

| HTTP | Código típico | Significado |
|---|---|---|
| `400` | `VALIDATION_ERROR`, `JSON_INVALID`, `CONTENT_TYPE_INVALID` | Entrada incorrecta |
| `401` | `IDENTITY_REQUIRED`, `IDENTITY_INVALID` | Token ausente o inválido |
| `403` | `ROLE_FORBIDDEN`, `COMPANY_MISMATCH` | Rol insuficiente o empresa contradictoria |
| `404` | `REQUEST_NOT_FOUND`, `ROUTE_NOT_FOUND` | Recurso no visible o ruta desconocida |
| `405` | `METHOD_NOT_ALLOWED` | Método no permitido |
| `409` | `INVALID_TRANSITION` | Solicitud ya decidida |
| `413` | `BODY_TOO_LARGE` | Cuerpo supera 16 KiB |
| `500` | `INTERNAL_ERROR` | Error interno genérico; sin detalles sensibles |

## Pruebas

```sh
npm test
```

Usa el ejecutor integrado `node:test` y bases SQLite temporales. Cubre creación/aprobación, rechazo con justificación e historial, montos inválidos, rechazo sin justificación, identidad inválida, permisos por rol, aislamiento entre empresas con IDs y encabezados alterados, segunda y simultánea decisión, filtros y páginas con resultados reales, persistencia tras reinicio y disponibilidad de `/docs`/OpenAPI.

## Decisiones, IA y entrega

- [`DECISIONES.md`](DECISIONES.md): nota inicial, respuestas a N1–N4, supuestos y validación.
- [`USO_IA.md`](USO_IA.md): herramientas utilizadas y revisión del trabajo.
- [`INFORME_AVANCE.md`](INFORME_AVANCE.md): actividades ejecutadas y resultados.
- [`PREGUNTAS_SUSTENTACION.md`](PREGUNTAS_SUSTENTACION.md): preguntas probables, respuestas y flujo para la demostración oral.

**Tiempo efectivo aproximado:** 4 horas, estimadas a partir del trabajo y las pruebas de esta conversación; no se cronometró. La prueba fija un objetivo de 4 horas y un máximo de 5 horas efectivas.  
**Pendiente prioritario:** revisar el resultado con la persona candidata, confirmar respuestas de NetSat y practicar la sustentación.  
**Fuera de alcance:** proveedor de identidad real, frontend, despliegue público, Kubernetes, microservicios, reportes y carga.

## Simplificaciones y cambios para producción

La identidad local usa un mapa de tokens ficticios en variables de entorno. Para producción se integraría un proveedor de identidad, expiración y rotación de credenciales, TLS, secretos gestionados, límites de frecuencia, auditoría con retención definida, copias de seguridad, observabilidad sin datos sensibles, política formal de autorizaciones y despliegue con controles operativos. SQLite local es adecuado para la demostración, no una garantía de alta disponibilidad.

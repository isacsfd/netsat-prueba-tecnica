import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import swaggerUiDist from 'swagger-ui-dist';
import { parse as parseYaml } from 'yaml';

const STATUSES = new Set(['PENDIENTE', 'APROBADA', 'RECHAZADA']);
const DECISIONS = new Set(['APROBADA', 'RECHAZADA']);
const MAX_BODY_BYTES = 16 * 1024;
const MAX_PAGE_SIZE = 100;
const SWAGGER_UI_PATH = swaggerUiDist.getAbsoluteFSPath();
const SWAGGER_ASSETS = new Set([
  'swagger-ui.css',
  'swagger-ui-bundle.js',
  'swagger-ui-standalone-preset.js',
  'favicon-16x16.png',
  'favicon-32x32.png',
]);
const OPENAPI_JSON = JSON.stringify(parseYaml(readFileSync(new URL('../openapi.yaml', import.meta.url), 'utf8')));
const DOCS_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API NetSat — documentación interactiva</title>
    <link rel="icon" type="image/png" href="/docs/favicon-32x32.png" sizes="32x32" />
    <link rel="stylesheet" href="/docs/swagger-ui.css" />
    <style>body { margin: 0; background: #fafafa; } .topbar { display: none; }</style>
  </head>
  <body>
    <main style="max-width: 1460px; margin: 22px auto 0; padding: 0 20px; font-family: Arial, sans-serif; color: #243042;">
      <h1>API NetSat — prueba local</h1>
      <p>Para probar una ruta protegida, pulsa <strong>Authorize</strong> e introduce el token ficticio sin escribir el prefijo <code>Bearer</code>.</p>
      <p>Solicitante Alba: <code>demo-alba-solicitante-cambiar</code> · Aprobador Alba: <code>demo-alba-aprobador-cambiar</code></p>
      <p>Solicitante Brisa: <code>demo-brisa-solicitante-cambiar</code> · Aprobador Brisa: <code>demo-brisa-aprobador-cambiar</code></p>
      <p>Son identidades de demostración locales. La página olvida la autorización cuando se recarga.</p>
    </main>
    <div id="swagger-ui"></div>
    <script src="/docs/swagger-ui-bundle.js"></script>
    <script src="/docs/swagger-ui-standalone-preset.js"></script>
    <script>
      window.onload = () => SwaggerUIBundle({
        url: '/openapi.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        displayRequestDuration: true,
        filter: true,
        tryItOutEnabled: true,
        persistAuthorization: false,
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout'
      });
    </script>
  </body>
</html>`;

const USERS = [
  ['DEMO_ALBA_SOLICITANTE_TOKEN', { id: 'alba-solicitante', companyId: 'ALBA', role: 'SOLICITANTE' }],
  ['DEMO_ALBA_APROBADOR_TOKEN', { id: 'alba-aprobador', companyId: 'ALBA', role: 'APROBADOR' }],
  ['DEMO_BRISA_SOLICITANTE_TOKEN', { id: 'brisa-solicitante', companyId: 'BRISA', role: 'SOLICITANTE' }],
  ['DEMO_BRISA_APROBADOR_TOKEN', { id: 'brisa-aprobador', companyId: 'BRISA', role: 'APROBADOR' }],
];

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function createIdentityLookup(env) {
  if (env.APP_ENV !== 'local') {
    throw new Error('La API demo solo puede iniciar con APP_ENV=local; no usar tokens demo en producción.');
  }
  const identities = new Map();
  for (const [name, identity] of USERS) {
    const token = env[name];
    if (typeof token !== 'string' || token.trim().length < 16) {
      throw new Error(`Falta ${name} o no tiene al menos 16 caracteres.`);
    }
    if (identities.has(token)) throw new Error('Los tokens de demostración deben ser únicos.');
    identities.set(token, identity);
  }
  return identities;
}

function initializeDatabase(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL CHECK (company_id IN ('ALBA', 'BRISA')),
      creator_id TEXT NOT NULL,
      title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
      description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 2000),
      amount_cop INTEGER NOT NULL CHECK (amount_cop > 0),
      status TEXT NOT NULL CHECK (status IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      decided_by TEXT,
      decided_at TEXT,
      justification TEXT CHECK (justification IS NULL OR length(justification) <= 1000)
    );
    CREATE INDEX IF NOT EXISTS idx_requests_company_created
      ON requests(company_id, created_at DESC, id);
    CREATE INDEX IF NOT EXISTS idx_requests_company_status_created
      ON requests(company_id, status, created_at DESC, id);
    CREATE TABLE IF NOT EXISTS request_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL REFERENCES requests(id),
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('CREADA', 'APROBADA', 'RECHAZADA')),
      from_status TEXT,
      to_status TEXT NOT NULL CHECK (to_status IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
      justification TEXT CHECK (justification IS NULL OR length(justification) <= 1000),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_history_request_id ON request_history(request_id, id);
  `);
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

async function readJson(req) {
  const contentType = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new ApiError(400, 'CONTENT_TYPE_INVALID', 'El contenido debe ser JSON.');
  }
  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new ApiError(413, 'BODY_TOO_LARGE', 'El cuerpo supera el máximo de 16 KB.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      throw new ApiError(413, 'BODY_TOO_LARGE', 'El cuerpo supera el máximo de 16 KB.');
    }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object required');
    return parsed;
  } catch {
    throw new ApiError(400, 'JSON_INVALID', 'El cuerpo debe ser un objeto JSON válido.');
  }
}

function authenticate(req, identities) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'IDENTITY_REQUIRED', 'Se requiere una identidad válida.');
  }
  const token = header.slice(7);
  const identity = identities.get(token);
  if (!identity) throw new ApiError(401, 'IDENTITY_INVALID', 'Se requiere una identidad válida.');
  const requestedCompany = req.headers['x-company-id'];
  if (requestedCompany && requestedCompany !== identity.companyId) {
    throw new ApiError(403, 'COMPANY_MISMATCH', 'La empresa no coincide con la identidad autenticada.');
  }
  return identity;
}

function validateText(value, name, max, { required = true } = {}) {
  if (typeof value !== 'string') {
    if (!required && value === undefined) return null;
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} debe ser texto.`);
  }
  const trimmed = value.trim();
  if ((!trimmed && required) || trimmed.length > max) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${name} debe tener entre 1 y ${max} caracteres.`);
  }
  return trimmed || null;
}

function serializeRequest(row) {
  return {
    id: row.id,
    companyId: row.company_id,
    creatorId: row.creator_id,
    title: row.title,
    description: row.description,
    amountCop: row.amount_cop,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    justification: row.justification,
  };
}

function requestRow(db, id, companyId) {
  const row = db.prepare('SELECT * FROM requests WHERE id = ? AND company_id = ?').get(id, companyId);
  if (!row) throw new ApiError(404, 'REQUEST_NOT_FOUND', 'No se encontró la solicitud.');
  return row;
}

export function createApplication({ dbPath = './data/netsat.sqlite', env = process.env } = {}) {
  const identities = createIdentityLookup(env);
  const absoluteDbPath = dbPath === ':memory:' ? dbPath : resolve(dbPath);
  if (absoluteDbPath !== ':memory:') mkdirSync(dirname(absoluteDbPath), { recursive: true });
  const db = new DatabaseSync(absoluteDbPath);
  initializeDatabase(db);

  async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/health' && req.method === 'GET') {
        return sendJson(res, 200, { status: 'ok' });
      }
      if (url.pathname === '/docs' || url.pathname === '/docs/') {
        if (req.method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Método no permitido para este recurso.');
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-length': Buffer.byteLength(DOCS_HTML),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        res.end(DOCS_HTML);
        return;
      }
      if (url.pathname === '/openapi.json' && req.method === 'GET') {
        res.writeHead(200, {
          'content-type': 'application/vnd.oai.openapi+json;version=3.1',
          'content-length': Buffer.byteLength(OPENAPI_JSON),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        res.end(OPENAPI_JSON);
        return;
      }
      const assetMatch = url.pathname.match(/^\/docs\/([\w.-]+)$/);
      if (assetMatch && SWAGGER_ASSETS.has(assetMatch[1])) {
        if (req.method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Método no permitido para este recurso.');
        const assetPath = resolve(SWAGGER_UI_PATH, assetMatch[1]);
        const bytes = readFileSync(assetPath);
        const mediaType = extname(assetPath) === '.css' ? 'text/css; charset=utf-8'
          : extname(assetPath) === '.js' ? 'text/javascript; charset=utf-8' : 'image/png';
        res.writeHead(200, {
          'content-type': mediaType,
          'content-length': bytes.length,
          'cache-control': 'public, max-age=3600',
          'x-content-type-options': 'nosniff',
        });
        res.end(bytes);
        return;
      }
      const identity = authenticate(req, identities);

      if (url.pathname === '/requests' && req.method === 'POST') {
        if (identity.role !== 'SOLICITANTE') {
          throw new ApiError(403, 'ROLE_FORBIDDEN', 'Solo un solicitante puede crear solicitudes.');
        }
        const body = await readJson(req);
        const title = validateText(body.title, 'title', 120);
        const description = validateText(body.description, 'description', 2000);
        if (!Number.isSafeInteger(body.amountCop) || body.amountCop <= 0) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'amountCop debe ser un entero positivo en pesos colombianos.');
        }
        const id = randomUUID();
        const now = new Date().toISOString();
        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(`INSERT INTO requests
            (id, company_id, creator_id, title, description, amount_cop, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?)`).run(
            id, identity.companyId, identity.id, title, description, body.amountCop, now, now,
          );
          db.prepare(`INSERT INTO request_history
            (request_id, actor_id, action, from_status, to_status, created_at)
            VALUES (?, ?, 'CREADA', NULL, 'PENDIENTE', ?)`).run(id, identity.id, now);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return sendJson(res, 201, { data: serializeRequest(requestRow(db, id, identity.companyId)) });
      }

      if (url.pathname === '/requests' && req.method === 'GET') {
        const status = url.searchParams.get('status');
        if (status && !STATUSES.has(status)) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'status no es válido.');
        }
        const page = Number(url.searchParams.get('page') ?? 1);
        const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'page debe ser >= 1 y pageSize debe estar entre 1 y 100.');
        }
        const where = status ? 'company_id = ? AND status = ?' : 'company_id = ?';
        const params = status ? [identity.companyId, status] : [identity.companyId];
        const total = db.prepare(`SELECT count(*) AS total FROM requests WHERE ${where}`).get(...params).total;
        const rows = db.prepare(`SELECT * FROM requests WHERE ${where} ORDER BY created_at DESC, id LIMIT ? OFFSET ?`)
          .all(...params, pageSize, (page - 1) * pageSize);
        return sendJson(res, 200, { data: rows.map(serializeRequest), page, pageSize, total });
      }

      const detailMatch = url.pathname.match(/^\/requests\/([0-9a-f-]+)$/i);
      if (detailMatch && req.method === 'GET') {
        const row = requestRow(db, detailMatch[1], identity.companyId);
        const history = db.prepare(`SELECT actor_id, action, from_status, to_status, justification, created_at
          FROM request_history WHERE request_id = ? ORDER BY id`).all(row.id);
        return sendJson(res, 200, {
          data: {
            ...serializeRequest(row),
            history: history.map((event) => ({
              actorId: event.actor_id,
              action: event.action,
              fromStatus: event.from_status,
              toStatus: event.to_status,
              justification: event.justification,
              createdAt: event.created_at,
            })),
          },
        });
      }

      const decisionMatch = url.pathname.match(/^\/requests\/([0-9a-f-]+)\/decision$/i);
      if (decisionMatch && req.method === 'POST') {
        if (identity.role !== 'APROBADOR') {
          throw new ApiError(403, 'ROLE_FORBIDDEN', 'Solo un aprobador puede decidir solicitudes.');
        }
        const body = await readJson(req);
        if (!DECISIONS.has(body.decision)) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'decision debe ser APROBADA o RECHAZADA.');
        }
        let justification = null;
        if (body.decision === 'RECHAZADA') {
          justification = validateText(body.justification, 'justification', 1000);
        } else if (body.justification !== undefined) {
          justification = validateText(body.justification, 'justification', 1000, { required: false });
        }
        const now = new Date().toISOString();
        db.exec('BEGIN IMMEDIATE');
        try {
          const row = requestRow(db, decisionMatch[1], identity.companyId);
          const update = db.prepare(`UPDATE requests SET status = ?, updated_at = ?, decided_by = ?, decided_at = ?, justification = ?
            WHERE id = ? AND company_id = ? AND status = 'PENDIENTE'`).run(
            body.decision, now, identity.id, now, justification, row.id, identity.companyId,
          );
          if (Number(update.changes) !== 1) {
            throw new ApiError(409, 'INVALID_TRANSITION', 'La solicitud ya tiene una decisión final.');
          }
          db.prepare(`INSERT INTO request_history
            (request_id, actor_id, action, from_status, to_status, justification, created_at)
            VALUES (?, ?, ?, 'PENDIENTE', ?, ?, ?)`).run(
            row.id, identity.id, body.decision, body.decision, justification, now,
          );
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return sendJson(res, 200, { data: serializeRequest(requestRow(db, decisionMatch[1], identity.companyId)) });
      }

      if (url.pathname === '/requests' || detailMatch || decisionMatch) {
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Método no permitido para este recurso.');
      }
      throw new ApiError(404, 'ROUTE_NOT_FOUND', 'No se encontró la ruta.');
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof ApiError) {
        return sendJson(res, error.status, { error: { code: error.code, message: error.message } });
      }
      // No se registran encabezados ni cuerpos: Authorization puede contener credenciales.
      return sendJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Ocurrió un error interno.' } });
    }
  }

  return {
    handler,
    close() { db.close(); },
  };
}

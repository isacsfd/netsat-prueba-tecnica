import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApplication } from '../src/app.mjs';

const env = {
  APP_ENV: 'local',
  DEMO_ALBA_SOLICITANTE_TOKEN: 'demo-alba-solicitante-cambiar',
  DEMO_ALBA_APROBADOR_TOKEN: 'demo-alba-aprobador-cambiar',
  DEMO_BRISA_SOLICITANTE_TOKEN: 'demo-brisa-solicitante-cambiar',
  DEMO_BRISA_APROBADOR_TOKEN: 'demo-brisa-aprobador-cambiar',
};

let tempDir;
let dbPath;
let app;
let server;
let baseUrl;

function auth(token, extra = {}) {
  return { authorization: `Bearer ${token}`, ...extra };
}

async function startApplication() {
  app = createApplication({ dbPath, env });
  server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

async function stopApplication() {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  app?.close();
  server = undefined;
  app = undefined;
}

async function json(path, { method = 'GET', token, headers = {}, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? auth(token) : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

async function createRequest({ token = env.DEMO_ALBA_SOLICITANTE_TOKEN, headers = {}, amountCop = 250000 } = {}) {
  return json('/requests', {
    method: 'POST', token, headers,
    body: { title: 'Compra de papelería', description: 'Resmas de papel para oficina', amountCop },
  });
}

before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'netsat-api-'));
  dbPath = join(tempDir, 'requests.sqlite');
  await startApplication();
});

after(async () => {
  await stopApplication();
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

test('crea y aprueba una solicitud conservando el historial', async () => {
  const created = await createRequest();
  assert.equal(created.status, 201);
  assert.equal(created.body.data.status, 'PENDIENTE');
  const id = created.body.data.id;

  const decision = await json(`/requests/${id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN, body: { decision: 'APROBADA' },
  });
  assert.equal(decision.status, 200);
  assert.equal(decision.body.data.status, 'APROBADA');

  const detail = await json(`/requests/${id}`, { token: env.DEMO_ALBA_SOLICITANTE_TOKEN });
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.data.history.map((event) => event.action), ['CREADA', 'APROBADA']);
  assert.equal(detail.body.data.decidedBy, 'alba-aprobador');
});

test('rechaza con justificación y conserva la justificación en el historial', async () => {
  const created = await createRequest();
  const rejected = await json(`/requests/${created.body.data.id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN,
    body: { decision: 'RECHAZADA', justification: 'El monto supera el presupuesto disponible.' },
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.status, 'RECHAZADA');
  const detail = await json(`/requests/${created.body.data.id}`, { token: env.DEMO_ALBA_APROBADOR_TOKEN });
  assert.equal(detail.body.data.history[1].justification, 'El monto supera el presupuesto disponible.');
});

test('rechaza montos inválidos y rechazo sin justificación', async () => {
  for (const amountCop of [0, -1, 2.5, '100']) {
    const invalid = await createRequest({ amountCop });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
  }
  const created = await createRequest();
  const noReason = await json(`/requests/${created.body.data.id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN,
    body: { decision: 'RECHAZADA', justification: '   ' },
  });
  assert.equal(noReason.status, 400);
});

test('rechaza peticiones sin identidad válida', async () => {
  const missing = await json('/requests');
  const invalid = await json('/requests', { token: 'token-incorrecto' });
  assert.equal(missing.status, 401);
  assert.equal(invalid.status, 401);
});

test('expone documentación interactiva y OpenAPI sin exigir token', async () => {
  const docs = await fetch(`${baseUrl}/docs`);
  const schema = await fetch(`${baseUrl}/openapi.json`);
  const script = await fetch(`${baseUrl}/docs/swagger-ui-bundle.js`);
  const styles = await fetch(`${baseUrl}/docs/swagger-ui.css`);
  assert.equal(docs.status, 200);
  assert.match(await docs.text(), /swagger-ui-bundle\.js/);
  assert.match(await (await fetch(`${baseUrl}/docs`)).text(), /demo-alba-solicitante-cambiar/);
  assert.equal(schema.status, 200);
  const openapi = await schema.json();
  assert.equal(openapi.openapi, '3.1.0');
  assert.ok(openapi.paths['/requests']);
  assert.deepEqual(openapi.components.securitySchemes.bearerAuth, { type: 'http', scheme: 'bearer', bearerFormat: 'DemoToken' });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get('content-type'), /text\/css/);
});

test('un solicitante no puede aprobar', async () => {
  const created = await createRequest();
  const result = await json(`/requests/${created.body.data.id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_SOLICITANTE_TOKEN, body: { decision: 'APROBADA' },
  });
  assert.equal(result.status, 403);
});

test('aisla empresas en consultas y decisiones, incluso con IDs o empresa alterados', async () => {
  const created = await createRequest();
  const id = created.body.data.id;

  const foreignList = await json('/requests', { token: env.DEMO_BRISA_SOLICITANTE_TOKEN });
  const foreignDetail = await json(`/requests/${id}`, { token: env.DEMO_BRISA_SOLICITANTE_TOKEN });
  const foreignDecision = await json(`/requests/${id}/decision`, {
    method: 'POST', token: env.DEMO_BRISA_APROBADOR_TOKEN, body: { decision: 'APROBADA' },
  });
  const wrongCompanyList = await json('/requests', {
    token: env.DEMO_ALBA_SOLICITANTE_TOKEN, headers: { 'x-company-id': 'BRISA' },
  });
  const matchingCompanyList = await json('/requests', {
    token: env.DEMO_ALBA_SOLICITANTE_TOKEN, headers: { 'x-company-id': 'ALBA' },
  });
  const wrongCompanyHeader = await createRequest({ headers: { 'x-company-id': 'BRISA' } });

  assert.equal(foreignList.status, 200);
  assert.equal(foreignList.body.total, 0);
  assert.equal(foreignDetail.status, 404);
  assert.equal(foreignDecision.status, 404);
  assert.equal(wrongCompanyList.status, 403);
  assert.equal(matchingCompanyList.status, 200);
  assert.equal(wrongCompanyHeader.status, 403);
});

test('no permite una segunda decisión ni duplica el historial', async () => {
  const created = await createRequest();
  const id = created.body.data.id;
  const first = await json(`/requests/${id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN, body: { decision: 'APROBADA' },
  });
  const second = await json(`/requests/${id}/decision`, {
    method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN,
    body: { decision: 'RECHAZADA', justification: 'Intento de segunda decisión.' },
  });
  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  const detail = await json(`/requests/${id}`, { token: env.DEMO_ALBA_APROBADOR_TOKEN });
  assert.equal(detail.body.data.status, 'APROBADA');
  assert.equal(detail.body.data.history.length, 2);
});

test('los datos persisten al reiniciar el servicio', async () => {
  const created = await createRequest();
  const id = created.body.data.id;
  const company = await json('/requests', { token: env.DEMO_ALBA_SOLICITANTE_TOKEN });
  assert.ok(company.body.data.some((request) => request.id === id));

  await stopApplication();
  await startApplication();
  const detail = await json(`/requests/${id}`, { token: env.DEMO_ALBA_SOLICITANTE_TOKEN });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.id, id);
});

test('valida filtros y paginación máxima', async () => {
  const invalidStatus = await json('/requests?status=OTRO', { token: env.DEMO_ALBA_SOLICITANTE_TOKEN });
  const tooMany = await json('/requests?pageSize=101', { token: env.DEMO_ALBA_SOLICITANTE_TOKEN });
  assert.equal(invalidStatus.status, 400);
  assert.equal(tooMany.status, 400);
});

test('aplica un filtro válido y pagina resultados sin repetir registros', async () => {
  const firstRejected = await createRequest();
  const secondRejected = await createRequest();
  const pending = await createRequest();
  for (const request of [firstRejected, secondRejected]) {
    const decision = await json(`/requests/${request.body.data.id}/decision`, {
      method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN,
      body: { decision: 'RECHAZADA', justification: 'Rechazo para comprobar filtro.' },
    });
    assert.equal(decision.status, 200);
  }

  const page1 = await json('/requests?status=RECHAZADA&page=1&pageSize=1', {
    token: env.DEMO_ALBA_SOLICITANTE_TOKEN,
  });
  const page2 = await json('/requests?status=RECHAZADA&page=2&pageSize=1', {
    token: env.DEMO_ALBA_SOLICITANTE_TOKEN,
  });
  const pendingOnly = await json('/requests?status=PENDIENTE&page=1&pageSize=100', {
    token: env.DEMO_ALBA_SOLICITANTE_TOKEN,
  });

  assert.equal(page1.status, 200);
  assert.equal(page1.body.page, 1);
  assert.equal(page1.body.pageSize, 1);
  assert.ok(page1.body.total >= 2);
  assert.equal(page1.body.data.length, 1);
  assert.equal(page2.body.data.length, 1);
  assert.notEqual(page1.body.data[0].id, page2.body.data[0].id);
  assert.ok([...page1.body.data, ...page2.body.data].every((row) => row.status === 'RECHAZADA'));
  assert.ok(pendingOnly.body.data.some((row) => row.id === pending.body.data.id));
  assert.ok(pendingOnly.body.data.every((row) => row.status === 'PENDIENTE'));
});

test('rechaza los tokens demo fuera del entorno local', () => {
  assert.throws(() => createApplication({ dbPath: ':memory:', env: { ...env, APP_ENV: 'production' } }), /solo puede iniciar con APP_ENV=local/i);
  assert.throws(() => createApplication({ dbPath: ':memory:', env: { ...env, APP_ENV: undefined } }), /solo puede iniciar con APP_ENV=local/i);
});

test('dos decisiones concurrentes producen un solo estado final y un evento', async () => {
  const created = await createRequest();
  const id = created.body.data.id;
  const [approved, rejected] = await Promise.all([
    json(`/requests/${id}/decision`, {
      method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN, body: { decision: 'APROBADA' },
    }),
    json(`/requests/${id}/decision`, {
      method: 'POST', token: env.DEMO_ALBA_APROBADOR_TOKEN,
      body: { decision: 'RECHAZADA', justification: 'La otra operación decidió primero.' },
    }),
  ]);
  assert.deepEqual([approved.status, rejected.status].sort((a, b) => a - b), [200, 409]);
  const detail = await json(`/requests/${id}`, { token: env.DEMO_ALBA_APROBADOR_TOKEN });
  assert.equal(detail.body.data.history.length, 2);
  assert.equal(detail.body.data.status, detail.body.data.history[1].toStatus);
});

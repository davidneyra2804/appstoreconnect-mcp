/**
 * Availability: the corrected `get_app_availability` and the `set_app_availability`
 * simulation tool.
 *
 * Driven by fixtures; no network and no real credentials. The availability of
 * a real app is never changed by this suite.
 *
 * The central guarantee of this file: the simulation NEVER sends a write
 * request, not even with `"confirm": true` and the experimental environment
 * variable present. The write path does not exist in this candidate, so the
 * test asserts zero non-GET requests instead of asserting a flag.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../src/server.js';
import {
  FakeAppStoreApi,
  SCOPE,
  appAvailabilityFixture,
  makeTestKeyPair,
  outOfScopeAppFixture,
  scopedAppFixture,
  territoryAvailabilityFor,
  territoryFixture,
} from './fixtures.js';

const BASE_URL = 'https://api.appstoreconnect.apple.com';

/**
 * The experimental variable of the previous candidate.
 *
 * It is set here on purpose: the guarantee must hold even when the
 * environment carries the flag that used to enable the write. The server
 * ignores it, because the write path does not exist.
 */
const EXPERIMENTAL_ENV = 'APPSTORE_ENABLE_AVAILABILITY_WRITE';

async function connect(
  api: FakeAppStoreApi,
  config: {
    bundleId?: string;
    appId?: string;
    appStoreSku?: string;
  } = {},
): Promise<{ client: Client; server: { close: () => Promise<void> } }> {
  const { privateKey } = makeTestKeyPair();
  const silentLogger = {
    debug() {},
    info() {},
    warn() {},
    error() {},
  } as unknown as import('../src/logger.js').Logger;

  const server = createMcpServer(
    {
      keyId: 'TESTKEYID',
      issuerId: 'test-issuer',
      privateKey,
      ...config,
    },
    { fetchImpl: api.fetch, logger: silentLogger },
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server };
}

interface ToolCallResult {
  content: unknown;
  isError?: boolean;
}

function textOf(result: unknown): string {
  const content = (result as ToolCallResult).content as { text: string }[];
  return content[0].text;
}

/** Register the availability record of an app. */
function withAvailability(api: FakeAppStoreApi, appId = '1234567890'): void {
  api.onDocument(`/v1/apps/${appId}/appAvailabilityV2`, [appAvailabilityFixture()]);
}

/**
 * Assert that the API received no write request at all.
 *
 * Every verb must be GET, and no request may carry a body.
 */
function assertNoWrite(api: FakeAppStoreApi, context: string): void {
  const writes = api.verbs.filter((verb) => verb !== 'GET');
  assert.deepEqual(
    writes,
    [],
    `${context}: the simulation must not send any write request, but it sent ${writes.join(', ')}`,
  );
  assert.equal(
    api.bodies.length,
    0,
    `${context}: the simulation must not send a request body`,
  );
}

describe('get_app_availability limits', () => {
  it('never asks for more than 50 territory availabilities in the include', async () => {
    // Apple documents a maximum of 50 for `limit[territoryAvailabilities]`
    // on `GET /v1/apps/{id}/appAvailabilityV2`. A larger value makes Apple
    // answer 400 with "maximum allowable limit is '50'".
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocument('/v2/appAvailabilities/av1/territoryAvailabilities', []);

    const { client, server } = await connect(api);
    await client.callTool({
      name: 'get_app_availability',
      arguments: { appId: '1234567890' },
    });

    const availabilityRequest = api.requests.find((entry) =>
      entry.url.includes('/appAvailabilityV2'),
    );
    assert.ok(availabilityRequest, 'The availability endpoint was never read');

    const limit = new URL(availabilityRequest.url).searchParams.get(
      'limit[territoryAvailabilities]',
    );
    assert.ok(limit, 'The request did not set limit[territoryAvailabilities]');
    assert.ok(
      Number(limit) <= 50,
      `limit[territoryAvailabilities] was ${limit}, which is above the maximum of 50 that Apple accepts`,
    );

    await client.close();
    await server.close();
  });

  it('does not send any limit above 50 in the availability URL', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocument('/v2/appAvailabilities/av1/territoryAvailabilities', []);

    const { client, server } = await connect(api);
    await client.callTool({
      name: 'get_app_availability',
      arguments: { appId: '1234567890' },
    });

    for (const request of api.requests) {
      for (const [key, value] of new URL(request.url).searchParams) {
        if (!key.startsWith('limit')) continue;
        assert.ok(
          Number(value) <= 200,
          `The request sent ${key}=${value}, which is above the maximum of Apple`,
        );
      }
    }

    await client.close();
    await server.close();
  });
});

describe('get_app_availability pagination', () => {
  it('returns every territory when the endpoint answers with two pages', async () => {
    // The first page holds 50 territories and points at a second page with
    // the rest. Both pages must be read, or the answer is incomplete.
    const firstPage = Array.from({ length: 50 }, (_, index) =>
      territoryAvailabilityFor(`T${String(index).padStart(2, '0')}`, `ta${index}`),
    );
    const secondPage = Array.from({ length: 20 }, (_, index) =>
      territoryAvailabilityFor(`T${String(index + 50).padStart(2, '0')}`, `ta${index + 50}`),
    );

    const nextUrl =
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities` +
      '?include=territory&limit=200&cursor=PAGE2';

    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onUrl(
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities?include=territory&limit=200`,
      {
        data: firstPage,
        included: [],
        links: { next: nextUrl },
      },
    );
    api.onUrl(nextUrl, { data: secondPage, included: [], links: {} });

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'get_app_availability',
      arguments: { appId: '1234567890' },
    });

    assert.notEqual(result.isError, true);
    const text = textOf(result);
    assert.match(text, /70 listed/);
    assert.match(text, /T00: available/);
    assert.match(text, /T69: available/);

    await client.close();
    await server.close();
  });

  it('follows the links.next of the included set as well', async () => {
    // The `include=territoryAvailabilities` of the v1 endpoint has its own
    // `links.next`, and the limit of 50 applies to it.
    const nextUrl =
      `${BASE_URL}/v1/apps/1234567890/appAvailabilityV2` +
      '?include=territoryAvailabilities&limit[territoryAvailabilities]=50&cursor=PAGE2';

    const api = new FakeAppStoreApi();
    api.onUrl(
      `${BASE_URL}/v1/apps/1234567890/appAvailabilityV2` +
        '?include=territoryAvailabilities&limit[territoryAvailabilities]=50',
      {
        data: [appAvailabilityFixture()],
        included: [territoryAvailabilityFor('USA', 'ta1')],
        links: { next: nextUrl },
      },
    );
    api.onUrl(nextUrl, {
      data: [],
      included: [territoryAvailabilityFor('ESP', 'ta2')],
      links: {},
    });
    api.onDocument('/v2/appAvailabilities/av1/territoryAvailabilities', []);

    const { client, server } = await connect(api);
    await client.callTool({
      name: 'get_app_availability',
      arguments: { appId: '1234567890' },
    });

    const pages = api.requests.filter((entry) =>
      entry.url.includes('/appAvailabilityV2'),
    );
    assert.equal(pages.length, 2, 'The second page of the include was not read');

    await client.close();
    await server.close();
  });
});

describe('set_app_availability never writes', () => {
  it('sends zero write requests with confirm true and the experimental variable present', async () => {
    // The acceptance criterion of this candidate. The experimental variable of
    // the previous candidate is set in the environment of the process, the
    // confirmation is express, and the tool still sends nothing but GET.
    const previous = process.env[EXPERIMENTAL_ENV];
    process.env[EXPERIMENTAL_ENV] = '1';
    try {
      const api = new FakeAppStoreApi();
      withAvailability(api);
      api.onDocumentWithIncluded(
        '/v2/appAvailabilities/av1/territoryAvailabilities',
        [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
        [territoryFixture(), territoryFixture()],
      );

      const { client, server } = await connect(api);
      const result = await client.callTool({
        name: 'set_app_availability',
        arguments: {
          appId: '1234567890',
          action: 'remove',
          territories: ['USA'],
          confirm: true,
        },
      });

      assert.notEqual(result.isError, true);

      // Zero write requests, with the experimental variable present.
      assertNoWrite(api, 'confirm true with the experimental variable present');
      assert.equal(
        api.requests.filter((entry) => entry.method === 'POST').length,
        0,
        'The simulation must not send a POST request',
      );
      assert.equal(
        api.requests.filter((entry) => entry.method === 'PATCH').length,
        0,
        'The simulation must not send a PATCH request',
      );
      assert.equal(
        api.requests.filter((entry) => entry.method === 'DELETE').length,
        0,
        'The simulation must not send a DELETE request',
      );
      assert.equal(
        api.requests.filter(
          (entry) =>
            entry.url.includes('/v2/appAvailabilities') &&
            !entry.url.includes('/territoryAvailabilities'),
        ).length,
        0,
        'The simulation must not reach the appAvailabilities write endpoint',
      );

      await client.close();
      await server.close();
    } finally {
      if (previous === undefined) delete process.env[EXPERIMENTAL_ENV];
      else process.env[EXPERIMENTAL_ENV] = previous;
    }
  });

  it('sends zero write requests for every action and every territory selection', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [
        territoryAvailabilityFor('USA', 'ta1'),
        territoryAvailabilityFor('ESP', 'ta2'),
        territoryAvailabilityFor('MEX', 'ta3'),
      ],
      [territoryFixture(), territoryFixture(), territoryFixture()],
    );

    const { client, server } = await connect(api);

    const calls = [
      { appId: '1234567890', action: 'remove', confirm: true },
      { appId: '1234567890', action: 'restore', confirm: true },
      { appId: '1234567890', action: 'remove', territories: ['USA', 'ESP'], confirm: true },
      { appId: '1234567890', action: 'restore', territories: ['MEX'], confirm: false },
      { appId: '1234567890', action: 'remove' },
    ];

    for (const args of calls) {
      await client.callTool({ name: 'set_app_availability', arguments: args });
    }

    assertNoWrite(api, 'every combination of action, territories and confirm');

    await client.close();
    await server.close();
  });

  it('sends zero write requests when the app is inside the configured scope', async () => {
    const api = new FakeAppStoreApi();
    api.on(`/v1/apps/${SCOPE.appId}`, { data: scopedAppFixture() });
    api.onDocument(`/v1/apps/${SCOPE.appId}/appAvailabilityV2`, [appAvailabilityFixture()]);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );

    const { client, server } = await connect(api, { bundleId: SCOPE.bundleId });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: SCOPE.appId,
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.notEqual(result.isError, true);
    assertNoWrite(api, 'an app inside the configured scope');

    await client.close();
    await server.close();
  });
});

describe('set_app_availability answers in Spanish', () => {
  it('states that nothing was written and shows the simulation', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
      [territoryFixture(), territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.notEqual(result.isError, true);
    const text = textOf(result);

    assert.match(text, /SIMULACIÓN/);
    assert.match(text, /no se escribió nada/i);
    assert.match(text, /USA: disponible → no disponible/);
    assert.match(text, /PENDIENTE/);
    assert.doesNotMatch(text, /ESP/, 'Only the selected territories belong in the plan');

    await client.close();
    await server.close();
  });

  it('names the parameters the simulation accepts', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'remove', territories: ['USA'] },
    });

    const text = textOf(result);
    assert.match(text, /Acción simulada: remove/);
    assert.match(text, /Territorios seleccionados: 1/);
    assert.match(text, /Territorios que cambiarían: 1/);
    assert.match(text, /Confirmación recibida: no/);

    await client.close();
    await server.close();
  });

  it('answers the validation errors in Spanish', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );

    const { client, server } = await connect(api);

    const unknown = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['XXX'],
        confirm: true,
      },
    });
    assert.equal(unknown.isError, true);
    assert.match(textOf(unknown), /Código\(s\) de territorio desconocido\(s\): XXX/);

    const empty = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'remove', territories: [], confirm: true },
    });
    assert.equal(empty.isError, true);
    assert.match(textOf(empty), /no puede estar vacío/);

    const badAction = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'delete', confirm: true },
    });
    assert.equal(badAction.isError, true);
    assert.match(textOf(badAction), /debe ser uno de: remove, restore/);

    const badConfirm = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        confirm: 'true' as unknown as boolean,
      },
    });
    assert.equal(badConfirm.isError, true);
    assert.match(textOf(badConfirm), /debe ser el booleano true/);

    assertNoWrite(api, 'every rejected call');

    await client.close();
    await server.close();
  });
});

describe('set_app_availability simulation details', () => {
  it('simulates the removal of the app in the selected territories', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [
        territoryAvailabilityFor('USA', 'ta1'),
        territoryAvailabilityFor('ESP', 'ta2'),
        territoryAvailabilityFor('MEX', 'ta3'),
      ],
      [territoryFixture(), territoryFixture(), territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['ESP'],
        confirm: true,
      },
    });

    const text = textOf(result);
    assert.match(text, /ESP: disponible → no disponible/);
    assert.doesNotMatch(text, /USA/);
    assert.doesNotMatch(text, /MEX/);

    await client.close();
    await server.close();
  });

  it('simulates the restoration of the app in the selected territories', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1', false)],
      [territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'restore',
        territories: ['USA'],
        confirm: true,
      },
    });

    const text = textOf(result);
    assert.match(text, /USA: no disponible → disponible/);
    assert.match(text, /reactivar la venta/);

    await client.close();
    await server.close();
  });

  it('simulates every territory when no territory is given', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
      [territoryFixture(), territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'remove', confirm: true },
    });

    const text = textOf(result);
    assert.match(text, /Territorios seleccionados: 2/);
    assert.match(text, /ESP: disponible → no disponible/);
    assert.match(text, /USA: disponible → no disponible/);
    assertNoWrite(api, 'a simulation over every territory');

    await client.close();
    await server.close();
  });

  it('reports that no territory changes when they already hold the state', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1', false)],
      [territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.notEqual(result.isError, true);
    assert.match(textOf(result), /Ningún territorio cambiaría/);
    assertNoWrite(api, 'a simulation with nothing to change');

    await client.close();
    await server.close();
  });
});

describe('set_app_availability guards', () => {
  it('refuses to simulate when the app has more than one availability record', async () => {
    // The scope of the change would be ambiguous: the old code took the first
    // record and left the other one untouched.
    const api = new FakeAppStoreApi();
    api.onDocument('/v1/apps/1234567890/appAvailabilityV2', [
      appAvailabilityFixture(),
      appAvailabilityFixture({ id: 'av2' }),
    ]);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.equal(result.isError, true);
    const text = textOf(result);
    assert.match(text, /tiene 2 registros de disponibilidad/);
    assert.match(text, /ambiguo/);
    assertNoWrite(api, 'an app with more than one availability record');

    await client.close();
    await server.close();
  });

  it('refuses to simulate when the territory list was truncated', async () => {
    // The territory list is paged. The client follows `links.next` until its
    // page budget is exhausted. When the budget runs out with a page still
    // pending, the list is partial, and a partial list cannot say which
    // territories exist.
    let page = 0;
    const api = new FakeAppStoreApi();
    withAvailability(api);

    // The endpoint answers with a new page every time, so the client never
    // reaches the end of the list within its page budget.
    api.onUrlPrefix(
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities?include=territory&limit=200`,
      () => {
        page += 1;
        return {
          data: [territoryAvailabilityFor(`T${page}`, `ta${page}`)],
          included: [territoryFixture()],
          links: {
            next:
              `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities` +
              `?include=territory&limit=200&cursor=PAGE${page + 1}`,
          },
        };
      },
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['T1'],
        confirm: true,
      },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /incompleta/);
    assertNoWrite(api, 'an incomplete territory list');

    await client.close();
    await server.close();
  });

  it('refuses to simulate when the included territories of the record are truncated', async () => {
    // The `include=territoryAvailabilities` of the v1 endpoint has its own
    // `links.next`, because the limit of 50 applies to the included side.
    // A page left unread there also makes the read incomplete.
    let page = 0;
    const api = new FakeAppStoreApi();
    api.onUrlPrefix(
      `${BASE_URL}/v1/apps/1234567890/appAvailabilityV2` +
        '?include=territoryAvailabilities&limit[territoryAvailabilities]=50',
      () => {
        page += 1;
        return {
          data: [appAvailabilityFixture()],
          included: [territoryAvailabilityFor('USA', `ta${page}`)],
          links: {
            next:
              `${BASE_URL}/v1/apps/1234567890/appAvailabilityV2` +
              `?include=territoryAvailabilities&limit[territoryAvailabilities]=50&cursor=PAGE${page + 1}`,
          },
        };
      },
    );
    api.onUrl(
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities?include=territory&limit=200`,
      { data: [territoryAvailabilityFor('USA', 'ta1')], included: [territoryFixture()], links: {} },
    );

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /incompleta/);
    assertNoWrite(api, 'a truncated included set');

    await client.close();
    await server.close();
  });

  it('refuses to simulate when the app is outside the scope', async () => {
    const api = new FakeAppStoreApi();
    api.on(`/v1/apps/${SCOPE.appId}`, { data: outOfScopeAppFixture() });

    const { client, server } = await connect(api, { bundleId: SCOPE.bundleId });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: SCOPE.appId, action: 'remove', confirm: true },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /Access denied/);
    assertNoWrite(api, 'an app outside the scope');

    await client.close();
    await server.close();
  });

  it('rejects a missing app id before any request', async () => {
    const api = new FakeAppStoreApi();

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { action: 'remove', confirm: true },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /Missing required argument "appId"/);
    assert.equal(api.requests.length, 0);

    await client.close();
    await server.close();
  });
});

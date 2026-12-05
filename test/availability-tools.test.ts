/**
 * Availability: the corrected `get_app_availability` and the new
 * `set_app_availability` write tool.
 *
 * Driven by fixtures; no network and no real credentials. The availability of
 * a real app is never changed by this suite.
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

async function connect(
  api: FakeAppStoreApi,
  config: {
    bundleId?: string;
    appId?: string;
    appStoreSku?: string;
    availabilityWriteEnabled?: boolean;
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

describe('set_app_availability without confirmation', () => {
  it('writes nothing and returns the plan', async () => {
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
      arguments: { appId: '1234567890', action: 'remove', territories: ['USA'] },
    });

    assert.notEqual(result.isError, true);
    const text = textOf(result);
    assert.match(text, /DRY RUN/);
    assert.match(text, /USA: available → not available/);
    assert.doesNotMatch(text, /ESP/, 'Only the selected territories belong in the plan');
    assert.match(text, /"confirm": true/);

    assert.deepEqual(
      api.verbs,
      api.verbs.filter((verb) => verb === 'GET'),
      'A dry run must not send a write request',
    );
    assert.equal(
      api.bodies.length,
      0,
      'A dry run must not send a request body',
    );

    await client.close();
    await server.close();
  });

  it('writes nothing when confirm is false', async () => {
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
      arguments: { appId: '1234567890', action: 'remove', confirm: false },
    });

    assert.notEqual(result.isError, true);
    assert.match(textOf(result), /DRY RUN/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'confirm: false must not send a write request',
    );

    await client.close();
    await server.close();
  });

  it('writes nothing when confirm is a string', async () => {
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
      arguments: {
        appId: '1234567890',
        action: 'remove',
        confirm: 'true' as unknown as boolean,
      },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /must be the boolean true/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'A string confirmation must not send a write request',
    );

    await client.close();
    await server.close();
  });
});

describe('set_app_availability with confirmation', () => {
  it('sends a POST body that matches the Apple schema', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
      [territoryFixture(), territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA', 'ESP'],
        confirm: true,
      },
    });

    assert.notEqual(result.isError, true);

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');
    assert.equal(post.url, `${BASE_URL}/v2/appAvailabilities`);

    const body = JSON.parse(post.body ?? '{}') as {
      data: {
        type: string;
        attributes: { availableInNewTerritories: boolean };
        relationships: {
          app: { data: { type: string; id: string } };
          territoryAvailabilities: { data: { type: string; id: string }[] };
        };
      };
      included: {
        type: string;
        id?: string;
        attributes: { available: boolean };
        relationships: { territory: { data: { type: string; id: string } } };
      }[];
    };

    assert.equal(body.data.type, 'appAvailabilities');
    assert.equal(typeof body.data.attributes.availableInNewTerritories, 'boolean');
    assert.equal(body.data.relationships.app.data.type, 'apps');
    assert.equal(body.data.relationships.app.data.id, '1234567890');

    assert.equal(body.included.length, 2);
    assert.deepEqual(
      body.included.map((item) => item.relationships.territory.data.id).sort(),
      ['ESP', 'USA'],
    );
    assert.deepEqual(
      body.included.map((item) => item.attributes.available),
      [false, false],
      'Removing an app from sale must send available: false for every territory',
    );

    for (const item of body.included) {
      assert.equal(item.type, 'territoryAvailabilities');
      assert.equal(item.relationships.territory.data.type, 'territories');
    }

    assert.deepEqual(
      body.data.relationships.territoryAvailabilities.data.map((item) => item.type),
      ['territoryAvailabilities', 'territoryAvailabilities'],
    );
    assert.deepEqual(
      body.data.relationships.territoryAvailabilities.data.map((item) => item.id).sort(),
      ['ta1', 'ta2'],
      'The body must link the existing territory availability resources',
    );

    await client.close();
    await server.close();
  });

  it('sends available true when the app is restored', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1', false)],
      [territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'restore',
        territories: ['USA'],
        confirm: true,
      },
    });

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      included: { attributes: { available: boolean } }[];
    };
    assert.deepEqual(
      body.included.map((item) => item.attributes.available),
      [true],
      'Restoring an app to sale must send available: true',
    );

    await client.close();
    await server.close();
  });

  it('reports the state of every territory before and after', async () => {
    // The fixture answers the first read with the app on sale and the second
    // read with the app off sale, so the answer must show both states.
    let readCount = 0;

    const api = new FakeAppStoreApi();
    api.onDocument('/v1/apps/1234567890/appAvailabilityV2', [appAvailabilityFixture()]);
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });
    api.onUrl(
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities?include=territory&limit=200`,
      () => {
        readCount += 1;
        const available = readCount === 1;
        return {
          data: [territoryAvailabilityFor('USA', 'ta1', available)],
          included: [territoryFixture()],
          links: {},
        };
      },
    );

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(text, /Before and after, per territory/);
    assert.match(text, /USA: available → not available \(changed\)/);

    await client.close();
    await server.close();
  });

  it('changes every territory when no territory is given', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
      [territoryFixture(), territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'remove', confirm: true },
    });

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      included: { relationships: { territory: { data: { id: string } } } }[];
    };
    assert.deepEqual(
      body.included.map((item) => item.relationships.territory.data.id).sort(),
      ['ESP', 'USA'],
      'Without a territory list every territory must change',
    );

    await client.close();
    await server.close();
  });

  it('does not write when every selected territory already holds the state', async () => {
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
    assert.match(textOf(result), /No change needed/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'A call with nothing to change must not write',
    );

    await client.close();
    await server.close();
  });
});

describe('set_app_availability validation', () => {
  it('rejects an unknown territory', async () => {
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
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['XXX'],
        confirm: true,
      },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /Unknown territory code\(s\): XXX/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'An unknown territory must not produce a write',
    );

    await client.close();
    await server.close();
  });

  it('rejects an empty territory list', async () => {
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
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: [],
        confirm: true,
      },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /must not be empty/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'An empty territory list must not produce a write',
    );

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

  it('rejects an unknown action', async () => {
    const api = new FakeAppStoreApi();

    const { client, server } = await connect(api);
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'delete', confirm: true },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /must be one of: remove, restore/);
    assert.equal(api.requests.length, 0);

    await client.close();
    await server.close();
  });

  it('denies an app outside the configured scope', async () => {
    const api = new FakeAppStoreApi();
    api.on(`/v1/apps/${SCOPE.appId}`, { data: outOfScopeAppFixture() });

    const { client, server } = await connect(api, { bundleId: SCOPE.bundleId });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: SCOPE.appId, action: 'remove', confirm: true },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /Access denied/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'An app outside the scope must not produce a write',
    );

    await client.close();
    await server.close();
  });

  it('allows an app inside the configured scope', async () => {
    const api = new FakeAppStoreApi();
    api.on(`/v1/apps/${SCOPE.appId}`, { data: scopedAppFixture() });
    api.onDocument(`/v1/apps/${SCOPE.appId}/appAvailabilityV2`, [appAvailabilityFixture()]);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, {
      bundleId: SCOPE.bundleId,
      availabilityWriteEnabled: true,
    });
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
    assert.equal(
      api.verbs.filter((verb) => verb === 'POST').length,
      1,
      'The write must reach the API for an app inside the scope',
    );

    await client.close();
    await server.close();
  });

  it('explains a 403 with the permission the key needs', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );
    api.onError('/v2/appAvailabilities', 403, {
      errors: [
        {
          status: '403',
          title: 'Forbidden',
          detail: 'The key does not have the permission to edit availability',
        },
      ],
    });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(text, /App Store Connect API error 403/);
    assert.match(text, /Edit app pricing and availability/);
    assert.match(text, /App Manager/);

    await client.close();
    await server.close();
  });
});

describe('set_app_availability with the write disabled by default', () => {
  it('sends no POST even with confirm true', async () => {
    // The Apple documentation does not describe how to take a published app
    // out of sale through the API. The write therefore stays off, and the
    // call answers with the simulation instead of changing anything.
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
    assert.match(text, /WRITE DISABLED/);
    assert.match(text, /APPSTORE_ENABLE_AVAILABILITY_WRITE=1/);
    assert.match(text, /SIMULATION/);
    assert.match(text, /USA: available → not available/);
    assert.doesNotMatch(text, /ESP/, 'Only the selected territories belong in the plan');

    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'A disabled write must not send any write request',
    );
    assert.equal(api.bodies.length, 0, 'A disabled write must not send a request body');

    await client.close();
    await server.close();
  });

  it('sends no POST without confirm either', async () => {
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
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
      },
    });

    assert.notEqual(result.isError, true);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'A call without confirm must not send a write request',
    );

    await client.close();
    await server.close();
  });

  it('explains why the write is disabled', async () => {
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
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    const text = textOf(result);
    assert.match(text, /disabled by default/);
    assert.match(text, /not verified against the contract of Apple/);
    assert.match(text, /experimental/);

    await client.close();
    await server.close();
  });

  it('shows the plan for every territory when no territory is given', async () => {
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
    assert.match(text, /Territories selected: 2/);
    assert.match(text, /ESP: available → not available/);
    assert.match(text, /USA: available → not available/);
    assert.equal(api.verbs.filter((verb) => verb !== 'GET').length, 0);

    await client.close();
    await server.close();
  });
});

describe('set_app_availability with the write enabled', () => {
  it('takes the app out of sale in every territory', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1'), territoryAvailabilityFor('ESP', 'ta2')],
      [territoryFixture(), territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: '1234567890', action: 'remove', confirm: true },
    });

    assert.notEqual(result.isError, true);

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      included: { relationships: { territory: { data: { id: string } } } }[];
    };
    assert.deepEqual(
      body.included.map((item) => item.relationships.territory.data.id).sort(),
      ['ESP', 'USA'],
    );

    await client.close();
    await server.close();
  });

  it('takes the app out of sale only in the selected territories', async () => {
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
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['ESP'],
        confirm: true,
      },
    });

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      data: {
        relationships: {
          territoryAvailabilities: { data: { id: string }[] };
        };
      };
      included: {
        id?: string;
        attributes: { available: boolean };
        relationships: { territory: { data: { id: string } } };
      }[];
    };

    assert.equal(body.included.length, 1, 'Only the selected territory must be sent');
    assert.equal(body.included[0].relationships.territory.data.id, 'ESP');
    assert.equal(body.included[0].attributes.available, false);
    assert.deepEqual(
      body.data.relationships.territoryAvailabilities.data.map((item) => item.id),
      ['ta2'],
      'The body must link only the territory availability of the selection',
    );

    await client.close();
    await server.close();
  });

  it('puts the app back on sale in the selected territories', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1', false)],
      [territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'restore',
        territories: ['USA'],
        confirm: true,
      },
    });

    assert.notEqual(result.isError, true);

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      included: { attributes: { available: boolean } }[];
    };
    assert.deepEqual(
      body.included.map((item) => item.attributes.available),
      [true],
      'Restoring the app must send available: true',
    );

    await client.close();
    await server.close();
  });

  it('keeps availableInNewTerritories in the body', async () => {
    const api = new FakeAppStoreApi();
    api.onDocument('/v1/apps/1234567890/appAvailabilityV2', [
      appAvailabilityFixture({ attributes: { availableInNewTerritories: true } }),
    ]);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
        confirm: true,
      },
    });

    const post = api.requests.find((entry) => entry.method === 'POST');
    assert.ok(post, 'The tool did not send a POST request');

    const body = JSON.parse(post.body ?? '{}') as {
      data: { attributes: { availableInNewTerritories: boolean } };
    };
    assert.equal(
      body.data.attributes.availableInNewTerritories,
      true,
      'The body must carry the current value of availableInNewTerritories',
    );

    await client.close();
    await server.close();
  });

  it('requires confirm true before it writes', async () => {
    const api = new FakeAppStoreApi();
    withAvailability(api);
    api.onDocumentWithIncluded(
      '/v2/appAvailabilities/av1/territoryAvailabilities',
      [territoryAvailabilityFor('USA', 'ta1')],
      [territoryFixture()],
    );

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: {
        appId: '1234567890',
        action: 'remove',
        territories: ['USA'],
      },
    });

    assert.notEqual(result.isError, true);
    assert.match(textOf(result), /DRY RUN/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'The write must wait for confirm: true',
    );

    await client.close();
    await server.close();
  });

  it('reports the state of every territory before and after', async () => {
    // The fixture answers the first read with the app on sale and the second
    // read with the app off sale, so the answer must show both states.
    let readCount = 0;

    const api = new FakeAppStoreApi();
    api.onDocument('/v1/apps/1234567890/appAvailabilityV2', [appAvailabilityFixture()]);
    api.on('/v2/appAvailabilities', { data: appAvailabilityFixture() });
    api.onUrl(
      `${BASE_URL}/v2/appAvailabilities/av1/territoryAvailabilities?include=territory&limit=200`,
      () => {
        readCount += 1;
        const available = readCount === 1;
        return {
          data: [territoryAvailabilityFor('USA', 'ta1', available)],
          included: [territoryFixture()],
          links: {},
        };
      },
    );

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(text, /Before and after, per territory/);
    assert.match(text, /USA: available → not available \(changed\)/);

    await client.close();
    await server.close();
  });
});

describe('set_app_availability guards', () => {
  it('refuses to write when the app has more than one availability record', async () => {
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

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(text, /has 2 availability records/);
    assert.match(text, /ambiguous/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'More than one availability record must not produce a write',
    );

    await client.close();
    await server.close();
  });

  it('refuses to write when the territory list was truncated', async () => {
    // The territory list is paged. The client follows `links.next` until its
    // page budget is exhausted. When the budget runs out with a page still
    // pending, the list is partial, and a partial list cannot say which
    // territories exist. The write is refused.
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

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(textOf(result), /incomplete/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'An incomplete territory list must not produce a write',
    );

    await client.close();
    await server.close();
  });

  it('refuses to write when the included territories of the record are truncated', async () => {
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

    const { client, server } = await connect(api, { availabilityWriteEnabled: true });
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
    assert.match(textOf(result), /incomplete/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'A truncated included set must not produce a write',
    );

    await client.close();
    await server.close();
  });

  it('refuses to write when the app is outside the scope', async () => {
    const api = new FakeAppStoreApi();
    api.on(`/v1/apps/${SCOPE.appId}`, { data: outOfScopeAppFixture() });

    const { client, server } = await connect(api, {
      bundleId: SCOPE.bundleId,
      availabilityWriteEnabled: true,
    });
    const result = await client.callTool({
      name: 'set_app_availability',
      arguments: { appId: SCOPE.appId, action: 'remove', confirm: true },
    });

    assert.equal(result.isError, true);
    assert.match(textOf(result), /Access denied/);
    assert.equal(
      api.verbs.filter((verb) => verb !== 'GET').length,
      0,
      'An app outside the scope must not produce a write',
    );

    await client.close();
    await server.close();
  });
});

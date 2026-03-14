import { describe, expect, it } from 'vitest';

import {
	resourceCreate,
	resourceDelete,
	resourceGet,
	resourceGetAll,
} from '../nodes/Passbolt/handlers/resource.handlers';
import { DECRYPTION_FAILED_SENTINEL } from '../nodes/Passbolt/constants';
import { executeContext } from './context';
import { decryptWith, encryptFor, FakePassbolt } from './fakePassbolt';

const R1 = '11111111-1111-4111-8111-111111111111';
const R2 = '22222222-2222-4222-8222-222222222222';

async function withResources(): Promise<FakePassbolt> {
	const passbolt = await FakePassbolt.create();
	const secret = (password: string) =>
		encryptFor(JSON.stringify({ password, description: 'notes' }), passbolt.user.armoredPublic);
	const resources = [
		{ id: R1, name: 'GitHub', secrets: [{ data: await secret('gh-pass') }] },
		{ id: R2, name: 'Broken', secrets: [{ data: 'not a pgp message' }] },
	];
	return passbolt
		.on('GET', `/resources/${R1}.json`, () => structuredClone(resources[0]))
		.on('GET', '/resources.json', () => structuredClone(resources))
		.on('GET', '/resource-types.json', () => [{ id: 'type-pd', slug: 'password-and-description' }])
		.on('POST', '/resources.json', (req) => ({ id: 'new', ...(req.body as object) }))
		.on('DELETE', `/resources/${R1}.json`, () => null);
}

describe('get a password', () => {
	it('decrypts the secret', async () => {
		const passbolt = await withResources();
		const resource = await resourceGet.call(executeContext(passbolt, { resourceId: R1 }), 0);

		expect(resource.name).toBe('GitHub');
		expect(resource.secret_clear).toEqual({ password: 'gh-pass', description: 'notes' });
		expect(passbolt.calls.at(-1)?.qs).toEqual({ 'contain[secret]': 1 });
	});
});

describe('list passwords', () => {
	it('decrypts every secret and flags the ones it cannot read', async () => {
		const passbolt = await withResources();
		const context = executeContext(passbolt, { returnAll: false, limit: 10, filters: {} });
		const resources = await resourceGetAll.call(context, 0);

		expect(resources.map((r) => r.secret_clear)).toEqual([
			{ password: 'gh-pass', description: 'notes' },
			DECRYPTION_FAILED_SENTINEL,
		]);
	});

	it('sends only the filters that are set', async () => {
		const passbolt = await withResources();
		const context = executeContext(passbolt, {
			returnAll: false,
			limit: 10,
			filters: { 'filter[has-parent]': 'folder-1', 'filter[is-favorite]': '' },
		});
		await resourceGetAll.call(context, 0);

		expect(passbolt.calls.at(-1)?.qs).toEqual({
			'filter[has-parent]': 'folder-1',
			'contain[secret]': 1,
			limit: 10,
		});
	});
});

describe('create a password', () => {
	it('encrypts the password and the description for the user', async () => {
		const passbolt = await withResources();
		const context = executeContext(passbolt, {
			name: 'AWS',
			password: 'aws-pass',
			additionalFields: { description: 'root', uri: 'https://aws.example', username: 'ops' },
		});
		const created = await resourceCreate.call(context, 0);

		const sent = passbolt.calls.at(-1)?.body as {
			resource_type_id: string;
			secrets: Array<{ data: string }>;
		};
		expect(created).toMatchObject({ name: 'AWS', uri: 'https://aws.example', username: 'ops' });
		expect(sent.resource_type_id).toBe('type-pd');
		expect(JSON.parse(await decryptWith(sent.secrets[0]!.data, passbolt.user))).toEqual({
			password: 'aws-pass',
			description: 'root',
		});
	});
});

describe('delete a password', () => {
	it('deletes it', async () => {
		const passbolt = await withResources();
		const result = await resourceDelete.call(executeContext(passbolt, { resourceId: R1 }), 0);

		expect(result).toEqual({ deleted: true });
		expect(passbolt.paths('DELETE')).toEqual([`/resources/${R1}.json`]);
	});
});

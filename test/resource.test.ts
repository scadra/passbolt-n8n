import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	resourceCreate,
	resourceDelete,
	resourceGet,
	resourceGetAll,
	resourceMove,
	resourceUpdate,
} from '../nodes/Passbolt/handlers/resource.handlers';
import { executeContext } from './context';
import { fakeSession, paramsContext } from './fakeSession';
import { decryptWith, encryptFor, FakePassbolt, generateKey } from './fakePassbolt';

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
		.on('GET', '/resources.json', (req) => {
			const qs = req.qs as Record<string, unknown>;
			const ids = qs['filter[has-id]'] as string[] | undefined;
			const listed = structuredClone(resources).filter((r) => !ids || ids.includes(r.id));
			// Like Passbolt: no secrets without contain[secret], nor on a paginated request.
			const withSecrets = qs['contain[secret]'] && qs.limit === undefined;
			return listed.map((r) => (withSecrets ? r : { ...r, secrets: [] }));
		})
		.on('GET', '/resource-types.json', () => [{ id: 'type-pd', slug: 'password-and-description' }])
		.on('POST', '/resources.json', (req) => ({ id: 'new', ...(req.body as object) }))
		.on('DELETE', `/resources/${R1}.json`, () => null);
}

describe('get a password', () => {
	it('outputs the resource view of the SDK, metadata and secret decrypted', async () => {
		const session = fakeSession();
		const view = { id: R1, name: 'GitHub', resource_type: 'v5-default', password: 'gh-pass' };
		session.getResourceView.mockResolvedValue(view);
		const resource = await resourceGet.call(paramsContext({ resourceId: R1 }), 0);

		expect(resource).toEqual(view);
		expect(session.getResourceView).toHaveBeenCalledWith(R1);
	});
});

describe('list passwords', () => {
	const views = [
		{ id: 'r1', name: 'GitHub', folder_parent_id: 'f1' },
		{ id: 'r2', name: 'GitLab', folder_parent_id: null },
		{ id: 'r3', name: 'AWS', folder_parent_id: 'f1' },
	];
	const ids = (list: Array<{ id?: unknown }>) => list.map((r) => r.id);

	function withViews() {
		const session = fakeSession();
		session.listResourceViews.mockResolvedValue(structuredClone(views));
		// listResources(search, favoritesOnly, ownedByMe)
		session.listResources.mockImplementation(async (_search, favorites, owned) =>
			favorites ? [{ id: 'r1' }] : owned ? [{ id: 'r1' }, { id: 'r2' }] : [],
		);
		return session;
	}

	it('decrypts names and secrets, and searches the decrypted names', async () => {
		const session = withViews();
		const context = paramsContext({ returnAll: true, filters: { search: 'git' } });

		expect(ids(await resourceGetAll.call(context, 0))).toEqual(['r1', 'r2', 'r3']);
		expect(session.listResourceViews).toHaveBeenCalledWith('git', true);
	});

	it('skips the secrets when asked, and stops at the limit', async () => {
		const session = withViews();
		const context = paramsContext({
			returnAll: false,
			limit: 2,
			decryptSecrets: false,
			filters: {},
		});

		expect(ids(await resourceGetAll.call(context, 0))).toEqual(['r1', 'r2']);
		expect(session.listResourceViews).toHaveBeenCalledWith(undefined, false);
	});

	it.each([
		[{ 'filter[has-parent]': 'f1' }, ['r1', 'r3']],
		[{ 'filter[is-favorite]': '1' }, ['r1']],
		[{ 'filter[is-favorite]': '0' }, ['r2', 'r3']],
		[{ 'filter[is-owned-by-me]': true }, ['r1', 'r2']],
		[{ 'filter[is-shared-with-me]': true }, ['r3']],
		[{ 'filter[has-parent]': 'f1', 'filter[is-owned-by-me]': true }, ['r1']],
	])('filters %j', async (filters, expected) => {
		withViews();
		const context = paramsContext({ returnAll: true, filters });
		expect(ids(await resourceGetAll.call(context, 0))).toEqual(expected);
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

describe('update a password', () => {
	it('encrypts the new secret for every user who has access', async () => {
		const passbolt = await withResources();
		const betty = await generateKey('betty');
		passbolt
			.on('GET', '/users.json', () => [
				{ id: passbolt.userId, gpgkey: { armored_key: passbolt.user.armoredPublic } },
				{ id: 'betty', gpgkey: { armored_key: betty.armoredPublic } },
			])
			.on('PUT', `/resources/${R1}.json`, (req) => req.body);
		const context = executeContext(passbolt, {
			resourceId: R1,
			updateFields: { password: 'new-pass', description: 'rotated' },
		});
		await resourceUpdate.call(context, 0);

		const usersCall = passbolt.calls.find((c) => c.url.endsWith('/users.json'));
		expect(usersCall?.qs).toMatchObject({ 'filter[has-access]': R1, 'contain[gpgkey]': 1 });
		const { secrets } = passbolt.calls.at(-1)?.body as {
			secrets: Array<{ user_id: string; data: string }>;
		};
		expect(secrets.map((s) => s.user_id)).toEqual([passbolt.userId, 'betty']);
		const expected = { password: 'new-pass', description: 'rotated' };
		expect(JSON.parse(await decryptWith(secrets[0]!.data, passbolt.user))).toEqual(expected);
		expect(JSON.parse(await decryptWith(secrets[1]!.data, betty))).toEqual(expected);
	});

	it('keeps the description when only the password changes, and the reverse', async () => {
		const passbolt: FakePassbolt = await withResources();
		passbolt
			.on('GET', '/users.json', () => [
				{ id: passbolt.userId, gpgkey: { armored_key: passbolt.user.armoredPublic } },
			])
			.on('PUT', `/resources/${R1}.json`, (req) => req.body);
		const secretSent = async (updateFields: object) => {
			await resourceUpdate.call(executeContext(passbolt, { resourceId: R1, updateFields }), 0);
			const { secrets } = passbolt.calls.at(-1)?.body as { secrets: Array<{ data: string }> };
			return JSON.parse(await decryptWith(secrets[0]!.data, passbolt.user));
		};

		expect(await secretSent({ password: 'p2' })).toEqual({ password: 'p2', description: 'notes' });
		expect(await secretSent({ description: 'd2' })).toEqual({
			password: 'gh-pass',
			description: 'd2',
		});
	});

	it('only sends the metadata when the password does not change', async () => {
		const passbolt = (await withResources()).on('PUT', `/resources/${R1}.json`, (req) => req.body);
		const context = executeContext(passbolt, {
			resourceId: R1,
			updateFields: { name: 'GitHub 2' },
		});

		expect(await resourceUpdate.call(context, 0)).toEqual({ name: 'GitHub 2' });
	});
});

describe('move a password', () => {
	it('moves it into a folder, or to the root', async () => {
		const passbolt = (await withResources()).on('PUT', `/move/resource/${R1}.json`, () => null);
		const move = (destinationFolderId: string) =>
			resourceMove.call(executeContext(passbolt, { resourceId: R1, destinationFolderId }), 0);

		expect(await move('f1')).toMatchObject({ id: R1 });
		expect(passbolt.calls.at(-2)?.body).toEqual({ folder_parent_id: 'f1' });
		await move('');
		expect(passbolt.calls.at(-2)?.body).toEqual({ folder_parent_id: null });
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

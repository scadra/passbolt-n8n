import { describe, expect, it } from 'vitest';

import {
	getPermissions,
	shareFolder,
	shareResource,
	unshareResource,
} from '../nodes/Passbolt/handlers/share.handlers';
import { executeContext } from './context';
import { decryptWith, encryptFor, FakePassbolt, generateKey } from './fakePassbolt';

const R1 = 'r1';

let permissions: object[] = [];

async function withSharedResource() {
	permissions = [{ id: 'p-owner', aro: 'User', aro_foreign_key: 'ada', type: 15 }];
	const passbolt = await FakePassbolt.create();
	const betty = await generateKey('betty');
	const carol = await generateKey('carol');
	const secret = await encryptFor('{"password":"p"}', passbolt.user.armoredPublic);
	passbolt
		.on('GET', `/resources/${R1}.json`, () => ({ id: R1, secrets: [{ data: secret }] }))
		.on('GET', '/users/betty.json', () => ({
			id: 'betty',
			gpgkey: { armored_key: betty.armoredPublic },
		}))
		.on('GET', '/users/carol.json', () => ({
			id: 'carol',
			gpgkey: { armored_key: carol.armoredPublic },
		}))
		.on('GET', '/users/nokey.json', () => ({ id: 'nokey' }))
		.on('GET', '/groups/g1.json', () => ({
			id: 'g1',
			groups_users: [{ user_id: 'carol' }, { user_id: 'nokey' }],
		}))
		.on('GET', `/permissions/resource/${R1}.json`, () => permissions)
		.on('PUT', `/share/resource/${R1}.json`, () => null);
	return { passbolt, betty, carol };
}

function shareBody(passbolt: FakePassbolt) {
	return passbolt.calls.at(-1)?.body as {
		permissions: Array<Record<string, unknown>>;
		secrets: Array<{ user_id: string; data: string }>;
	};
}

describe('share a password', () => {
	it('with a user: one permission, the secret encrypted for them', async () => {
		const { passbolt, betty } = await withSharedResource();
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'user',
			shareUserId: 'betty',
			permissionType: 7,
		});
		const result = await shareResource.call(context, 0);

		const body = shareBody(passbolt);
		expect(body.permissions).toEqual([
			{
				is_new: true,
				aro: 'User',
				aro_foreign_key: 'betty',
				aco: 'Resource',
				aco_foreign_key: R1,
				type: 7,
			},
		]);
		expect(body.secrets.map((s) => s.user_id)).toEqual(['betty']);
		expect(await decryptWith(body.secrets[0]!.data, betty)).toBe('{"password":"p"}');
		expect(result).toEqual({
			shared: true,
			resource_id: R1,
			aro: 'User',
			aro_foreign_key: 'betty',
			type: 7,
			secrets_added: 1,
		});
	});

	it('with a group: a secret for each member who has a key', async () => {
		const { passbolt, carol } = await withSharedResource();
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'group',
			shareGroupId: 'g1',
			permissionType: 1,
		});
		await shareResource.call(context, 0);

		const body = shareBody(passbolt);
		expect(body.permissions[0]).toMatchObject({ aro: 'Group', aro_foreign_key: 'g1', type: 1 });
		expect(body.secrets.map((s) => s.user_id)).toEqual(['carol']);
		expect(await decryptWith(body.secrets[0]!.data, carol)).toBe('{"password":"p"}');
		expect(context.logger.warn).toHaveBeenCalledWith(expect.stringContaining('nokey'));
	});

	it('changes the permission of a user who already has access', async () => {
		const { passbolt } = await withSharedResource();
		permissions.push({ id: 'p-betty', aro: 'User', aro_foreign_key: 'betty', type: 1 });
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'user',
			shareUserId: 'betty',
			permissionType: 7,
		});
		const result = await shareResource.call(context, 0);

		expect(shareBody(passbolt)).toEqual({
			permissions: [
				{
					id: 'p-betty',
					aro: 'User',
					aro_foreign_key: 'betty',
					aco: 'Resource',
					aco_foreign_key: R1,
					type: 7,
				},
			],
			secrets: [],
		});
		expect(result).toMatchObject({ type: 7, secrets_added: 0 });
	});

	it('does nothing when the permission is already the one asked', async () => {
		const { passbolt } = await withSharedResource();
		permissions.push({ id: 'p-g1', aro: 'Group', aro_foreign_key: 'g1', type: 1 });
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'group',
			shareGroupId: 'g1',
			permissionType: 1,
		});
		await shareResource.call(context, 0);

		expect(passbolt.paths('PUT')).toEqual([]);
	});

	it('refuses a user without a key', async () => {
		const { passbolt } = await withSharedResource();
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'user',
			shareUserId: 'nokey',
			permissionType: 1,
		});
		await expect(shareResource.call(context, 0)).rejects.toThrow('no GPG public key');
	});
});

describe('get the permissions of a password', () => {
	it('lists users and groups with the name of their permission', async () => {
		const passbolt = (await FakePassbolt.create()).on(
			'GET',
			`/permissions/resource/${R1}.json`,
			() => [
				{
					id: 'p1',
					aro: 'User',
					aro_foreign_key: 'ada',
					type: 15,
					user: {
						username: 'ada@passbolt.test',
						profile: { first_name: 'Ada', last_name: 'Lovelace' },
					},
					group: null,
				},
				{
					id: 'p2',
					aro: 'Group',
					aro_foreign_key: 'g1',
					type: 1,
					user: null,
					group: { name: 'Ops' },
				},
			],
		);
		const permissions = await getPermissions.call(executeContext(passbolt, { resourceId: R1 }), 0);

		expect(permissions).toEqual([
			{
				id: 'p1',
				resource_id: R1,
				aro: 'User',
				aro_foreign_key: 'ada',
				name: 'Ada Lovelace',
				username: 'ada@passbolt.test',
				type: 15,
				permission: 'owner',
			},
			{
				id: 'p2',
				resource_id: R1,
				aro: 'Group',
				aro_foreign_key: 'g1',
				name: 'Ops',
				username: null,
				type: 1,
				permission: 'read',
			},
		]);
	});
});

describe('unshare a password', () => {
	it('deletes the permission of the user', async () => {
		const { passbolt } = await withSharedResource();
		permissions.push({ id: 'p-betty', aro: 'User', aro_foreign_key: 'betty', type: 7 });
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'user',
			shareUserId: 'betty',
		});

		expect(await unshareResource.call(context, 0)).toMatchObject({ unshared: true });
		expect(shareBody(passbolt).permissions).toEqual([
			expect.objectContaining({ id: 'p-betty', delete: true }),
		]);
	});

	it('does nothing for a group without direct access', async () => {
		const { passbolt } = await withSharedResource();
		const context = executeContext(passbolt, {
			resourceId: R1,
			shareWith: 'group',
			shareGroupId: 'g1',
		});

		expect(await unshareResource.call(context, 0)).toMatchObject({ unshared: false });
		expect(passbolt.paths('PUT')).toEqual([]);
	});
});

describe('share a folder', () => {
	async function withFolder(permissions: object[]) {
		return (await FakePassbolt.create())
			.on('GET', '/folders/f1.json', () => ({ id: 'f1', permissions }))
			.on('PUT', '/share/folder/f1.json', () => null);
	}

	it('adds a permission', async () => {
		const passbolt = await withFolder([]);
		const context = executeContext(passbolt, {
			folderId: 'f1',
			shareWith: 'group',
			shareGroupId: 'g1',
			permissionType: 7,
			includeContent: false,
		});
		expect(await shareFolder.call(context, 0)).toMatchObject({ shared: true, folder_id: 'f1' });
		expect(passbolt.calls.at(-1)?.body).toEqual({
			permissions: [
				{
					is_new: true,
					aro: 'Group',
					aro_foreign_key: 'g1',
					aco: 'Folder',
					aco_foreign_key: 'f1',
					type: 7,
				},
			],
		});
	});

	it('changes the permission someone already has', async () => {
		const passbolt = await withFolder([
			{ id: 'p1', aro: 'User', aro_foreign_key: 'betty', type: 1 },
		]);
		const context = executeContext(passbolt, {
			folderId: 'f1',
			shareWith: 'user',
			shareUserId: 'betty',
			permissionType: 15,
			includeContent: false,
		});
		await shareFolder.call(context, 0);
		expect(passbolt.calls.at(-1)?.body).toEqual({
			permissions: [
				{
					id: 'p1',
					aro: 'User',
					aro_foreign_key: 'betty',
					aco: 'Folder',
					aco_foreign_key: 'f1',
					type: 15,
				},
			],
		});
	});
});

describe('share a folder with its content', () => {
	it('shares owned passwords and folders at any depth, and skips the others', async () => {
		const { passbolt } = await withSharedResource();
		const owner = { type: 15 };
		const byParent: Record<string, { resources: object[]; folders: object[] }> = {
			f1: {
				resources: [
					{ id: R1, permission: owner },
					{ id: 'not-mine', permission: { type: 7 } },
				],
				folders: [{ id: 'f2', permission: owner }],
			},
			f2: { resources: [], folders: [] },
		};
		const list = (kind: 'resources' | 'folders') => (req: { qs?: object }) =>
			byParent[(req.qs as Record<string, string>)['filter[has-parent]']!]![kind];
		passbolt
			.on('GET', '/resources.json', list('resources'))
			.on('GET', '/folders.json', list('folders'))
			.on('GET', '/folders/f1.json', () => ({ id: 'f1', permissions: [] }))
			.on('GET', '/folders/f2.json', () => ({ id: 'f2', permissions: [] }))
			.on('PUT', '/share/folder/f1.json', () => null)
			.on('PUT', '/share/folder/f2.json', () => null);
		const context = executeContext(passbolt, {
			folderId: 'f1',
			shareWith: 'user',
			shareUserId: 'betty',
			permissionType: 1,
			includeContent: true,
		});

		expect(await shareFolder.call(context, 0)).toMatchObject({
			folders_shared: 2,
			resources_shared: 1,
			secrets_added: 1,
			skipped: 1,
		});
		expect(passbolt.paths('PUT')).toEqual([
			'/share/folder/f1.json',
			`/share/resource/${R1}.json`,
			'/share/folder/f2.json',
		]);
	});
});

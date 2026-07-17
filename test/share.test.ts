import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	getPermissions,
	shareFolder,
	shareResource,
	unshareResource,
} from '../nodes/Passbolt/handlers/share.handlers';
import { fakeSession, paramsContext } from './fakeSession';

const R1 = 'r1';

describe('share a password', () => {
	it('with a user', async () => {
		const session = fakeSession();
		const context = paramsContext({
			resourceId: R1,
			shareWith: 'user',
			shareUserId: { __rl: true, mode: 'list', value: 'betty' },
			permissionType: 7,
		});

		expect(await shareResource.call(context, 0)).toEqual({
			shared: true,
			resource_id: R1,
			aro: 'User',
			aro_foreign_key: 'betty',
			type: 7,
		});
		expect(session.shareResource).toHaveBeenCalledWith(R1, ['betty'], [], 7);
	});

	it('with a group', async () => {
		const session = fakeSession();
		const context = paramsContext({
			resourceId: R1,
			shareWith: 'group',
			shareGroupId: 'g1',
			permissionType: 1,
		});
		await shareResource.call(context, 0);
		expect(session.shareResource).toHaveBeenCalledWith(R1, [], ['g1'], 1);
	});
});

describe('get the permissions of a password', () => {
	it('lists users and groups with the name of their permission', async () => {
		const session = fakeSession();
		session.getResourcePermissions.mockResolvedValue([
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
		]);

		expect(await getPermissions.call(paramsContext({ resourceId: R1 }), 0)).toEqual([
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
	it('revokes the access of a user who has one', async () => {
		const session = fakeSession();
		session.getResourcePermissions.mockResolvedValue([
			{ id: 'p', aro: 'User', aro_foreign_key: 'betty', type: 7 },
		]);
		const context = paramsContext({ resourceId: R1, shareWith: 'user', shareUserId: 'betty' });

		expect(await unshareResource.call(context, 0)).toMatchObject({ unshared: true });
		expect(session.shareResource).toHaveBeenCalledWith(R1, ['betty'], [], -1);
	});

	it('does nothing for a group without direct access', async () => {
		const session = fakeSession();
		session.getResourcePermissions.mockResolvedValue([]);
		const context = paramsContext({ resourceId: R1, shareWith: 'group', shareGroupId: 'g1' });

		expect(await unshareResource.call(context, 0)).toMatchObject({ unshared: false });
		expect(session.shareResource).not.toHaveBeenCalled();
	});
});

describe('share a folder', () => {
	it('with or without what is inside', async () => {
		const session = fakeSession();
		const share = (includeContent: boolean) =>
			shareFolder.call(
				paramsContext({
					folderId: 'f1',
					shareWith: 'group',
					shareGroupId: 'g1',
					permissionType: 7,
					includeContent,
				}),
				0,
			);

		expect(await share(true)).toMatchObject({
			shared: true,
			folder_id: 'f1',
			include_content: true,
		});
		expect(session.shareFolder).toHaveBeenLastCalledWith('f1', [], ['g1'], 7, true);
		await share(false);
		expect(session.shareFolder).toHaveBeenLastCalledWith('f1', [], ['g1'], 7, false);
	});
});

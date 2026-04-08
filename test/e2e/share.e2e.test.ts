import { afterAll, describe, expect, it } from 'vitest';

import { e2e, run, unique } from './env';

describe.runIf(e2e)('share', () => {
	const resources: string[] = [];
	const folders: string[] = [];
	const userId = e2e?.shareUserId;
	const groupId = e2e?.shareGroupId;

	const createPassword = async (folderId?: string) => {
		const [created] = await run({
			resource: 'resource',
			operation: 'create',
			name: unique('shared'),
			password: 'shared-pass',
			additionalFields: folderId ? { folder_parent_id: folderId } : {},
		});
		resources.push(created?.id as string);
		return created?.id as string;
	};
	const permissionsOf = async (resourceId: string) =>
		Object.fromEntries(
			(await run({ resource: 'share', operation: 'getPermissions', resourceId })).map((p) => [
				p.aro_foreign_key,
				p.permission,
			]),
		);

	afterAll(async () => {
		for (const resourceId of resources) {
			await run({ resource: 'resource', operation: 'delete', resourceId });
		}
		for (const folderId of folders.reverse()) {
			await run({ resource: 'folder', operation: 'delete', folderId });
		}
	});

	it('shares a password with a user, changes the permission, then removes it', async () => {
		const resourceId = await createPassword();
		const share = (permissionType: number) =>
			run({
				resource: 'share',
				operation: 'shareResource',
				resourceId,
				shareWith: 'user',
				shareUserId: userId,
				permissionType,
			});

		expect((await share(1))[0]).toMatchObject({ shared: true, secrets_added: 1 });
		expect((await permissionsOf(resourceId))[userId as string]).toBe('read');

		expect((await share(7))[0]).toMatchObject({ secrets_added: 0 });
		expect((await permissionsOf(resourceId))[userId as string]).toBe('update');

		const [unshared] = await run({
			resource: 'share',
			operation: 'unshareResource',
			resourceId,
			shareWith: 'user',
			shareUserId: userId,
		});
		expect(unshared).toMatchObject({ unshared: true });
		expect(await permissionsOf(resourceId)).not.toHaveProperty(userId as string);
	});

	it('shares a password with a group', async () => {
		const resourceId = await createPassword();
		const [shared] = await run({
			resource: 'share',
			operation: 'shareResource',
			resourceId,
			shareWith: 'group',
			shareGroupId: groupId,
			permissionType: 1,
		});
		expect(shared?.secrets_added).toBeGreaterThan(0);
		expect((await permissionsOf(resourceId))[groupId as string]).toBe('read');
	});

	it('shares a folder and what is inside', async () => {
		const [folder] = await run({
			resource: 'folder',
			operation: 'create',
			name: unique('shared folder'),
			additionalFields: {},
		});
		folders.push(folder?.id as string);
		const [subfolder] = await run({
			resource: 'folder',
			operation: 'create',
			name: unique('shared subfolder'),
			additionalFields: { folder_parent_id: folder?.id },
		});
		folders.push(subfolder?.id as string);
		const nested = await createPassword(subfolder?.id as string);

		const [shared] = await run({
			resource: 'share',
			operation: 'shareFolder',
			folderId: folder?.id,
			shareWith: 'user',
			shareUserId: userId,
			permissionType: 1,
			includeContent: true,
		});
		expect(shared).toMatchObject({ folders_shared: 2, resources_shared: 1, secrets_added: 1 });
		expect((await permissionsOf(nested))[userId as string]).toBe('read');
	});
});

import { afterAll, describe, expect, it } from 'vitest';

import { e2e, run, unique } from './env';

describe.runIf(e2e)('passwords', () => {
	const resources: string[] = [];
	const folders: string[] = [];

	afterAll(async () => {
		for (const resourceId of resources) {
			await run({ resource: 'resource', operation: 'delete', resourceId });
		}
		for (const folderId of folders) {
			await run({ resource: 'folder', operation: 'delete', folderId });
		}
	});

	it('creates, reads, lists, updates, moves and deletes a password', async () => {
		const [folder] = await run({
			resource: 'folder',
			operation: 'create',
			name: unique('passwords'),
			additionalFields: {},
		});
		folders.push(folder?.id as string);

		const name = unique('password');
		const [created] = await run({
			resource: 'resource',
			operation: 'create',
			name,
			password: 'first-pass',
			additionalFields: {
				description: 'notes',
				uri: 'https://example.com',
				username: 'ops',
				folder_parent_id: folder?.id,
			},
		});
		const resourceId = created?.id as string;
		resources.push(resourceId);
		expect(created).toMatchObject({ name, username: 'ops', folder_parent_id: folder?.id });

		const [read] = await run({ resource: 'resource', operation: 'get', resourceId });
		expect(read).toMatchObject({
			name,
			username: 'ops',
			uri: 'https://example.com',
			description: 'notes',
			password: 'first-pass',
		});

		const listed = await run({
			resource: 'resource',
			operation: 'getAll',
			returnAll: false,
			limit: 10,
			filters: { 'filter[has-parent]': folder?.id },
		});
		expect(listed).toEqual([
			expect.objectContaining({ id: resourceId, name, password: 'first-pass' }),
		]);

		const searched = await run({
			resource: 'resource',
			operation: 'getAll',
			returnAll: true,
			decryptSecrets: false,
			filters: { search: name },
		});
		expect(searched.map((r) => r.id)).toEqual([resourceId]);

		await run({
			resource: 'resource',
			operation: 'update',
			resourceId,
			updateFields: { password: 'second-pass', username: 'admin' },
		});
		const [updated] = await run({ resource: 'resource', operation: 'get', resourceId });
		expect(updated).toMatchObject({
			name,
			username: 'admin',
			password: 'second-pass',
			description: 'notes',
		});

		const [moved] = await run({
			resource: 'resource',
			operation: 'move',
			resourceId,
			destinationFolderId: '',
		});
		expect(moved?.folder_parent_id).toBeNull();

		const [deleted] = await run({ resource: 'resource', operation: 'delete', resourceId });
		expect(deleted).toEqual({ deleted: true });
		resources.pop();
	});

	it('reports the validation error of the server', async () => {
		await expect(
			run({
				resource: 'resource',
				operation: 'create',
				name: '',
				password: 'p',
				additionalFields: {},
			}),
		).rejects.toThrow('Could not validate resource data.');
	});
});

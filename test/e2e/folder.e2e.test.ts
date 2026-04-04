import { afterAll, describe, expect, it } from 'vitest';

import { e2e, run, unique } from './env';

describe.runIf(e2e)('folders', () => {
	const created: string[] = [];
	const create = async (name: string, parent?: string) => {
		const [folder] = await run({
			resource: 'folder',
			operation: 'create',
			name,
			additionalFields: parent ? { folder_parent_id: parent } : {},
		});
		created.unshift(folder?.id as string);
		return folder as { id: string; name: string; folder_parent_id: string | null };
	};

	afterAll(async () => {
		for (const folderId of created) {
			await run({ resource: 'folder', operation: 'delete', folderId });
		}
	});

	it('creates, finds, renames, moves and deletes folders', async () => {
		const parent = await create(unique('parent'));
		const child = await create(unique('child'), parent.id);
		expect(child.folder_parent_id).toBe(parent.id);

		const found = await run({
			resource: 'folder',
			operation: 'getAll',
			returnAll: true,
			filters: { 'filter[search]': parent.name },
		});
		expect(found.map((f) => f.id)).toEqual([parent.id]);

		const [renamed] = await run({
			resource: 'folder',
			operation: 'update',
			folderId: { __rl: true, mode: 'id', value: child.id },
			updateFields: { name: `${child.name} renamed` },
		});
		expect(renamed?.name).toBe(`${child.name} renamed`);

		const [atRoot] = await run({
			resource: 'folder',
			operation: 'move',
			folderId: child.id,
			destinationFolderId: '',
		});
		expect(atRoot?.folder_parent_id).toBeNull();

		const [backInside] = await run({
			resource: 'folder',
			operation: 'update',
			folderId: child.id,
			updateFields: { folder_parent_id: parent.id },
		});
		expect(backInside?.folder_parent_id).toBe(parent.id);
	});
});

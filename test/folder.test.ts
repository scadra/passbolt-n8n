import { describe, expect, it } from 'vitest';

import {
	folderCreate,
	folderDelete,
	folderGet,
	folderGetAll,
	folderMove,
	folderUpdate,
} from '../nodes/Passbolt/handlers/folder.handlers';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';

async function withFolders(): Promise<FakePassbolt> {
	const folder = { id: 'f1', name: 'Ops', folder_parent_id: null as string | null };
	return (await FakePassbolt.create())
		.on('GET', '/folders.json', () => [folder])
		.on('GET', '/folders/f1.json', () => folder)
		.on('POST', '/folders.json', (req) => ({ id: 'f2', ...(req.body as object) }))
		.on('PUT', '/folders/f1.json', (req) => Object.assign(folder, req.body))
		.on('PUT', '/move/folder/f1.json', (req) => {
			folder.folder_parent_id = (req.body as { folder_parent_id: string }).folder_parent_id;
			return null;
		})
		.on('DELETE', '/folders/f1.json', () => null);
}

describe('folders', () => {
	it('creates a folder in a parent', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, {
			name: 'Prod',
			additionalFields: { folder_parent_id: 'f1' },
		});
		expect(await folderCreate.call(context, 0)).toEqual({
			id: 'f2',
			name: 'Prod',
			folder_parent_id: 'f1',
		});
	});

	it('gets and lists folders', async () => {
		const passbolt = await withFolders();
		expect(await folderGet.call(executeContext(passbolt, { folderId: 'f1' }), 0)).toMatchObject({
			name: 'Ops',
		});
		const list = executeContext(passbolt, { returnAll: false, limit: 10, filters: {} });
		expect(await folderGetAll.call(list, 0)).toHaveLength(1);
	});

	it('renames a folder', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, { folderId: 'f1', updateFields: { name: 'Infra' } });
		expect(await folderUpdate.call(context, 0)).toMatchObject({ name: 'Infra' });
	});

	it('moves a folder with the move endpoint', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, {
			folderId: 'f1',
			updateFields: { folder_parent_id: 'p1' },
		});
		expect(await folderUpdate.call(context, 0)).toMatchObject({ folder_parent_id: 'p1' });
		expect(passbolt.paths('PUT')).toEqual(['/move/folder/f1.json']);
	});

	it('moves a folder to the root', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, { folderId: 'f1', destinationFolderId: '' });
		expect(await folderMove.call(context, 0)).toMatchObject({ id: 'f1', folder_parent_id: null });
		expect(passbolt.calls.at(-2)?.body).toEqual({ folder_parent_id: null });
	});

	it('deletes a folder picked from the list', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, {
			folderId: { __rl: true, mode: 'list', value: 'f1' },
		});
		expect(await folderDelete.call(context, 0)).toEqual({ deleted: true });
	});
});

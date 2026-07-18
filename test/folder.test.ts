import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	folderCreate,
	folderDelete,
	folderGet,
	folderGetAll,
	folderMove,
	folderUpdate,
} from '../nodes/Passbolt/handlers/folder.handlers';
import { fakeSession, paramsContext } from './fakeSession';

describe('folders', () => {
	it('creates a folder in a parent', async () => {
		const session = fakeSession();
		session.createFolder.mockResolvedValue({ id: 'f2', name: 'Prod' });
		const context = paramsContext({ name: 'Prod', additionalFields: { folder_parent_id: 'f1' } });

		expect(await folderCreate.call(context, 0)).toEqual({ id: 'f2', name: 'Prod' });
		expect(session.createFolder).toHaveBeenCalledWith('Prod', 'f1');
	});

	it('gets a folder picked from the list', async () => {
		const session = fakeSession();
		session.getFolder.mockResolvedValue({ id: 'f1' });
		const context = paramsContext({ folderId: { __rl: true, mode: 'list', value: 'f1' } });

		expect(await folderGet.call(context, 0)).toEqual({ id: 'f1' });
	});

	it('lists folders searched by name, in a parent, up to the limit', async () => {
		const session = fakeSession();
		session.listFolders.mockResolvedValue([
			{ id: 'a', folder_parent_id: 'p' },
			{ id: 'b', folder_parent_id: null },
			{ id: 'c', folder_parent_id: 'p' },
		]);
		const context = paramsContext({
			returnAll: false,
			limit: 1,
			filters: { 'filter[search]': 'ops', 'filter[has-parent]': 'p' },
		});

		expect(await folderGetAll.call(context, 0)).toEqual([{ id: 'a', folder_parent_id: 'p' }]);
		expect(session.listFolders).toHaveBeenCalledWith('ops');
	});

	it('renames and moves a folder', async () => {
		const session = fakeSession();
		session.getFolder.mockResolvedValue({ id: 'f1', name: 'Infra' });
		const context = paramsContext({
			folderId: 'f1',
			updateFields: { name: 'Infra', folder_parent_id: 'p1' },
		});

		expect(await folderUpdate.call(context, 0)).toEqual({ id: 'f1', name: 'Infra' });
		expect(session.moveFolder).toHaveBeenCalledWith('f1', 'p1');
		expect(session.renameFolder).toHaveBeenCalledWith('f1', 'Infra');
	});

	it('moves a folder to the root', async () => {
		const session = fakeSession();
		await folderMove.call(paramsContext({ folderId: 'f1', destinationFolderId: '' }), 0);
		expect(session.moveFolder).toHaveBeenCalledWith('f1', null);
	});

	it('deletes a folder', async () => {
		const session = fakeSession();
		expect(await folderDelete.call(paramsContext({ folderId: 'f1' }), 0)).toEqual({
			deleted: true,
		});
		expect(session.deleteFolder).toHaveBeenCalledWith('f1');
	});
});

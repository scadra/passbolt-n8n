import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import { DELETE_SUCCESS } from '../constants';
import type { Folder } from '../sdk';
import { withSession } from '../session';
import { getId, Param } from './utils';

function folderOutput(folder: Folder): JsonObject {
	return folder as unknown as JsonObject;
}

export async function folderCreate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const name = this.getNodeParameter(Param.NAME, i) as string;
	const additionalFields = this.getNodeParameter(Param.ADDITIONAL_FIELDS, i) as {
		folder_parent_id?: string;
	};
	return withSession(this, async (session) =>
		folderOutput(await session.createFolder(name, additionalFields.folder_parent_id || null)),
	);
}

export async function folderDelete(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const folderId = getId.call(this, Param.FOLDER_ID, i);
	await withSession(this, async (session) => session.deleteFolder(folderId));
	return DELETE_SUCCESS;
}

export async function folderGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const folderId = getId.call(this, Param.FOLDER_ID, i);
	return withSession(this, async (session) => folderOutput(await session.getFolder(folderId)));
}

/** Lists folders, searched by name by the server; the parent filter and the limit apply here. */
export async function folderGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const filters = this.getNodeParameter(Param.FILTERS, i, {}) as {
		'filter[search]'?: string;
		'filter[has-parent]'?: string;
	};
	const limit = returnAll ? Infinity : this.getNodeParameter(Param.LIMIT, i);

	let folders = await withSession(this, async (session) =>
		session.listFolders(filters['filter[search]'] || null),
	);
	const parentId = filters['filter[has-parent]'];
	if (parentId) folders = folders.filter((folder) => folder.folder_parent_id === parentId);
	return folders.slice(0, limit).map(folderOutput);
}

/** Renames and/or moves a folder. */
export async function folderUpdate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const folderId = getId.call(this, Param.FOLDER_ID, i);
	const updateFields = this.getNodeParameter(Param.UPDATE_FIELDS, i) as {
		name?: string;
		folder_parent_id?: string;
	};
	return withSession(this, async (session) => {
		if (updateFields.folder_parent_id) {
			await session.moveFolder(folderId, updateFields.folder_parent_id);
		}
		if (updateFields.name) await session.renameFolder(folderId, updateFields.name);
		return folderOutput(await session.getFolder(folderId));
	});
}

/** Moves a folder into another folder, or to the root when no folder is chosen. */
export async function folderMove(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const folderId = getId.call(this, Param.FOLDER_ID, i);
	const destinationId = this.getNodeParameter(Param.DESTINATION_FOLDER_ID, i, '') as string;
	return withSession(this, async (session) => {
		await session.moveFolder(folderId, destinationId || null);
		return folderOutput(await session.getFolder(folderId));
	});
}

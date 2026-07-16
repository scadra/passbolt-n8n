import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import { DELETE_SUCCESS } from '../constants';
import { getId, Param } from './utils';
import type { NewResource, ResourceChanges, ResourceView } from '../sdk';
import { withSession } from '../session';

/** A resource view as n8n output: plain JSON. */
function viewOutput(view: ResourceView): JsonObject {
	return view as unknown as JsonObject;
}

/**
 * Creates a password with the SDK, of the type the server creates by default (v5 when
 * enabled, metadata encrypted), and outputs its resource view.
 */
export async function resourceCreate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const name = this.getNodeParameter(Param.NAME, i) as string;
	const password = this.getNodeParameter(Param.PASSWORD, i) as string;
	const additionalFields = this.getNodeParameter(Param.ADDITIONAL_FIELDS, i) as {
		description?: string;
		folder_parent_id?: string;
		uri?: string;
		username?: string;
	};

	const newResource: NewResource = {
		name,
		password,
		username: additionalFields.username || null,
		uris: additionalFields.uri ? [additionalFields.uri] : [],
		description: additionalFields.description || null,
		folder_parent_id: additionalFields.folder_parent_id || null,
	};
	return withSession(this, async (session) => {
		const created = await session.createResource(newResource);
		return viewOutput(await session.getResourceView(created.id));
	});
}

/** Deletes a password. */
export async function resourceDelete(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	await withSession(this, async (session) => session.deleteResource(resourceId));
	return DELETE_SUCCESS;
}

/**
 * Fetches a password with the SDK: its v5 metadata (name, username, URIs…) and its secret
 * decrypted, for every resource type. Outputs the SDK's resource view: `name`,
 * `username`, `uri(s)`, `description`, `password`, `secret`, `resource_type`…
 */
export async function resourceGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	return withSession(this, async (session) =>
		viewOutput(await session.getResourceView(resourceId)),
	);
}

/** The Get Many filters, as the node parameters name them. */
interface ResourceFilters {
	search?: string;
	'filter[has-parent]'?: string;
	'filter[is-favorite]'?: '' | '1' | '0';
	'filter[is-owned-by-me]'?: boolean;
	'filter[is-shared-with-me]'?: boolean;
}

/** Secrets decrypted at once by Get Many. */
const SECRETS_IN_PARALLEL = 10;

/**
 * Lists passwords with the SDK, their v5 metadata decrypted. The SDK searches the
 * decrypted names; the other filters and the limit apply here, with the IDs of the
 * favorite or owned resources when they are asked for. Secrets are decrypted last, only
 * for the passwords returned: decrypting every secret of a large vault takes minutes.
 */
export async function resourceGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const decryptSecrets = this.getNodeParameter(Param.DECRYPT_SECRETS, i, true) as boolean;
	const filters = this.getNodeParameter(Param.FILTERS, i, {}) as ResourceFilters;
	const limit = returnAll ? Infinity : this.getNodeParameter(Param.LIMIT, i);

	return withSession(this, async (session) => {
		let list = await session.listResourceViews(filters.search || undefined, false);

		const folderId = filters['filter[has-parent]'];
		if (folderId) list = list.filter((view) => view.folder_parent_id === folderId);

		const favorite = filters['filter[is-favorite]'];
		if (favorite === '1' || favorite === '0') {
			const ids = new Set((await session.listResources(null, true, null)).map((r) => r.id));
			list = list.filter((view) => ids.has(view.id) === (favorite === '1'));
		}

		const owned = filters['filter[is-owned-by-me]'];
		const sharedWithMe = filters['filter[is-shared-with-me]'];
		if (owned || sharedWithMe) {
			const ids = new Set((await session.listResources(null, null, true)).map((r) => r.id));
			if (owned) list = list.filter((view) => ids.has(view.id));
			if (sharedWithMe) list = list.filter((view) => !ids.has(view.id));
		}

		list = list.slice(0, limit);
		if (!decryptSecrets) return list.map(viewOutput);

		const withSecrets: JsonObject[] = [];
		for (let start = 0; start < list.length; start += SECRETS_IN_PARALLEL) {
			const batch = list.slice(start, start + SECRETS_IN_PARALLEL);
			withSecrets.push(
				...(await Promise.all(
					batch.map(async (view) => viewOutput(await session.getResourceView(view.id))),
				)),
			);
		}
		return withSecrets;
	});
}

/**
 * Updates a password with the SDK: only the fields given change. A new password or
 * description is encrypted again for every user who has access. Outputs the view.
 */
export async function resourceUpdate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const updateFields = this.getNodeParameter(Param.UPDATE_FIELDS, i) as {
		name?: string;
		description?: string;
		password?: string;
		uri?: string;
		username?: string;
	};

	const changes: ResourceChanges = {};
	if (updateFields.name) changes.name = updateFields.name;
	if (updateFields.username !== undefined) changes.username = updateFields.username;
	if (updateFields.uri !== undefined) changes.uris = updateFields.uri ? [updateFields.uri] : [];
	if (updateFields.description !== undefined) changes.description = updateFields.description;
	if (updateFields.password) changes.password = updateFields.password;

	return withSession(this, async (session) => {
		await session.updateResource(resourceId, changes);
		return viewOutput(await session.getResourceView(resourceId));
	});
}

/** Moves a password into a folder, or to the root when no folder is chosen. */
export async function resourceMove(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const folderId = this.getNodeParameter(Param.DESTINATION_FOLDER_ID, i, '') as string;
	return withSession(this, async (session) => {
		await session.moveResource(resourceId, folderId || null);
		return viewOutput(await session.getResourceView(resourceId));
	});
}

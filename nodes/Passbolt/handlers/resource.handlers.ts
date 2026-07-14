import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	passboltApiRequest,
	passboltApiRequestAllItems,
	getCredentialsAndPrivateKey,
	decryptSecretWithCtx,
	encryptSecretForSelfWithCtx,
	encryptSecretForUserWithCtx,
	getResourceTypeId,
} from '../GenericFunctions';
import type {
	PassboltContext,
	PassboltResource,
	PassboltSecretClear,
	PassboltUser,
} from '../types';
import {
	DELETE_SUCCESS,
	PASSBOLT_API,
	PASSBOLT_CONTAIN,
	ResourceTypeSlug,
	HttpMethod,
} from '../constants';
import { getId, Param } from './utils';
import type { ResourceView } from '../sdk';
import { withSession } from '../session';

/**
 * Creates a new Passbolt resource (password entry).
 *
 * Encodes the secret as `{ password, description }` JSON, self-encrypts it,
 * and POSTs to `/resources.json`. Requires the `password-and-description`
 * resource type to be available on the server.
 */
export async function resourceCreate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const ctx = await getCredentialsAndPrivateKey(this);

	const name = this.getNodeParameter(Param.NAME, i) as string;
	const password = this.getNodeParameter(Param.PASSWORD, i) as string;
	const additionalFields = this.getNodeParameter(Param.ADDITIONAL_FIELDS, i) as {
		description?: string;
		folder_parent_id?: string;
		uri?: string;
		username?: string;
	};

	const resourceTypeId = await getResourceTypeId.call(
		this,
		ResourceTypeSlug.PASSWORD_AND_DESCRIPTION,
		ctx,
	);

	const secretPayload = JSON.stringify({
		password,
		description: additionalFields.description ?? '',
	});

	const encryptedSecret = await encryptSecretForSelfWithCtx(secretPayload, ctx);

	const body: Record<string, unknown> = {
		name,
		resource_type_id: resourceTypeId,
		secrets: [{ data: encryptedSecret }],
	};
	if (additionalFields.uri) body.uri = additionalFields.uri;
	if (additionalFields.username) body.username = additionalFields.username;
	if (additionalFields.folder_parent_id) {
		body.folder_parent_id = additionalFields.folder_parent_id;
	}

	return passboltApiRequest.call(
		this,
		HttpMethod.POST,
		PASSBOLT_API.RESOURCES,
		body,
		undefined,
		ctx,
	);
}

/** Deletes a Passbolt resource by ID. */
export async function resourceDelete(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	await passboltApiRequest.call(this, HttpMethod.DELETE, PASSBOLT_API.RESOURCE(resourceId));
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

/**
 * Lists passwords with the SDK, their v5 metadata decrypted, and their secrets unless
 * Decrypt Secrets is off. The SDK searches the decrypted names; the other filters are
 * applied here, with the IDs of the favorite or owned resources when they are asked for.
 */
export async function resourceGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const decryptSecrets = this.getNodeParameter(Param.DECRYPT_SECRETS, i, true) as boolean;
	const filters = this.getNodeParameter(Param.FILTERS, i, {}) as ResourceFilters;

	const views = await withSession(this, async (session) => {
		let list = await session.listResourceViews(filters.search || undefined, decryptSecrets);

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
		return list;
	});

	const limited = returnAll ? views : views.slice(0, this.getNodeParameter(Param.LIMIT, i));
	return limited.map(viewOutput);
}

/** Reads a decrypted secret: JSON for `password-and-description`, a bare password otherwise. */
function parseSecret(decrypted: string): PassboltSecretClear {
	try {
		const parsed = JSON.parse(decrypted) as unknown;
		if (parsed && typeof parsed === 'object' && 'password' in parsed) {
			return parsed as PassboltSecretClear;
		}
	} catch {
		// Not JSON: a legacy `password-string` secret.
	}
	return { password: decrypted };
}

/** A resource view as n8n output: plain JSON. */
function viewOutput(view: ResourceView): JsonObject {
	return view as unknown as JsonObject;
}

/**
 * Encrypts a secret for every user who has access to the resource, directly or through a
 * group: Passbolt rejects a secret update that does not carry one entry per user.
 *
 * @throws `NodeOperationError` if one of these users has no GPG public key.
 */
async function encryptForUsersWithAccess(
	this: IExecuteFunctions,
	resourceId: string,
	plaintext: string,
	ctx: PassboltContext,
): Promise<Array<{ user_id: string; data: string }>> {
	const users = (await passboltApiRequestAllItems.call(
		this,
		HttpMethod.GET,
		PASSBOLT_API.USERS,
		undefined,
		{ 'filter[has-access]': resourceId, ...PASSBOLT_CONTAIN.gpgkey },
		ctx,
	)) as PassboltUser[];

	return Promise.all(
		users.map(async (user) => {
			if (user.id === ctx.userId) {
				return { user_id: user.id, data: await encryptSecretForSelfWithCtx(plaintext, ctx) };
			}
			if (!user.gpgkey?.armored_key) {
				throw new NodeOperationError(this.getNode(), `User ${user.id} has no GPG public key`);
			}
			return {
				user_id: user.id,
				data: await encryptSecretForUserWithCtx(plaintext, user.gpgkey.armored_key, ctx),
			};
		}),
	);
}

/**
 * Updates an existing Passbolt resource.
 *
 * When `password` or `description` is provided, decrypts the current secret to keep
 * the field that does not change, re-encrypts the secret for every user who has
 * access, and includes the secrets in the PUT body.
 */
export async function resourceUpdate(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const ctx = await getCredentialsAndPrivateKey(this);
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const updateFields = this.getNodeParameter(Param.UPDATE_FIELDS, i) as {
		name?: string;
		description?: string;
		password?: string;
		uri?: string;
		username?: string;
	};

	const body: Record<string, unknown> = {};
	if (updateFields.name) body.name = updateFields.name;
	if (updateFields.uri) body.uri = updateFields.uri;
	if (updateFields.username) body.username = updateFields.username;

	// The description of a `password-and-description` resource lives in its encrypted secret.
	if (updateFields.password || updateFields.description !== undefined) {
		const existing = (await passboltApiRequest.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCE(resourceId),
			undefined,
			PASSBOLT_CONTAIN.secret,
			ctx,
		)) as PassboltResource;
		const currentData = existing.secrets?.[0]?.data;
		if (!currentData) {
			throw new NodeOperationError(this.getNode(), 'Resource has no secret data', { itemIndex: i });
		}
		const current = parseSecret(await decryptSecretWithCtx(currentData, ctx));

		const secretPayload = JSON.stringify({
			password: updateFields.password || current.password,
			description: updateFields.description ?? current.description ?? '',
		});

		body.secrets = await encryptForUsersWithAccess.call(this, resourceId, secretPayload, ctx);
	}

	return passboltApiRequest.call(
		this,
		HttpMethod.PUT,
		PASSBOLT_API.RESOURCE(resourceId),
		body,
		undefined,
		ctx,
	);
}

/** Moves a resource into a folder, or to the root when no folder is chosen. */
export async function resourceMove(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const folderId = this.getNodeParameter(Param.DESTINATION_FOLDER_ID, i, '') as string;
	await passboltApiRequest.call(this, HttpMethod.PUT, PASSBOLT_API.MOVE_RESOURCE(resourceId), {
		folder_parent_id: folderId || null,
	});
	return passboltApiRequest.call(this, HttpMethod.GET, PASSBOLT_API.RESOURCE(resourceId));
}

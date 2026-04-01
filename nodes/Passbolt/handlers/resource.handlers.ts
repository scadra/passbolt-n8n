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
	PassboltSecret,
	PassboltSecretClear,
	PassboltUser,
} from '../types';
import {
	DELETE_SUCCESS,
	DECRYPTION_FAILED_SENTINEL,
	PASSBOLT_API,
	PASSBOLT_CONTAIN,
	ResourceTypeSlug,
	HttpMethod,
} from '../constants';
import { getId, Param } from './utils';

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
 * Fetches a single Passbolt resource by ID and decrypts its secret.
 *
 * Requests the resource with `contain[secret]=1`, then decrypts the first
 * secret entry and attaches it as `secret_clear`.
 */
export async function resourceGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const ctx = await getCredentialsAndPrivateKey(this);
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);

	const resource = (await passboltApiRequest.call(
		this,
		HttpMethod.GET,
		PASSBOLT_API.RESOURCE(resourceId),
		undefined,
		PASSBOLT_CONTAIN.secret,
		ctx,
	)) as PassboltResource;

	const { secrets, ...output } = resource;
	const firstSecret = secrets?.[0];
	if (firstSecret) {
		const decrypted = await decryptSecretWithCtx(firstSecret.data, ctx);
		try {
			output.secret_clear = JSON.parse(decrypted) as PassboltResource['secret_clear'];
		} catch {
			output.secret_clear = decrypted;
		}
	}

	// The armored secret is of no use in a workflow: only its decrypted form is returned.
	return output as JsonObject;
}

const SECRET_BATCH = 100;

/**
 * Fetches the user's secret of each resource. Passbolt leaves `secrets` empty on a
 * paginated index request (any `limit`), so secrets are read by ID, without `limit`,
 * in batches.
 */
async function fetchSecrets(
	this: IExecuteFunctions,
	resourceIds: string[],
	ctx: PassboltContext,
): Promise<Map<string, PassboltSecret>> {
	const secrets = new Map<string, PassboltSecret>();
	for (let start = 0; start < resourceIds.length; start += SECRET_BATCH) {
		const batch = (await passboltApiRequest.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCES,
			undefined,
			{
				'filter[has-id]': resourceIds.slice(start, start + SECRET_BATCH),
				...PASSBOLT_CONTAIN.secret,
			},
			ctx,
		)) as unknown as PassboltResource[];
		for (const resource of batch) {
			const secret = resource.secrets?.[0];
			if (secret) secrets.set(resource.id, secret);
		}
	}
	return secrets;
}

/**
 * Fetches all (or a capped number of) Passbolt resources with decrypted secrets.
 *
 * All secrets are decrypted in parallel via `Promise.all`. Each decryption
 * catches its own errors so that one undecryptable entry does not abort the
 * remaining results — those entries receive `secret_clear: DECRYPTION_FAILED_SENTINEL`.
 */
export async function resourceGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const ctx = await getCredentialsAndPrivateKey(this);
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const filters = this.getNodeParameter(Param.FILTERS, i) as Record<
		string,
		string | number | boolean
	>;
	const qs: Record<string, string | number | boolean> = Object.fromEntries(
		Object.entries(filters).filter(([, v]) => v !== '' && v !== false),
	);

	let resources: PassboltResource[];
	if (returnAll) {
		resources = (await passboltApiRequestAllItems.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCES,
			undefined,
			qs,
			ctx,
		)) as PassboltResource[];
	} else {
		const limit = this.getNodeParameter(Param.LIMIT, i);
		qs['limit'] = limit;
		const response = (await passboltApiRequest.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCES,
			undefined,
			qs,
			ctx,
		)) as PassboltResource | PassboltResource[];
		resources = (Array.isArray(response) ? response : [response]).slice(0, limit);
	}

	const secrets = await fetchSecrets.call(
		this,
		resources.map((r) => r.id),
		ctx,
	);
	await Promise.all(
		resources.map(async (resource) => {
			const secret = secrets.get(resource.id);
			if (!secret) return;

			try {
				const decrypted = await decryptSecretWithCtx(secret.data, ctx);
				try {
					resource.secret_clear = JSON.parse(decrypted) as PassboltResource['secret_clear'];
				} catch {
					resource.secret_clear = decrypted;
				}
			} catch {
				// One undecryptable secret must not abort the entire result set.
				resource.secret_clear = DECRYPTION_FAILED_SENTINEL;
			}
		}),
	);

	return resources as JsonObject[];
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

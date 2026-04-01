import type {
	IExecuteFunctions,
	ILoadOptionsFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import * as openpgp from 'openpgp';
import { v4 as uuidv4 } from 'uuid';

import type {
	PassboltApiCredentials,
	PassboltApiResponse,
	PassboltAuthChallenge,
	PassboltAuthChallengeResponse,
	PassboltContext,
	PassboltResourceType,
	PassboltTokenResponse,
} from './types';
import { CHALLENGE_VERSION, PASSBOLT_API } from './constants';

const CHALLENGE_EXPIRY_SECONDS = 600;

/** Query-string parameters; arrays are sent as `key[]=a&key[]=b`, as Passbolt expects. */
export type QueryString = Record<string, string | number | boolean | string[]>;

/** n8n contexts that can call Passbolt: node execution, and option/list search loading. */
export type PassboltFunctions = IExecuteFunctions | ILoadOptionsFunctions;

/** An n8n HTTP helper: `helpers.httpRequest`, or an adapter for contexts that lack it. */
export type HttpRequest = (options: IHttpRequestOptions) => Promise<unknown>;

/**
 * Strips trailing slashes from a server URL.
 * Centralises the normalisation that was previously inlined at every credential read site.
 */
export function normalizeServerUrl(url: string): string {
	return url.replace(/\/+$/, '');
}
const TOKEN_TTL_MS = 5 * 60 * 1000;
const TOKEN_REFRESH_BUFFER_MS = 30_000;
const PAGE_LIMIT = 100;

/**
 * Cached JWT token pair with metadata for TTL-based eviction.
 * @property accessToken - Short-lived Bearer token for API requests.
 * @property refreshToken - Long-lived token used to renew `accessToken`.
 * @property expiresAt - `Date.now()` timestamp after which both tokens are invalid.
 */
interface TokenCache {
	accessToken: string;
	refreshToken: string;
	expiresAt: number;
}

/**
 * In-process JWT cache keyed by `${serverUrl}::${userId}::${fingerprint}`.
 * Shared across all concurrent executions; evicted lazily on write and periodically.
 * The key fingerprint is part of the key: a credential must hold the user's private
 * key to reuse their tokens, a server URL and a user ID are not enough.
 */
const tokenCache = new Map<string, TokenCache>();

/**
 * Removes stale entries from {@link tokenCache}.
 * Called periodically so the map does not grow unboundedly in long-running processes.
 * @internal
 */
function evictExpiredTokens(): void {
	const cutoff = Date.now() - TOKEN_TTL_MS;
	for (const [key, entry] of tokenCache) {
		if (entry.expiresAt < cutoff) {
			tokenCache.delete(key);
		}
	}
}

// Evict stale entries every TOKEN_TTL_MS * 2 so the map cannot grow
// unboundedly in long-running n8n worker processes.
setInterval(evictExpiredTokens, TOKEN_TTL_MS * 2).unref();

/**
 * Parses and decrypts an ASCII-armored OpenPGP private key.
 *
 * Line endings are normalized before parsing to tolerate keys pasted with
 * literal `\n` strings or Windows-style CRLF line endings.
 *
 * @param armoredKey - PGP private key in ASCII-armored format.
 * @param passphrase - Passphrase protecting the key.
 * @returns The decrypted `PrivateKey` object ready for crypto operations.
 * @throws If the key armor is malformed or cannot be parsed.
 * @throws If the passphrase is incorrect.
 */
export async function getDecryptedPrivateKey(
	armoredKey: string,
	passphrase: string,
): Promise<openpgp.PrivateKey> {
	const normalized = armoredKey.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
	const privateKey = await openpgp.readPrivateKey({ armoredKey: normalized });
	return openpgp.decryptKey({ privateKey, passphrase });
}

/**
 * Fetches the Passbolt server's OpenPGP public key via `GET /auth/verify.json`.
 *
 * Routes through the given n8n HTTP helper so n8n proxy and SSL settings
 * (e.g. "Ignore SSL Issues") are respected.
 *
 * @param http - n8n HTTP helper.
 * @param serverUrl - Base URL of the Passbolt instance (no trailing slash).
 * @returns The server's parsed OpenPGP public key.
 * @throws If the HTTP request fails or the response body cannot be parsed.
 */
export async function getServerPublicKey(
	http: HttpRequest,
	serverUrl: string,
): Promise<openpgp.Key> {
	const opts: IHttpRequestOptions = {
		method: 'GET',
		url: `${serverUrl}${PASSBOLT_API.AUTH_VERIFY}`,
		headers: { 'Content-Type': 'application/json' },
	};
	const json = (await http(opts)) as PassboltApiResponse<{
		fingerprint: string;
		keydata: string;
	}>;
	return openpgp.readKey({ armoredKey: json.body.keydata });
}

/**
 * Encrypts a message for the Passbolt server, signed with the user's private key.
 *
 * @param plaintext - The message to encrypt.
 * @param serverPublicKey - Recipient public key (the server's key).
 * @param userPrivateKey - Signing key (the authenticated user's decrypted private key).
 * @returns ASCII-armored PGP message.
 * @throws If encryption or signing fails (e.g. incompatible key types).
 */
export async function encryptForServer(
	plaintext: string,
	serverPublicKey: openpgp.Key,
	userPrivateKey: openpgp.PrivateKey,
): Promise<string> {
	const message = await openpgp.createMessage({ text: plaintext });
	return openpgp.encrypt({
		message,
		encryptionKeys: serverPublicKey,
		signingKeys: userPrivateKey,
	}) as Promise<string>;
}

/**
 * Decrypts an ASCII-armored PGP message using the given private key.
 *
 * @param armoredMessage - The encrypted PGP message to decrypt.
 * @param privateKey - The decrypted private key to use for decryption.
 * @param verificationKey - Optional key used to verify the message signature.
 *        When provided, the decrypted result must carry a valid signature from
 *        this key; otherwise an error is thrown to prevent accepting unsigned
 *        or tampered messages.
 * @returns The decrypted plaintext string.
 * @throws If decryption fails (e.g. wrong key or corrupt message).
 * @throws If `verificationKey` is supplied and the message carries no valid signature.
 */
export async function decryptMessage(
	armoredMessage: string,
	privateKey: openpgp.PrivateKey,
	verificationKey?: openpgp.Key,
): Promise<string> {
	const message = await openpgp.readMessage({ armoredMessage });
	const decryptOptions: openpgp.DecryptOptions & { message: openpgp.Message<string> } = {
		message,
		decryptionKeys: privateKey,
	};
	if (verificationKey) {
		decryptOptions.verificationKeys = verificationKey;
	}

	const { data, signatures } = await openpgp.decrypt(decryptOptions);

	// openpgp v5 returns data as string | ReadableStream. Guard against the
	// streaming case — in practice Passbolt always produces buffered messages,
	// but being explicit avoids a silent runtime cast failure.
	if (typeof data !== 'string') {
		throw new Error('decryptMessage: unexpected streaming response from openpgp.decrypt');
	}

	// When a verification key was supplied, confirm that at least one valid
	// signature exists. This catches unsigned messages and signature mismatches.
	if (verificationKey) {
		if (!signatures || signatures.length === 0) {
			throw new Error(
				'decryptMessage: message carries no signatures but verification was requested',
			);
		}
		for (const sig of signatures) {
			await sig.verified;
		}
	}

	return data;
}

/**
 * Encrypts a message for a Passbolt user, signed with the caller's private key.
 *
 * @param plaintext - The message to encrypt.
 * @param recipientPublicKey - Public key of the intended recipient.
 * @param signingPrivateKey - Signing key (the authenticated user's decrypted private key).
 * @returns ASCII-armored PGP message.
 * @throws If encryption or signing fails (e.g. incompatible key types).
 */
export async function encryptForUser(
	plaintext: string,
	recipientPublicKey: openpgp.Key,
	signingPrivateKey: openpgp.PrivateKey,
): Promise<string> {
	const message = await openpgp.createMessage({ text: plaintext });
	return openpgp.encrypt({
		message,
		encryptionKeys: recipientPublicKey,
		signingKeys: signingPrivateKey,
	}) as Promise<string>;
}

/**
 * Performs a full GPG challenge-response authentication against the Passbolt server
 * and returns a fresh JWT token pair.
 *
 * Steps:
 * 1. Fetch the server's public key (via n8n HTTP helper).
 * 2. Build a JSON challenge containing a random `verify_token` and encrypt it for the server.
 * 3. POST the encrypted challenge to `/auth/jwt/login.json` (via n8n HTTP helper).
 * 4. Decrypt the server's response and verify the `verify_token` matches to prevent MITM.
 *
 * Throws plain `Error`s so it can run outside a node execution (credential test);
 * {@link getAccessToken} turns them into `NodeOperationError`s.
 *
 * @param http - n8n HTTP helper.
 * @param serverUrl - Base URL of the Passbolt instance (no trailing slash).
 * @param userId - UUID of the authenticating user.
 * @param privateKey - The user's decrypted OpenPGP private key.
 * @returns A fresh `TokenCache` entry containing access/refresh tokens and expiry.
 * @throws If the login HTTP request fails or the server's `verify_token` does not match.
 */
export async function authenticate(
	http: HttpRequest,
	serverUrl: string,
	userId: string,
	privateKey: openpgp.PrivateKey,
): Promise<TokenCache> {
	const serverPublicKey = await getServerPublicKey(http, serverUrl);

	const verifyToken = uuidv4();
	const challengePayload: PassboltAuthChallenge = {
		version: CHALLENGE_VERSION,
		domain: serverUrl,
		verify_token: verifyToken,
		verify_token_expiry: Math.floor(Date.now() / 1000) + CHALLENGE_EXPIRY_SECONDS,
	};
	const encryptedChallenge = await encryptForServer(
		JSON.stringify(challengePayload),
		serverPublicKey,
		privateKey,
	);

	let loginJson: PassboltApiResponse<{ challenge: string }>;
	try {
		const opts: IHttpRequestOptions = {
			method: 'POST',
			url: `${serverUrl}${PASSBOLT_API.AUTH_LOGIN}`,
			headers: { 'Content-Type': 'application/json' },
			body: { user_id: userId, challenge: encryptedChallenge },
		};
		loginJson = (await http(opts)) as PassboltApiResponse<{
			challenge: string;
		}>;
	} catch (error) {
		// Strip PGP-armored blocks from the error (may contain key material or token data)
		// and truncate to prevent leaking full server responses into logs.
		const rawError =
			passboltErrorDetails(error)?.message ?? String((error as Error).message ?? error);
		const sanitizedError = rawError
			.replace(/-----BEGIN PGP[^-]*-----[\s\S]*?-----END PGP[^-]*-----/g, '[PGP BLOCK REDACTED]')
			.slice(0, 200);
		throw new Error(`Passbolt auth failed: ${sanitizedError}`);
	}

	const decryptedResponse = await decryptMessage(loginJson.body.challenge, privateKey);
	let responseData: PassboltAuthChallengeResponse;
	try {
		responseData = JSON.parse(decryptedResponse) as PassboltAuthChallengeResponse;
	} catch {
		throw new Error('Server challenge response is not valid JSON after decryption');
	}

	if (responseData.verify_token !== verifyToken) {
		throw new Error('Server verify_token mismatch — possible MITM attack');
	}

	return {
		accessToken: responseData.access_token,
		refreshToken: responseData.refresh_token,
		expiresAt: Date.now() + TOKEN_TTL_MS,
	};
}

/**
 * Attempts to obtain a new access token using the stored refresh token.
 *
 * Returns `null` on any failure so the caller can fall through to full re-authentication
 * without surfacing transient network or parse errors.
 *
 * @param http - n8n HTTP helper.
 * @param serverUrl - Base URL of the Passbolt instance (no trailing slash).
 * @param userId - UUID of the authenticating user.
 * @param refreshToken - The current refresh token.
 * @returns A fresh `TokenCache` entry, or `null` if the refresh failed.
 */
async function refreshAccessToken(
	http: HttpRequest,
	serverUrl: string,
	userId: string,
	refreshToken: string,
): Promise<TokenCache | null> {
	try {
		// Passbolt reads the refresh token from the body (or the `refresh_token` cookie),
		// rotates it, and only returns the new one as a `refresh_token` cookie.
		const opts: IHttpRequestOptions = {
			method: 'POST',
			url: `${serverUrl}${PASSBOLT_API.AUTH_REFRESH}`,
			headers: { 'Content-Type': 'application/json' },
			body: { user_id: userId, refresh_token: refreshToken },
			returnFullResponse: true,
		};
		// httpRequest throws on non-2xx, which the outer catch converts to null.
		const response = (await http(opts)) as {
			body: PassboltApiResponse<PassboltTokenResponse>;
			headers: Record<string, string | string[] | undefined>;
		};
		return {
			accessToken: response.body.body.access_token,
			// Without the rotated token, the next renewal falls back to a full login.
			refreshToken: readCookie(response.headers['set-cookie'], 'refresh_token') ?? '',
			expiresAt: Date.now() + TOKEN_TTL_MS,
		};
	} catch {
		return null;
	}
}

/** Returns the value of cookie `name` from `Set-Cookie` header(s), if present. */
function readCookie(setCookie: string | string[] | undefined, name: string): string | undefined {
	const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
	for (const cookie of cookies) {
		const [pair] = cookie.split(';');
		const separator = pair?.indexOf('=') ?? -1;
		if (separator > 0 && pair?.slice(0, separator).trim() === name) {
			return pair.slice(separator + 1).trim();
		}
	}
	return undefined;
}

/**
 * Resolves a valid JWT access token using a 3-tier strategy:
 * 1. Return the cached token if it has not expired (minus a buffer).
 * 2. Attempt a silent refresh using the stored refresh token.
 * 3. Fall back to a full GPG challenge-response authentication.
 *
 * @param ef - n8n execution context threaded through to all HTTP helpers.
 * @param ctx - Resolved credentials; the private key is only used for a full login.
 * @returns A valid JWT access token string.
 */
async function getAccessToken(ef: PassboltFunctions, ctx: PassboltContext): Promise<string> {
	const { serverUrl, userId, privateKey } = ctx;
	const cacheKey = `${serverUrl}::${userId}::${privateKey.getFingerprint()}`;
	const cached = tokenCache.get(cacheKey);

	if (cached && cached.expiresAt > Date.now() + TOKEN_REFRESH_BUFFER_MS) {
		return cached.accessToken;
	}

	const http: HttpRequest = async (opts) =>
		ef.helpers.httpRequest({ ...opts, skipSslCertificateValidation: ctx.allowUnauthorizedCerts });
	if (cached?.refreshToken) {
		const refreshed = await refreshAccessToken(http, serverUrl, userId, cached.refreshToken);
		if (refreshed) {
			tokenCache.set(cacheKey, refreshed);
			return refreshed.accessToken;
		}
	}

	let tokens: TokenCache;
	try {
		tokens = await authenticate(http, serverUrl, userId, privateKey);
	} catch (error) {
		throw new NodeOperationError(ef.getNode(), error as Error);
	}
	tokenCache.set(cacheKey, tokens);
	return tokens.accessToken;
}

/**
 * Makes an authenticated HTTP request to the Passbolt API.
 *
 * Reads credentials from the n8n credential store, decrypts the private key,
 * and acquires a JWT access token (via cache, refresh, or full GPG auth).
 * All HTTP — including auth — goes through `this.helpers.httpRequest` so n8n
 * proxy and SSL settings are respected end-to-end.
 *
 * @this {IExecuteFunctions} n8n execution context used for credential access and HTTP.
 * @param method - HTTP method (GET, POST, PUT, DELETE, …).
 * @param endpoint - API path including leading slash (e.g. `/resources.json`).
 * @param body - Optional request body (omitted when empty).
 * @param qs - Optional query-string parameters.
 * @returns The `body` of the Passbolt response envelope.
 * @throws `NodeApiError` on any HTTP or network failure.
 */
export async function passboltApiRequest(
	this: PassboltFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: object,
	qs?: QueryString,
	ctx?: PassboltContext,
): Promise<JsonObject> {
	const context = ctx ?? (await getCredentialsAndPrivateKey(this));
	const accessToken = await getAccessToken(this, context);

	const opts: IHttpRequestOptions = {
		method,
		url: `${context.serverUrl}${endpoint}`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		qs: qs ?? {},
		arrayFormat: 'brackets',
		skipSslCertificateValidation: context.allowUnauthorizedCerts,
	};

	if (body && Object.keys(body).length > 0) {
		opts.body = body;
	}

	try {
		// Passbolt wraps every payload in `{ header, body }`; callers only need the body.
		const response = (await this.helpers.httpRequest(opts)) as PassboltApiResponse<JsonObject>;
		return response.body;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, passboltErrorDetails(error));
	}
}

/**
 * Reads Passbolt's error envelope (`header.message`, validation errors in `body`) from a
 * failed HTTP request, so n8n shows "Could not validate resource data." and which field
 * failed instead of a generic "Bad request".
 */
function passboltErrorDetails(
	error: unknown,
): { message: string; description?: string } | undefined {
	const response = (error as { response?: { data?: unknown; body?: unknown } }).response;
	const envelope = (response?.data ?? response?.body) as
		| { header?: { message?: unknown }; body?: unknown }
		| undefined;
	const message = envelope?.header?.message;
	if (typeof message !== 'string' || message === '') return undefined;
	const details = envelope?.body;
	return {
		message,
		description: details && typeof details === 'object' ? JSON.stringify(details) : undefined,
	};
}

/**
 * Fetches all pages of a paginated Passbolt API endpoint.
 *
 * Iterates using `page` + `limit=PAGE_LIMIT` query parameters until a page
 * returns fewer items than the limit, indicating the last page, or a page
 * returns only items already seen (the endpoint does not paginate).
 * Must be called with `.call(this, ...)` from an `IExecuteFunctions` context.
 *
 * @this {IExecuteFunctions} n8n execution context forwarded to `passboltApiRequest`.
 * @param method - HTTP method (typically GET).
 * @param endpoint - API path including leading slash.
 * @param body - Optional request body object.
 * @param qs - Optional base query-string parameters (`page` and `limit` are managed internally).
 * @returns Flat array of all items across all pages.
 * @throws `NodeApiError` on any HTTP or network failure.
 */
export async function passboltApiRequestAllItems(
	this: PassboltFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: object,
	qs?: QueryString,
	ctx?: PassboltContext,
): Promise<JsonObject[]> {
	const allQs = { ...qs };
	let page = 1;
	const limit = PAGE_LIMIT;
	const allItems: JsonObject[] = [];
	const seen = new Set<string>();

	let hasMore = true;
	while (hasMore) {
		allQs['page'] = page;
		allQs['limit'] = limit;
		const response = (await passboltApiRequest.call(this, method, endpoint, body, allQs, ctx)) as
			| JsonObject[]
			| JsonObject;

		const items = Array.isArray(response) ? response : [response];
		// Some endpoints (e.g. /groups.json) ignore `page` and return everything every time:
		// stop as soon as a page brings nothing new instead of looping forever.
		const fresh = items.filter((item) => !seen.has(String(item.id)));
		for (const item of fresh) seen.add(String(item.id));
		allItems.push(...fresh);

		if (items.length < limit || fresh.length === 0) {
			hasMore = false;
		} else {
			page++;
		}
	}

	return allItems;
}

/**
 * Decrypts a Passbolt secret using the credentials stored in n8n.
 *
 * Reads the private key and passphrase from the `passboltApi` credential.
 * Must be called with `.call(this, ...)` from an `IExecuteFunctions` context.
 *
 * @this {IExecuteFunctions} n8n execution context used for credential access.
 * @param encryptedData - ASCII-armored PGP message to decrypt.
 * @returns Decrypted plaintext (typically a JSON string for modern resource types).
 * @throws If the private key passphrase is wrong, the key is malformed, or decryption fails.
 */
export async function decryptSecret(
	this: IExecuteFunctions,
	encryptedData: string,
): Promise<string> {
	const credentials = await this.getCredentials<PassboltApiCredentials>('passboltApi');
	const privateKey = await getDecryptedPrivateKey(credentials.privateKey, credentials.passphrase);
	return decryptMessage(encryptedData, privateKey);
}

/**
 * Encrypts a secret for a specific Passbolt user.
 *
 * Reads the caller's private key from n8n credentials for signing, then
 * encrypts the message with the recipient's armored public key.
 * Must be called with `.call(this, ...)` from an `IExecuteFunctions` context.
 *
 * @this {IExecuteFunctions} n8n execution context used for credential access.
 * @param plaintext - The secret text to encrypt (typically a JSON string).
 * @param recipientArmoredPublicKey - ASCII-armored OpenPGP public key of the recipient.
 * @returns ASCII-armored PGP message encrypted for the recipient.
 * @throws If the private key passphrase is wrong, either key is malformed, or encryption fails.
 */
export async function encryptSecretForUser(
	this: IExecuteFunctions,
	plaintext: string,
	recipientArmoredPublicKey: string,
): Promise<string> {
	const credentials = await this.getCredentials<PassboltApiCredentials>('passboltApi');
	const privateKey = await getDecryptedPrivateKey(credentials.privateKey, credentials.passphrase);
	const recipientPublicKey = await openpgp.readKey({ armoredKey: recipientArmoredPublicKey });
	return encryptForUser(plaintext, recipientPublicKey, privateKey);
}

/**
 * Encrypts a secret for the authenticated user themselves.
 *
 * Derives the public key from the user's own private key so that the secret
 * can be stored and later decrypted by the same user.
 * Must be called with `.call(this, ...)` from an `IExecuteFunctions` context.
 *
 * @this {IExecuteFunctions} n8n execution context used for credential access.
 * @param plaintext - The secret text to encrypt (typically a JSON string).
 * @returns ASCII-armored PGP message encrypted for self.
 * @throws If the private key passphrase is wrong, the key is malformed, or encryption fails.
 */
export async function encryptSecretForSelf(
	this: IExecuteFunctions,
	plaintext: string,
): Promise<string> {
	const credentials = await this.getCredentials<PassboltApiCredentials>('passboltApi');
	const privateKey = await getDecryptedPrivateKey(credentials.privateKey, credentials.passphrase);
	const publicKey = privateKey.toPublic();
	return encryptForUser(plaintext, publicKey, privateKey);
}

/**
 * Contexts already resolved for an execution. n8n uses one context object per node
 * execution (or per list search), so the private key is decrypted once per run, not once per request, page
 * or item; the entry goes away with the execution.
 */
const executionContexts = new WeakMap<PassboltFunctions, Promise<PassboltContext>>();

/**
 * Reads the `passboltApi` credential, decrypts the private key, and returns a
 * `PassboltContext` that can be forwarded to subsequent API calls. Memoized per
 * execution (see {@link executionContexts}).
 *
 * @param ef - n8n execution context providing credential access.
 * @returns A fully resolved `PassboltContext`.
 */
export async function getCredentialsAndPrivateKey(ef: PassboltFunctions): Promise<PassboltContext> {
	let context = executionContexts.get(ef);
	if (!context) {
		context = resolveContext(ef);
		executionContexts.set(ef, context);
		// A failure (wrong passphrase) must not stick: the next item tries again.
		context.catch(() => executionContexts.delete(ef));
	}
	return context;
}

async function resolveContext(ef: PassboltFunctions): Promise<PassboltContext> {
	const credentials = await ef.getCredentials<PassboltApiCredentials>('passboltApi');
	const serverUrl = normalizeServerUrl(credentials.serverUrl);
	const privateKey = await getDecryptedPrivateKey(credentials.privateKey, credentials.passphrase);
	return {
		serverUrl,
		userId: credentials.userId,
		privateKey,
		allowUnauthorizedCerts: credentials.allowUnauthorizedCerts === true,
	};
}

/**
 * Decrypts a Passbolt secret using an already-resolved `PassboltContext`.
 *
 * @param encryptedData - ASCII-armored PGP message to decrypt.
 * @param ctx - Pre-resolved context containing the decrypted private key.
 * @returns Decrypted plaintext string.
 */
export async function decryptSecretWithCtx(
	encryptedData: string,
	ctx: PassboltContext,
): Promise<string> {
	return decryptMessage(encryptedData, ctx.privateKey);
}

/**
 * Encrypts a secret for the authenticated user using an already-resolved context.
 *
 * @param plaintext - The secret text to encrypt.
 * @param ctx - Pre-resolved context containing the decrypted private key.
 * @returns ASCII-armored PGP message encrypted for self.
 */
export async function encryptSecretForSelfWithCtx(
	plaintext: string,
	ctx: PassboltContext,
): Promise<string> {
	const publicKey = ctx.privateKey.toPublic();
	return encryptForUser(plaintext, publicKey, ctx.privateKey);
}

/**
 * Encrypts a secret for a specific user using an already-resolved context.
 *
 * @param plaintext - The secret text to encrypt.
 * @param recipientArmoredPublicKey - ASCII-armored OpenPGP public key of the recipient.
 * @param ctx - Pre-resolved context providing the signing private key.
 * @returns ASCII-armored PGP message encrypted for the recipient.
 */
export async function encryptSecretForUserWithCtx(
	plaintext: string,
	recipientArmoredPublicKey: string,
	ctx: PassboltContext,
): Promise<string> {
	const recipientPublicKey = await openpgp.readKey({ armoredKey: recipientArmoredPublicKey });
	return encryptForUser(plaintext, recipientPublicKey, ctx.privateKey);
}

/**
 * Resolves the UUID of a Passbolt resource type by its slug.
 *
 * Fetches all resource types from `/resource-types.json` and returns the `id`
 * of the entry whose `slug` matches the given value.
 * Must be called with `.call(this, ...)` from an `IExecuteFunctions` context.
 *
 * @this {IExecuteFunctions} n8n execution context forwarded to `passboltApiRequest`.
 * @param slug - Resource type slug (e.g. `'password-and-description'`).
 * @returns The UUID of the matching resource type.
 * @throws If no resource type with the given slug exists on the server.
 * @throws `NodeApiError` if the HTTP request to `/resource-types.json` fails.
 */
export async function getResourceTypeId(
	this: IExecuteFunctions,
	slug: string,
	ctx?: PassboltContext,
): Promise<string> {
	const types = (await passboltApiRequest.call(
		this,
		'GET',
		PASSBOLT_API.RESOURCE_TYPES,
		undefined,
		undefined,
		ctx,
	)) as unknown as PassboltResourceType[];

	const matched = types.find((t) => t.slug === slug);
	if (!matched) {
		throw new NodeOperationError(this.getNode(), `Resource type "${slug}" not found`);
	}
	return matched.id;
}

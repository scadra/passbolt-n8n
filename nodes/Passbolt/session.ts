import { createHash } from 'node:crypto';
import type { IExecuteFunctions, ILoadOptionsFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import type { LoginOptions } from './sdk';
import { PassboltSession } from './sdk';
import { totpCode } from './totp';
import type { PassboltApiCredentials } from './types';

/** n8n contexts that can open a Passbolt session. */
export type SessionFunctions = IExecuteFunctions | ILoadOptionsFunctions;

/** A session idle for longer than this is checked with the server before reuse. */
const IDLE_CHECK_MS = 4 * 60 * 1000;

interface CachedSession {
	session: Promise<PassboltSession>;
	lastUsed: number;
}

/**
 * Logged-in sessions, keyed by a hash of the server URL, the armored private key and the
 * passphrase: reusing a session takes the same secrets as opening it.
 */
const sessions = new Map<string, CachedSession>();

function cacheKey(credentials: PassboltApiCredentials): string {
	return createHash('sha256')
		.update(`${credentials.serverUrl}\0${credentials.privateKey}\0${credentials.passphrase}`)
		.digest('hex');
}

export function normalizeServerUrl(url: string): string {
	return url.trim().replace(/\/+$/, '');
}

/** Upper-case hexadecimal, without spaces: how fingerprints are compared. */
function normalizeFingerprint(fingerprint: string): string {
	return fingerprint.replace(/\s+/g, '').toUpperCase();
}

/**
 * Opens a session with the SDK: GPG login, then the server checks of the SDK. With a
 * pinned server key fingerprint, refuses a server whose key changed (another server, or
 * someone in between). With a TOTP secret, answers the MFA challenge.
 */
export async function login(credentials: PassboltApiCredentials): Promise<PassboltSession> {
	const serverUrl = normalizeServerUrl(credentials.serverUrl);
	// Keys pasted with literal `\n` or CRLF line endings still parse.
	const privateKey = credentials.privateKey.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
	const options: LoginOptions = {};

	if (credentials.serverKeyFingerprint?.trim()) {
		const serverKey = await PassboltSession.fetchServerKey(serverUrl);
		const expected = normalizeFingerprint(credentials.serverKeyFingerprint);
		if (normalizeFingerprint(serverKey.fingerprint) !== expected) {
			throw new Error(
				`The key of the server (${serverKey.fingerprint}) is not the pinned one (${expected})`,
			);
		}
		options.serverPublicKey = serverKey.armoredKey;
	}

	if (credentials.totpSecret?.trim()) {
		options.totpCode = totpCode(credentials.totpSecret);
	}

	return PassboltSession.login(serverUrl, privateKey, credentials.passphrase, options);
}

/** Forgets every cached session (tests). */
export function clearSessions(): void {
	sessions.clear();
}

async function getSession(
	ef: SessionFunctions,
	credentials: PassboltApiCredentials,
): Promise<{ key: string; session: PassboltSession }> {
	const key = cacheKey(credentials);
	const cached = sessions.get(key);
	if (cached) {
		const idle = Date.now() - cached.lastUsed;
		cached.lastUsed = Date.now();
		try {
			const session = await cached.session;
			if (idle < IDLE_CHECK_MS || (await session.checkAuth())) return { key, session };
		} catch {
			// The login failed or the check did: log in again below.
		}
		sessions.delete(key);
	}

	const session = login(credentials);
	sessions.set(key, { session, lastUsed: Date.now() });
	try {
		return { key, session: await session };
	} catch (error) {
		sessions.delete(key);
		throw new NodeOperationError(ef.getNode(), error as Error);
	}
}

/**
 * Runs `operation` with the logged-in session of the node's credential. When the server
 * has ended the session meanwhile, logs in again and runs it once more.
 */
export async function withSession<T>(
	this: SessionFunctions,
	operation: (session: PassboltSession) => Promise<T>,
): Promise<T> {
	const credentials = await this.getCredentials<PassboltApiCredentials>('passboltApi');
	const { key, session } = await getSession(this, credentials);
	try {
		return await operation(session);
	} catch (error) {
		if (!isAuthenticationError(error)) throw error;
		sessions.delete(key);
		const fresh = await getSession(this, credentials);
		return operation(fresh.session);
	}
}

function isAuthenticationError(error: unknown): boolean {
	const message = String((error as Error)?.message ?? error);
	// The SDK reports `API error (401): …` or `Session expired`.
	return /\(401\)|\b401\b|session expired|authentication is required/i.test(message);
}

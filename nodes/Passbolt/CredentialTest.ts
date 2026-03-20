import type {
	ICredentialTestFunctions,
	ICredentialsDecrypted,
	INodeCredentialTestResult,
} from 'n8n-workflow';

import type { HttpRequest } from './GenericFunctions';
import { authenticate, getDecryptedPrivateKey, normalizeServerUrl } from './GenericFunctions';
import type { PassboltApiCredentials } from './types';

/**
 * Tests a `passboltApi` credential with a full GPG login, so a wrong key, passphrase,
 * user ID or server URL is reported when the credential is saved, not at execution.
 */
export async function passboltApiTest(
	this: ICredentialTestFunctions,
	credential: ICredentialsDecrypted,
): Promise<INodeCredentialTestResult> {
	const credentials = credential.data as unknown as PassboltApiCredentials;

	let privateKey;
	try {
		privateKey = await getDecryptedPrivateKey(credentials.privateKey, credentials.passphrase);
	} catch (error) {
		return { status: 'Error', message: `Private key: ${(error as Error).message}` };
	}

	// Credential tests only get the legacy `request` helper.
	const http: HttpRequest = async (options) =>
		this.helpers.request({
			method: options.method ?? 'GET',
			uri: options.url,
			headers: options.headers,
			body: options.body,
			qs: options.qs,
			json: true,
			rejectUnauthorized: credentials.allowUnauthorizedCerts !== true,
		});

	try {
		await authenticate(
			http,
			normalizeServerUrl(credentials.serverUrl),
			credentials.userId,
			privateKey,
		);
	} catch (error) {
		return { status: 'Error', message: (error as Error).message };
	}
	return { status: 'OK', message: 'Logged in to Passbolt' };
}

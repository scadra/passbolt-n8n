import type {
	ICredentialTestFunctions,
	ICredentialsDecrypted,
	INodeCredentialTestResult,
} from 'n8n-workflow';

import { login } from './session';
import type { PassboltApiCredentials } from './types';

/**
 * Tests a `passboltApi` credential with a full login through the SDK, so a wrong URL,
 * key, passphrase, TOTP secret or pinned server key is reported when the credential is
 * saved, not at execution.
 */
export async function passboltApiTest(
	this: ICredentialTestFunctions,
	credential: ICredentialsDecrypted,
): Promise<INodeCredentialTestResult> {
	const credentials = credential.data as unknown as PassboltApiCredentials;
	try {
		const session = await login(credentials);
		try {
			if (credentials.userId && session.userId !== credentials.userId) {
				return {
					status: 'Error',
					message: `The private key is the one of user ${session.userId}, not ${credentials.userId}`,
				};
			}
			const me = await session.getMe();
			return { status: 'OK', message: `Logged in to Passbolt as ${me.username ?? me.id}` };
		} finally {
			await session.logout().catch(() => undefined);
			session.free();
		}
	} catch (error) {
		return { status: 'Error', message: (error as Error).message };
	}
}

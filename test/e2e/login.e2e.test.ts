import type { ICredentialTestFunctions, ICredentialsDecrypted } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { passboltApiTest } from '../../nodes/Passbolt/CredentialTest';
import { passboltApiRequest } from '../../nodes/Passbolt/GenericFunctions';
import { context, credentials, e2e, http } from './env';

describe.runIf(e2e)('login', () => {
	it('logs in and reads the profile', async () => {
		const me = await passboltApiRequest.call(context({}), 'GET', '/users/me.json');
		expect(me.id).toBe(e2e?.userId);
	});

	it('tests the credential', async () => {
		// n8n's legacy `request`: `json: true` sends and parses JSON.
		const testFunctions = {
			helpers: {
				request: async (options: {
					method: string;
					uri: string;
					headers?: object;
					body?: object;
					rejectUnauthorized?: boolean;
				}) =>
					http({
						method: options.method as 'GET',
						url: options.uri,
						headers: { ...options.headers, 'Content-Type': 'application/json' },
						body: options.body,
						skipSslCertificateValidation: options.rejectUnauthorized === false,
					}),
			},
		} as unknown as ICredentialTestFunctions;
		const credential = (data: object) => ({ data }) as unknown as ICredentialsDecrypted;

		await expect(passboltApiTest.call(testFunctions, credential(credentials()))).resolves.toEqual({
			status: 'OK',
			message: 'Logged in to Passbolt',
		});
		const wrong = await passboltApiTest.call(
			testFunctions,
			credential({ ...credentials(), passphrase: 'wrong' }),
		);
		expect(wrong.status).toBe('Error');
	});
});

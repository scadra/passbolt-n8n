import type { ICredentialTestFunctions, ICredentialsDecrypted } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { passboltApiTest } from '../../nodes/Passbolt/CredentialTest';
import { passboltApiRequest } from '../../nodes/Passbolt/GenericFunctions';
import { context, credentials, e2e } from './env';

describe.runIf(e2e)('login', () => {
	it('logs in and reads the profile', async () => {
		const me = await passboltApiRequest.call(context({}), 'GET', '/users/me.json');
		expect(me.id).toBe(e2e?.userId);
	});

	it('tests the credential', async () => {
		const credential = (data: object) => ({ data }) as unknown as ICredentialsDecrypted;
		const test = (data: object) =>
			passboltApiTest.call({} as ICredentialTestFunctions, credential(data));

		await expect(test(credentials())).resolves.toMatchObject({ status: 'OK' });
		expect((await test({ ...credentials(), passphrase: 'wrong' })).status).toBe('Error');
	});
});

import type { ICredentialTestFunctions, ICredentialsDecrypted } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { passboltApiTest } from '../nodes/Passbolt/CredentialTest';
import { FakePassbolt } from './fakePassbolt';

/** n8n hands credential tests the legacy `request` helper only. */
function testContext(passbolt: FakePassbolt): ICredentialTestFunctions {
	return {
		helpers: {
			request: async (options: { method: string; uri: string; body?: object }) =>
				passbolt.httpRequest({
					method: options.method as 'GET',
					url: options.uri,
					body: options.body,
				}),
		},
	} as unknown as ICredentialTestFunctions;
}

function credential(data: object): ICredentialsDecrypted {
	return { id: '1', name: 'Passbolt', type: 'passboltApi', data } as ICredentialsDecrypted;
}

describe('credential test', () => {
	it('logs in', async () => {
		const passbolt = await FakePassbolt.create();
		const result = await passboltApiTest.call(
			testContext(passbolt),
			credential(passbolt.credentials),
		);
		expect(result).toEqual({ status: 'OK', message: 'Logged in to Passbolt' });
		expect(passbolt.logins).toBe(1);
	});

	it('reports a wrong passphrase', async () => {
		const passbolt = await FakePassbolt.create();
		const result = await passboltApiTest.call(
			testContext(passbolt),
			credential({ ...passbolt.credentials, passphrase: 'wrong' }),
		);
		expect(result.status).toBe('Error');
		expect(result.message).toMatch(/^Private key: /);
	});

	it('reports an unknown user', async () => {
		const passbolt = await FakePassbolt.create();
		const result = await passboltApiTest.call(
			testContext(passbolt),
			credential({ ...passbolt.credentials, userId: 'someone-else' }),
		);
		expect(result).toMatchObject({
			status: 'Error',
			message: expect.stringContaining('The user does not exist'),
		});
	});
});

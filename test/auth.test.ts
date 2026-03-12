import { describe, expect, it } from 'vitest';
import * as openpgp from 'openpgp';

import { passboltApiRequest } from '../nodes/Passbolt/GenericFunctions';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';

describe('GPG login', () => {
	it('logs in, then sends the access token', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users/me.json', () => ({}));
		await passboltApiRequest.call(executeContext(passbolt, {}), 'GET', '/users/me.json');

		expect(passbolt.logins).toBe(1);
		expect(passbolt.paths()).toEqual([
			'/auth/verify.json',
			'/auth/jwt/login.json',
			'/users/me.json',
		]);
		expect(passbolt.calls[2]?.headers?.Authorization).toBe('Bearer access-1');
	});

	it('logs in once for several requests', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users/me.json', () => ({}));
		const context = executeContext(passbolt, {});
		await passboltApiRequest.call(context, 'GET', '/users/me.json');
		await passboltApiRequest.call(context, 'GET', '/users/me.json');

		expect(passbolt.logins).toBe(1);
	});

	it('refuses a server that does not return the verify token', async () => {
		const passbolt = await FakePassbolt.create();
		passbolt.httpRequest = wrongVerifyToken(passbolt);

		await expect(
			passboltApiRequest.call(executeContext(passbolt, {}), 'GET', '/users/me.json'),
		).rejects.toThrow('verify_token mismatch');
	});

	it('reports a wrong passphrase', async () => {
		const passbolt = await FakePassbolt.create();
		const context = executeContext(passbolt, {});
		context.getCredentials = async () => ({ ...passbolt.credentials, passphrase: 'wrong' });

		await expect(passboltApiRequest.call(context, 'GET', '/users/me.json')).rejects.toThrow();
		expect(passbolt.logins).toBe(0);
	});
});

/** A server that answers the login with someone else's verify token. */
function wrongVerifyToken(passbolt: FakePassbolt): FakePassbolt['httpRequest'] {
	const original = passbolt.httpRequest;
	return async (req) => {
		if (!req.url.endsWith('/auth/jwt/login.json')) return original(req);
		const response = JSON.stringify({
			verify_token: 'not-the-one-sent',
			access_token: 'a',
			refresh_token: 'r',
		});
		const challenge = await openpgp.encrypt({
			message: await openpgp.createMessage({ text: response }),
			encryptionKeys: await openpgp.readKey({ armoredKey: passbolt.user.armoredPublic }),
		});
		return { header: {}, body: { challenge } };
	};
}

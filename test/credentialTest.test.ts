import type { ICredentialTestFunctions, ICredentialsDecrypted } from 'n8n-workflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/sdk', () => ({ PassboltSession: { login: vi.fn() } }));

import { passboltApiTest } from '../nodes/Passbolt/CredentialTest';
import { PassboltSession } from '../nodes/Passbolt/sdk';

const login = vi.mocked(PassboltSession.login);
const session = {
	userId: 'ada-id',
	getMe: vi.fn(async () => ({ id: 'ada-id', username: 'ada@passbolt.test' })),
	logout: vi.fn(async () => undefined),
	free: vi.fn(),
};

function test(data: object) {
	return passboltApiTest.call(
		{} as ICredentialTestFunctions,
		{ data } as unknown as ICredentialsDecrypted,
	);
}

const credentials = { serverUrl: 'https://p.test', privateKey: 'K', passphrase: 'p' };

describe('credential test', () => {
	beforeEach(() => {
		login.mockReset().mockResolvedValue(session as unknown as PassboltSession);
		session.logout.mockClear();
		session.free.mockClear();
	});

	it('logs in, says as whom, and logs out', async () => {
		expect(await test(credentials)).toEqual({
			status: 'OK',
			message: 'Logged in to Passbolt as ada@passbolt.test',
		});
		expect(session.logout).toHaveBeenCalled();
		expect(session.free).toHaveBeenCalled();
	});

	it('reports a failed login', async () => {
		login.mockRejectedValue(new Error('Wrong passphrase'));
		expect(await test(credentials)).toEqual({ status: 'Error', message: 'Wrong passphrase' });
	});

	it('reports a key that is not the one of the user ID', async () => {
		const result = await test({ ...credentials, userId: 'betty-id' });
		expect(result).toMatchObject({ status: 'Error', message: expect.stringContaining('betty-id') });
	});
});

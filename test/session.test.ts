import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IExecuteFunctions } from 'n8n-workflow';

vi.mock('../nodes/Passbolt/sdk', () => ({
	PassboltSession: { login: vi.fn(), fetchServerKey: vi.fn() },
}));

import { PassboltSession } from '../nodes/Passbolt/sdk';
import { clearSessions, login as openSession, withSession } from '../nodes/Passbolt/session';

const login = vi.mocked(PassboltSession.login);
const fetchServerKey = vi.mocked(PassboltSession.fetchServerKey);

function fakeSession(name: string, authenticated = true) {
	return { name, checkAuth: vi.fn(async () => authenticated) } as unknown as PassboltSession;
}

function context(passphrase = 'pass'): IExecuteFunctions {
	return {
		getCredentials: async () => ({
			serverUrl: 'https://passbolt.test/',
			privateKey: 'KEY\\nLINE\r\n',
			passphrase,
		}),
		getNode: () => ({ name: 'Passbolt' }),
	} as unknown as IExecuteFunctions;
}

const nameOf = (session: PassboltSession) => (session as unknown as { name: string }).name;

describe('withSession', () => {
	beforeEach(() => {
		clearSessions();
		login.mockReset();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('logs in once per credential, with a clean URL and key', async () => {
		login.mockResolvedValue(fakeSession('s1'));
		await withSession.call(context(), async () => null);
		await withSession.call(context(), async () => null);

		expect(login).toHaveBeenCalledTimes(1);
		expect(login).toHaveBeenCalledWith('https://passbolt.test', 'KEY\nLINE', 'pass', {});
	});

	it('does not share a session with another passphrase', async () => {
		login.mockResolvedValueOnce(fakeSession('s1')).mockResolvedValueOnce(fakeSession('s2'));
		await withSession.call(context('pass'), async () => null);
		const other = await withSession.call(context('other'), async (s) => nameOf(s));

		expect(other).toBe('s2');
	});

	it('checks an idle session and logs in again when the server ended it', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		login
			.mockResolvedValueOnce(fakeSession('old', false))
			.mockResolvedValueOnce(fakeSession('new'));
		await withSession.call(context(), async () => null);
		vi.setSystemTime(Date.now() + 5 * 60 * 1000);

		expect(await withSession.call(context(), async (s) => nameOf(s))).toBe('new');
	});

	it('retries once on an authentication error', async () => {
		login.mockResolvedValueOnce(fakeSession('old')).mockResolvedValueOnce(fakeSession('new'));
		const operation = vi.fn(async (session: PassboltSession) => {
			if (nameOf(session) === 'old') throw new Error('API error (401): Authentication is required');
			return nameOf(session);
		});

		expect(await withSession.call(context(), operation)).toBe('new');
		expect(operation).toHaveBeenCalledTimes(2);
	});

	it('does not retry other errors, and forgets a failed login', async () => {
		login
			.mockRejectedValueOnce(new Error('wrong passphrase'))
			.mockResolvedValueOnce(fakeSession('s'));
		await expect(withSession.call(context(), async () => null)).rejects.toThrow('wrong passphrase');
		await expect(
			withSession.call(context(), async () => {
				throw new Error('API error (400): Could not validate');
			}),
		).rejects.toThrow('400');
		expect(login).toHaveBeenCalledTimes(2);
	});
});

describe('pinned server key', () => {
	const credentials = {
		serverUrl: 'https://passbolt.test',
		userId: '',
		privateKey: 'KEY',
		passphrase: 'pass',
		serverKeyFingerprint: '2fc8 9458 33c5 1946',
	};

	beforeEach(() => {
		login.mockReset().mockResolvedValue(fakeSession('s'));
		fetchServerKey.mockReset();
	});

	it('logs in with the server key when its fingerprint is the pinned one', async () => {
		fetchServerKey.mockResolvedValue({ fingerprint: '2FC8945833C51946', armoredKey: 'SERVER KEY' });
		await openSession(credentials);

		expect(login).toHaveBeenCalledWith('https://passbolt.test', 'KEY', 'pass', {
			serverPublicKey: 'SERVER KEY',
		});
	});

	it('answers the MFA challenge with the TOTP of the secret', async () => {
		await openSession({ ...credentials, serverKeyFingerprint: '', totpSecret: 'GEZDGNBVGY3TQOJQ' });
		expect(login.mock.calls[0]?.[3]).toEqual({ totpCode: expect.stringMatching(/^\d{6}$/) });
	});

	it('refuses a server whose key changed', async () => {
		fetchServerKey.mockResolvedValue({ fingerprint: 'AAAA', armoredKey: 'OTHER KEY' });
		await expect(openSession(credentials)).rejects.toThrow('is not the pinned one');
		expect(login).not.toHaveBeenCalled();
	});
});

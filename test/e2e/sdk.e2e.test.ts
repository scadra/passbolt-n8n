import { describe, expect, it } from 'vitest';

import { PassboltSession } from '../../nodes/Passbolt/sdk';
import { login } from '../../nodes/Passbolt/session';
import { credentials, e2e } from './env';

describe.runIf(e2e)('Passbolt SDK', () => {
	it('logs in with the pinned server key, as the user', async () => {
		const serverKey = await PassboltSession.fetchServerKey(e2e?.url as string);
		const session = await PassboltSession.login(
			e2e?.url as string,
			e2e?.privateKey as string,
			e2e?.passphrase as string,
			{ serverPublicKey: serverKey.armoredKey },
		);
		try {
			expect(session.userId).toBe(e2e?.userId);
			expect((await session.getMe()).id).toBe(e2e?.userId);
		} finally {
			await session.logout();
			session.free();
		}
	});

	it('checks the pinned server key fingerprint', async () => {
		const { fingerprint } = await PassboltSession.fetchServerKey(e2e?.url as string);
		const spaced = fingerprint.replace(/(.{4})/g, '$1 ').toLowerCase();
		const session = await login({ ...credentials(), serverKeyFingerprint: spaced });
		await session.logout();
		session.free();

		await expect(
			login({ ...credentials(), serverKeyFingerprint: 'AAAA'.repeat(10) }),
		).rejects.toThrow('is not the pinned one');
	});
});

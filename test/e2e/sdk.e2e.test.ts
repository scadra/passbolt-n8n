import { describe, expect, it } from 'vitest';

import { PassboltSession } from '../../nodes/Passbolt/sdk';
import { e2e } from './env';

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
});

import { describe, expect, it } from 'vitest';

import { getKeyFingerprint } from '../nodes/Passbolt/sdk';
import { generateKey } from './fakePassbolt';

describe('Passbolt SDK', () => {
	it('loads its WebAssembly in Node', async () => {
		const key = await generateKey('ada');
		expect(getKeyFingerprint(key.armoredPrivate)).toBe(
			key.privateKey.getFingerprint().toUpperCase(),
		);
	});
});

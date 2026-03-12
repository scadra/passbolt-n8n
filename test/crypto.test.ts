import { describe, expect, it } from 'vitest';
import * as openpgp from 'openpgp';

import {
	decryptMessage,
	encryptForUser,
	getDecryptedPrivateKey,
} from '../nodes/Passbolt/GenericFunctions';
import { generateKey, PASSPHRASE } from './fakePassbolt';

describe('getDecryptedPrivateKey', () => {
	it('decrypts an armored key', async () => {
		const key = await generateKey('ada');
		const privateKey = await getDecryptedPrivateKey(key.armoredPrivate, PASSPHRASE);
		expect(privateKey.isDecrypted()).toBe(true);
	});

	it('accepts a key pasted with literal \\n and CRLF', async () => {
		const key = await generateKey('ada');
		const escaped = key.armoredPrivate.replace(/\n/g, '\\n');
		const crlf = key.armoredPrivate.replace(/\n/g, '\r\n');
		await expect(getDecryptedPrivateKey(escaped, PASSPHRASE)).resolves.toBeDefined();
		await expect(getDecryptedPrivateKey(crlf, PASSPHRASE)).resolves.toBeDefined();
	});

	it('rejects a wrong passphrase', async () => {
		const key = await generateKey('ada');
		await expect(getDecryptedPrivateKey(key.armoredPrivate, 'wrong')).rejects.toThrow();
	});
});

describe('encryptForUser and decryptMessage', () => {
	it('round-trips a message', async () => {
		const ada = await generateKey('ada');
		const betty = await generateKey('betty');
		const encrypted = await encryptForUser(
			'{"password":"s3cret"}',
			await openpgp.readKey({ armoredKey: betty.armoredPublic }),
			ada.privateKey,
		);
		expect(await decryptMessage(encrypted, betty.privateKey)).toBe('{"password":"s3cret"}');
	});

	it('checks the signature when a verification key is given', async () => {
		const ada = await generateKey('ada');
		const betty = await generateKey('betty');
		const mallory = await generateKey('mallory');
		const encrypted = await encryptForUser(
			'hello',
			await openpgp.readKey({ armoredKey: betty.armoredPublic }),
			mallory.privateKey,
		);
		await expect(
			decryptMessage(encrypted, betty.privateKey, ada.privateKey.toPublic()),
		).rejects.toThrow();
	});
});

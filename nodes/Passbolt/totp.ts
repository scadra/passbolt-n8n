import { createHmac } from 'node:crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(secret: string): Buffer {
	const clean = secret.replace(/[\s=-]/g, '').toUpperCase();
	let bits = '';
	for (const char of clean) {
		const value = BASE32.indexOf(char);
		if (value < 0) throw new Error('The TOTP secret is not base32');
		bits += value.toString(2).padStart(5, '0');
	}
	const bytes = bits.match(/.{8}/g) ?? [];
	return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

/**
 * The TOTP code (RFC 6238: SHA-1, 6 digits, 30 seconds) of a base32 secret, as an
 * authenticator app shows it: what Passbolt asks for at login when MFA is on.
 */
export function totpCode(secret: string, now = Date.now()): string {
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
	const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
	const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
	const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
	return code.toString().padStart(6, '0');
}

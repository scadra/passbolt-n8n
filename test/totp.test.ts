import { describe, expect, it } from 'vitest';

import { totpCode } from '../nodes/Passbolt/totp';

// RFC 6238, appendix B: the SHA-1 secret "12345678901234567890", last 6 digits.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('totpCode', () => {
	it.each([
		[59, '287082'],
		[1111111109, '081804'],
		[1234567890, '005924'],
		[20000000000, '353130'],
	])('at %i s is %s', (seconds, code) => {
		expect(totpCode(SECRET, seconds * 1000)).toBe(code);
	});

	it('accepts spaces and lower case, refuses what is not base32', () => {
		expect(totpCode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq', 59_000)).toBe('287082');
		expect(() => totpCode('not base32!', 0)).toThrow('not base32');
	});
});

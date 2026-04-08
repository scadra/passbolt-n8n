import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['test/**/*.test.ts'],
		exclude: ['test/e2e/**'],
		// OpenPGP key generation and decryption are slow on CI runners.
		testTimeout: 20_000,
	},
});

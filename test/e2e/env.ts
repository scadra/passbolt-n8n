import { readFileSync } from 'node:fs';
import type { IExecuteFunctions } from 'n8n-workflow';
import { vi } from 'vitest';

import { Agent, setGlobalDispatcher } from 'undici';

import { httpRequest, lookupFor } from './http';

/**
 * End-to-end settings, from the environment (see `.env.e2e.example`). Without
 * PASSBOLT_E2E_URL the e2e suites are skipped.
 */
export const e2e = process.env.PASSBOLT_E2E_URL
	? {
			url: process.env.PASSBOLT_E2E_URL,
			userId: process.env.PASSBOLT_E2E_USER_ID ?? '',
			privateKey: readFileSync(process.env.PASSBOLT_E2E_PRIVATE_KEY_FILE ?? '', 'utf8'),
			passphrase: process.env.PASSBOLT_E2E_PASSPHRASE ?? '',
			resolve: process.env.PASSBOLT_E2E_RESOLVE,
			insecure: process.env.PASSBOLT_E2E_TLS_SKIP_VERIFY === 'true',
			/** A user and a group to share with; the user must not be in the group. */
			shareUserId: process.env.PASSBOLT_E2E_SHARE_USER_ID ?? '',
			shareGroupId: process.env.PASSBOLT_E2E_SHARE_GROUP_ID ?? '',
		}
	: undefined;

// The SDK uses the global `fetch`: route it like `http` (resolve, self-signed certificate).
if (e2e?.resolve || e2e?.insecure) {
	setGlobalDispatcher(
		new Agent({
			connect: { rejectUnauthorized: !e2e.insecure, lookup: lookupFor(e2e.resolve) as never },
		}),
	);
}

export const credentials = () => ({
	serverUrl: e2e?.url ?? '',
	userId: e2e?.userId ?? '',
	privateKey: e2e?.privateKey ?? '',
	passphrase: e2e?.passphrase ?? '',
	allowUnauthorizedCerts: e2e?.insecure ?? false,
});

export const http = httpRequest(e2e?.resolve);

/** A fresh execution context against the real server, like n8n builds for each run. */
export function context(params: Record<string, unknown> | Array<Record<string, unknown>>) {
	const items = Array.isArray(params) ? params : [params];
	return {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			const value = items[i]?.[name];
			// Resource locators: what `extractValue: true` returns.
			if (value && typeof value === 'object' && '__rl' in value) {
				return (value as unknown as { value: unknown }).value;
			}
			return value ?? fallback;
		},
		getCredentials: async () => credentials(),
		getNode: () => ({
			id: 'e2e',
			name: 'Passbolt',
			type: 'n8n-nodes-passbolt.passbolt',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		continueOnFail: () => false,
		helpers: { httpRequest: http },
		logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
	} as unknown as IExecuteFunctions;
}

/** A name no other run uses, so suites can run against a shared server. */
export const unique = (label: string) => `n8n e2e ${label} ${Date.now().toString(36)}`;

/** Runs the Passbolt node on one item per parameter object and returns the output JSON. */
export async function run(
	params: Record<string, unknown> | Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
	const { Passbolt } = await import('../../nodes/Passbolt/Passbolt.node');
	const [output] = await new Passbolt().execute.call(context(params));
	return (output ?? []).map((item) => item.json);
}

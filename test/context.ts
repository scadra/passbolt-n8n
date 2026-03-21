import type { IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { vi } from 'vitest';

import type { FakePassbolt } from './fakePassbolt';

type Params = Record<string, unknown>;

/**
 * Minimal n8n execution context backed by a {@link FakePassbolt}.
 * Pass one parameter object per input item; a single object is used for item 0.
 */
export function executeContext(
	passbolt: FakePassbolt,
	params: Params | Params[],
	options: { continueOnFail?: boolean } = {},
): IExecuteFunctions {
	const items = Array.isArray(params) ? params : [params];
	return {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			const value = items[i]?.[name];
			if (value === undefined && fallback === undefined) {
				throw new Error(`Missing parameter ${name} for item ${i}`);
			}
			// Resource locators: what `extractValue: true` returns.
			if (value && typeof value === 'object' && '__rl' in value) {
				return (value as unknown as { value: unknown }).value;
			}
			return value ?? fallback;
		},
		getCredentials: async () => passbolt.credentials,
		getNode: () => ({
			id: 'node',
			name: 'Passbolt',
			type: 'n8n-nodes-passbolt.passbolt',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		continueOnFail: () => options.continueOnFail ?? false,
		helpers: { httpRequest: async (req: IHttpRequestOptions) => passbolt.httpRequest(req) },
		logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
	} as unknown as IExecuteFunctions;
}

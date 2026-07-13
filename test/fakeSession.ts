import { vi } from 'vitest';
import type { IExecuteFunctions } from 'n8n-workflow';

import type { PassboltSession } from '../nodes/Passbolt/sdk';
import { withSession } from '../nodes/Passbolt/session';

/**
 * A `PassboltSession` whose methods are `vi.fn()`s, given to the handlers by the mocked
 * `withSession`. Test files mock the session module first:
 *
 * ```ts
 * vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));
 * ```
 */
export function fakeSession(userId = 'ada-id') {
	const session = {
		userId,
		getResourceView: vi.fn(),
		listResourceViews: vi.fn(),
		listResources: vi.fn(),
		getResource: vi.fn(),
		createResource: vi.fn(),
		updateResource: vi.fn(),
		deleteResource: vi.fn(),
		moveResource: vi.fn(),
		getResourcePermissions: vi.fn(),
		shareResource: vi.fn(),
		shareFolder: vi.fn(),
		getFolder: vi.fn(),
		getFolderPermissions: vi.fn(),
		listFolders: vi.fn(),
		createFolder: vi.fn(),
		renameFolder: vi.fn(),
		moveFolder: vi.fn(),
		deleteFolder: vi.fn(),
		getUser: vi.fn(),
		listUsers: vi.fn(),
		getGroup: vi.fn(),
		listGroups: vi.fn(),
	};
	vi.mocked(withSession).mockImplementation(function (this: unknown, operation) {
		return operation(session as unknown as PassboltSession);
	});
	return session;
}

type Params = Record<string, unknown>;

/** The n8n context the handlers read their parameters from; the session is mocked. */
export function paramsContext(params: Params | Params[]): IExecuteFunctions {
	const items = Array.isArray(params) ? params : [params];
	return {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			const value = items[i]?.[name];
			if (value && typeof value === 'object' && '__rl' in value) {
				return (value as unknown as { value: unknown }).value;
			}
			if (value === undefined && fallback === undefined) {
				throw new Error(`Missing parameter ${name} for item ${i}`);
			}
			return value ?? fallback;
		},
		getNode: () => ({ name: 'Passbolt', type: 'n8n-nodes-passbolt.passbolt', typeVersion: 1 }),
		continueOnFail: () => false,
		logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
	} as unknown as IExecuteFunctions;
}

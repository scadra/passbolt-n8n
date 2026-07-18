import type { ILoadOptionsFunctions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import {
	searchFolders,
	searchGroups,
	searchResources,
	searchUsers,
} from '../../nodes/Passbolt/methods/listSearch';
import { context, e2e, run } from './env';

const loadOptions = () => context({}) as unknown as ILoadOptionsFunctions;

describe.runIf(e2e)('users and groups', () => {
	it('gets and lists users', async () => {
		const [user] = await run({ resource: 'user', operation: 'get', userId: e2e?.shareUserId });
		expect(user?.id).toBe(e2e?.shareUserId);

		const users = await run({
			resource: 'user',
			operation: 'getAll',
			returnAll: false,
			limit: 5,
			filters: { 'filter[search]': user?.username },
		});
		expect(users.map((u) => u.id)).toEqual([e2e?.shareUserId]);
	});

	it('gets and lists groups', async () => {
		const [group] = await run({ resource: 'group', operation: 'get', groupId: e2e?.shareGroupId });
		expect(group?.id).toBe(e2e?.shareGroupId);

		const groups = await run({
			resource: 'group',
			operation: 'getAll',
			returnAll: true,
			filters: {},
		});
		expect(groups.map((g) => g.id)).toContain(e2e?.shareGroupId);

		const withMember = await run({
			resource: 'group',
			operation: 'getAll',
			returnAll: true,
			filters: { 'filter[has-users]': e2e?.userId },
		});
		expect(withMember.length).toBeGreaterThan(0);
		expect(withMember.length).toBeLessThan(groups.length);
	});
});

describe.runIf(e2e)('pickers', () => {
	it('searches users, groups, folders and passwords', async () => {
		const [user] = await run({ resource: 'user', operation: 'get', userId: e2e?.shareUserId });
		const users = await searchUsers.call(loadOptions(), user?.username as string);
		expect(users.results.map((r) => r.value)).toContain(e2e?.shareUserId);

		const [group] = await run({ resource: 'group', operation: 'get', groupId: e2e?.shareGroupId });
		const groups = await searchGroups.call(loadOptions(), group?.name as string);
		expect(groups.results.map((r) => r.value)).toContain(e2e?.shareGroupId);

		expect((await searchFolders.call(loadOptions())).results).toBeInstanceOf(Array);
		const passwords = await searchResources.call(loadOptions());
		expect(passwords.results.length).toBeGreaterThan(0);
	});
});

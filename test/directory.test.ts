import { describe, expect, it } from 'vitest';

import { groupGet, groupGetAll } from '../nodes/Passbolt/handlers/group.handlers';
import { userGet, userGetAll } from '../nodes/Passbolt/handlers/user.handlers';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';

describe('users', () => {
	it('gets a user', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users/u1.json', () => ({
			id: 'u1',
			username: 'betty@passbolt.test',
		}));
		const user = await userGet.call(executeContext(passbolt, { userId: 'u1' }), 0);
		expect(user.username).toBe('betty@passbolt.test');
	});

	it('lists users with filters', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users.json', () => [{ id: 'u1' }]);
		const context = executeContext(passbolt, {
			returnAll: false,
			limit: 50,
			filters: { 'filter[search]': 'betty', 'filter[is-admin]': '' },
		});
		expect(await userGetAll.call(context, 0)).toEqual([{ id: 'u1' }]);
		expect(passbolt.calls.at(-1)?.qs).toEqual({ 'filter[search]': 'betty', limit: 50 });
	});
});

describe('groups', () => {
	it('gets a group', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/groups/g1.json', () => ({
			id: 'g1',
			name: 'Ops',
		}));
		expect(await groupGet.call(executeContext(passbolt, { groupId: 'g1' }), 0)).toEqual({
			id: 'g1',
			name: 'Ops',
		});
	});

	it('lists groups with filters', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/groups.json', () => [{ id: 'g1' }]);
		const context = executeContext(passbolt, {
			returnAll: true,
			filters: { 'filter[has-users]': 'u1' },
		});
		expect(await groupGetAll.call(context, 0)).toEqual([{ id: 'g1' }]);
		expect(passbolt.calls.at(-1)?.qs).toMatchObject({ 'filter[has-users]': 'u1' });
	});
});

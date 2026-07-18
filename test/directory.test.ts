import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import { groupGet, groupGetAll } from '../nodes/Passbolt/handlers/group.handlers';
import { userGet, userGetAll } from '../nodes/Passbolt/handlers/user.handlers';
import { fakeSession, paramsContext } from './fakeSession';

const ids = (list: Array<{ id?: unknown }>) => list.map((item) => item.id);

describe('users', () => {
	it('gets a user', async () => {
		const session = fakeSession();
		session.getUser.mockResolvedValue({ id: 'u1', username: 'betty@passbolt.test' });
		expect(await userGet.call(paramsContext({ userId: 'u1' }), 0)).toMatchObject({ id: 'u1' });
	});

	it('lists users searched, in a group, admins only', async () => {
		const session = fakeSession();
		session.listUsers.mockResolvedValue([{ id: 'u1' }, { id: 'u2' }]);
		const context = paramsContext({
			returnAll: false,
			limit: 1,
			filters: { 'filter[search]': 'betty', 'filter[has-groups]': 'g1', 'filter[is-admin]': '1' },
		});

		expect(ids(await userGetAll.call(context, 0))).toEqual(['u1']);
		expect(session.listUsers).toHaveBeenCalledWith('betty', 'g1', true);
	});

	it('leaves the admins out', async () => {
		const session = fakeSession();
		session.listUsers.mockResolvedValue([
			{ id: 'u1', role: { name: 'admin' } },
			{ id: 'u2', role: { name: 'user' } },
		]);
		const context = paramsContext({ returnAll: true, filters: { 'filter[is-admin]': '0' } });

		expect(ids(await userGetAll.call(context, 0))).toEqual(['u2']);
		expect(session.listUsers).toHaveBeenCalledWith(null, null, null);
	});
});

describe('groups', () => {
	it('gets a group', async () => {
		const session = fakeSession();
		session.getGroup.mockResolvedValue({ id: 'g1', name: 'Ops' });
		expect(await groupGet.call(paramsContext({ groupId: 'g1' }), 0)).toEqual({
			id: 'g1',
			name: 'Ops',
		});
	});

	it('lists groups with a member, or a manager', async () => {
		const session = fakeSession();
		session.listGroups.mockResolvedValue([
			{ id: 'g1', groups_users: [{ user_id: 'u1', is_admin: true }] },
			{ id: 'g2', groups_users: [{ user_id: 'u1', is_admin: false }] },
			{ id: 'g3', groups_users: [] },
		]);
		const list = (filters: object) =>
			groupGetAll.call(paramsContext({ returnAll: true, filters }), 0);

		expect(ids(await list({}))).toEqual(['g1', 'g2', 'g3']);
		expect(ids(await list({ 'filter[has-users]': 'u1' }))).toEqual(['g1', 'g2']);
		expect(ids(await list({ 'filter[has-managers]': 'u1' }))).toEqual(['g1']);
	});
});

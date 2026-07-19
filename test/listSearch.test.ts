import { describe, expect, it, vi } from 'vitest';
import type { ILoadOptionsFunctions } from 'n8n-workflow';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	searchFolders,
	searchGroups,
	searchResources,
	searchUsers,
} from '../nodes/Passbolt/methods/listSearch';
import { getFolders, getFoldersAndRoot } from '../nodes/Passbolt/methods/loadOptions';
import { fakeSession } from './fakeSession';

const loadOptionsContext = () => ({}) as ILoadOptionsFunctions;

describe('searchFolders', () => {
	it('lists folders by name, searched by the server', async () => {
		const session = fakeSession();
		session.listFolders.mockResolvedValue([
			{ id: 'f2', name: 'Prod' },
			{ id: 'f1', name: 'Infra' },
		]);

		expect((await searchFolders.call(loadOptionsContext(), 'r')).results).toEqual([
			{ name: 'Infra', value: 'f1' },
			{ name: 'Prod', value: 'f2' },
		]);
		expect(session.listFolders).toHaveBeenCalledWith('r');
	});
});

describe('getFolders and getFoldersAndRoot', () => {
	it('offer every folder, and the root for a move', async () => {
		const session = fakeSession();
		session.listFolders.mockResolvedValue([{ id: 'f1', name: 'Infra' }]);

		expect(await getFolders.call(loadOptionsContext())).toEqual([{ name: 'Infra', value: 'f1' }]);
		expect(session.listFolders).toHaveBeenCalledWith(null);
		expect(await getFoldersAndRoot.call(loadOptionsContext())).toEqual([
			{ name: '(Root)', value: '' },
			{ name: 'Infra', value: 'f1' },
		]);
	});
});

describe('searchUsers', () => {
	it('shows the name and the email of active users', async () => {
		const session = fakeSession();
		session.listUsers.mockResolvedValue([
			{
				id: 'u2',
				username: 'betty@passbolt.test',
				profile: { first_name: 'Betty', last_name: 'Holberton' },
			},
			{
				id: 'u1',
				username: 'ada@passbolt.test',
				profile: { first_name: 'Ada', last_name: 'Lovelace' },
			},
			{ id: 'u3', username: 'gone@passbolt.test', active: false },
		]);

		expect((await searchUsers.call(loadOptionsContext(), 'passbolt')).results).toEqual([
			{ name: 'Ada Lovelace (ada@passbolt.test)', value: 'u1' },
			{ name: 'Betty Holberton (betty@passbolt.test)', value: 'u2' },
		]);
		expect(session.listUsers).toHaveBeenCalledWith('passbolt', null, null);
	});
});

describe('searchGroups', () => {
	it('filters the groups itself', async () => {
		const session = fakeSession();
		session.listGroups.mockResolvedValue([
			{ id: 'g1', name: 'Ops' },
			{ id: 'g2', name: 'Developers' },
			{ id: 'g3', name: 'DevOps' },
		]);

		expect((await searchGroups.call(loadOptionsContext(), 'ops')).results).toEqual([
			{ name: 'DevOps', value: 'g3' },
			{ name: 'Ops', value: 'g1' },
		]);
	});
});

describe('searchResources', () => {
	const views = Array.from({ length: 250 }, (_, n) => ({ id: `r${n}`, name: `Password ${n}` }));

	it('searches the decrypted names, 100 at a time', async () => {
		const session = fakeSession();
		session.listResourceViews.mockResolvedValue([...views, { id: 'x', name: '', error: 'bad' }]);
		const first = await searchResources.call(loadOptionsContext(), 'password');
		expect(first.results).toHaveLength(100);
		expect(first.paginationToken).toBe('100');

		const last = await searchResources.call(loadOptionsContext(), 'password', '200');
		expect(last.results).toHaveLength(50);
		expect(last.paginationToken).toBeUndefined();

		const broken = await searchResources.call(loadOptionsContext(), 'decrypted');
		expect(broken.results).toEqual([{ name: 'x (cannot be decrypted)', value: 'x' }]);
	});

	it('decrypts the list once a minute at most', async () => {
		const session = fakeSession();
		session.listResourceViews.mockResolvedValue(views);
		await searchResources.call(loadOptionsContext(), 'a');
		await searchResources.call(loadOptionsContext(), 'ab');

		expect(session.listResourceViews).toHaveBeenCalledTimes(1);
		expect(session.listResourceViews).toHaveBeenCalledWith(undefined, false);
	});
});

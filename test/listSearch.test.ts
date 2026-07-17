import type { ILoadOptionsFunctions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	searchFolders,
	searchGroups,
	searchResources,
	searchUsers,
} from '../nodes/Passbolt/methods/listSearch';
import { getFolders } from '../nodes/Passbolt/methods/loadOptions';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';
import { fakeSession } from './fakeSession';

/** List searches get the same credentials and HTTP helper as an execution. */
function loadOptionsContext(passbolt?: FakePassbolt): ILoadOptionsFunctions {
	return (passbolt ? executeContext(passbolt, {}) : {}) as unknown as ILoadOptionsFunctions;
}

describe('searchFolders', () => {
	it('lists folders by name, searched by the server', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', () => [
			{ id: 'f2', name: 'Prod' },
			{ id: 'f1', name: 'Infra' },
		]);
		const result = await searchFolders.call(loadOptionsContext(passbolt), 'r');

		expect(result.results).toEqual([
			{ name: 'Infra', value: 'f1' },
			{ name: 'Prod', value: 'f2' },
		]);
		expect(passbolt.calls.at(-1)?.qs).toMatchObject({ 'filter[search]': 'r' });
	});
});

describe('getFolders', () => {
	it('offers every folder', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', () => [
			{ id: 'f1', name: 'Infra' },
		]);
		expect(await getFolders.call(loadOptionsContext(passbolt))).toEqual([
			{ name: 'Infra', value: 'f1' },
		]);
		expect(passbolt.calls.at(-1)?.qs).not.toHaveProperty('filter[search]');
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

describe('searchUsers', () => {
	it('shows the name and the email of active users', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users.json', () => [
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
		const result = await searchUsers.call(loadOptionsContext(passbolt), 'passbolt');

		expect(result.results).toEqual([
			{ name: 'Ada Lovelace (ada@passbolt.test)', value: 'u1' },
			{ name: 'Betty Holberton (betty@passbolt.test)', value: 'u2' },
		]);
		expect(passbolt.calls.at(-1)?.qs).toMatchObject({ 'filter[search]': 'passbolt' });
	});
});

describe('searchGroups', () => {
	it('filters the groups itself', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/groups.json', () => [
			{ id: 'g1', name: 'Ops' },
			{ id: 'g2', name: 'Developers' },
			{ id: 'g3', name: 'DevOps' },
		]);
		const result = await searchGroups.call(loadOptionsContext(passbolt), 'ops');

		expect(result.results).toEqual([
			{ name: 'DevOps', value: 'g3' },
			{ name: 'Ops', value: 'g1' },
		]);
	});
});

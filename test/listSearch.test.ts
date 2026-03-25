import type { ILoadOptionsFunctions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import {
	searchFolders,
	searchGroups,
	searchResources,
	searchUsers,
} from '../nodes/Passbolt/methods/listSearch';
import { getFolders } from '../nodes/Passbolt/methods/loadOptions';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';

/** List searches get the same credentials and HTTP helper as an execution. */
function loadOptionsContext(passbolt: FakePassbolt): ILoadOptionsFunctions {
	return executeContext(passbolt, {}) as unknown as ILoadOptionsFunctions;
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
	const resources = Array.from({ length: 250 }, (_, n) => ({ id: `r${n}`, name: `Password ${n}` }));

	async function withResources() {
		return (await FakePassbolt.create()).on('GET', '/resources.json', (req) => {
			const { page, limit } = req.qs as { page: number; limit: number };
			return resources.slice((page - 1) * limit, page * limit);
		});
	}

	it('filters the names itself and returns the next page to read', async () => {
		const passbolt = await withResources();
		const first = await searchResources.call(loadOptionsContext(passbolt));
		expect(first.results).toHaveLength(100);
		expect(first.paginationToken).toBe('2');

		const last = await searchResources.call(loadOptionsContext(passbolt), undefined, '3');
		expect(last.results).toHaveLength(50);
		expect(last.paginationToken).toBeUndefined();
	});

	it('lists encrypted names by ID and stops after ten pages', async () => {
		const encrypted = Array.from({ length: 1500 }, (_, n) => ({ id: `id-${n}`, metadata: 'pgp' }));
		const passbolt = (await FakePassbolt.create()).on('GET', '/resources.json', (req) => {
			const { page, limit } = req.qs as { page: number; limit: number };
			return encrypted.slice((page - 1) * limit, page * limit);
		});
		const result = await searchResources.call(loadOptionsContext(passbolt), 'id-12');

		expect(result.results[0]).toEqual({ name: 'id-12 (encrypted name)', value: 'id-12' });
		expect(result.paginationToken).toBe('11');
		expect(passbolt.paths().filter((p) => p === '/resources.json')).toHaveLength(10);
	});

	it('reads further pages until enough names match', async () => {
		const passbolt = await withResources();
		const result = await searchResources.call(loadOptionsContext(passbolt), 'password 2');

		// "Password 2", "Password 20"-"29" and "Password 200"-"249" are spread over three pages.
		expect(result.results).toHaveLength(61);
		expect(result.paginationToken).toBeUndefined();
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

import type { ILoadOptionsFunctions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { searchFolders } from '../nodes/Passbolt/methods/listSearch';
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

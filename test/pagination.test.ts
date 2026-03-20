import { describe, expect, it, vi } from 'vitest';
import type { IHttpRequestOptions } from 'n8n-workflow';

import { passboltApiRequestAllItems } from '../nodes/Passbolt/GenericFunctions';
import { fetchList } from '../nodes/Passbolt/handlers/utils';
import { executeContext } from './context';
import { FakePassbolt } from './fakePassbolt';

const folders = Array.from({ length: 250 }, (_, n) => ({ id: `f${n}` }));

function paginated(req: IHttpRequestOptions) {
	const { page = 1, limit = folders.length } = req.qs as { page?: number; limit?: number };
	return folders.slice((page - 1) * limit, page * limit);
}

describe('passboltApiRequestAllItems', () => {
	it('reads every page', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', paginated);
		const all = await passboltApiRequestAllItems.call(
			executeContext(passbolt, {}),
			'GET',
			'/folders.json',
		);

		expect(all).toHaveLength(250);
		expect(passbolt.calls.filter((c) => c.url.endsWith('/folders.json'))).toHaveLength(3);
	});

	it('stops when the endpoint ignores the page', async () => {
		const groups = Array.from({ length: 102 }, (_, n) => ({ id: `g${n}` }));
		const passbolt = (await FakePassbolt.create()).on('GET', '/groups.json', () => groups);
		const all = await passboltApiRequestAllItems.call(
			executeContext(passbolt, {}),
			'GET',
			'/groups.json',
		);

		expect(all).toHaveLength(102);
	});

	it('reads the credential once for all the pages', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', paginated);
		const context = executeContext(passbolt, {});
		const getCredentials = vi.spyOn(context, 'getCredentials');
		await passboltApiRequestAllItems.call(context, 'GET', '/folders.json');

		expect(getCredentials).toHaveBeenCalledTimes(1);
	});

	it('keeps the filters on every page', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', paginated);
		await passboltApiRequestAllItems.call(
			executeContext(passbolt, {}),
			'GET',
			'/folders.json',
			undefined,
			{ 'filter[search]': 'ops' },
		);

		const pages = passbolt.calls.filter((c) => c.url.endsWith('/folders.json'));
		expect(pages.map((c) => c.qs?.['filter[search]'])).toEqual(['ops', 'ops', 'ops']);
	});
});

describe('fetchList', () => {
	it('stops at the limit', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', paginated);
		const context = executeContext(passbolt, { returnAll: false, limit: 5 });
		const list = await fetchList.call(context, 0, '/folders.json', {});

		expect(list).toHaveLength(5);
		expect(passbolt.calls.at(-1)?.qs).toEqual({ limit: 5 });
	});

	it('returns everything with Return All', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders.json', paginated);
		const context = executeContext(passbolt, { returnAll: true });
		expect(await fetchList.call(context, 0, '/folders.json', {})).toHaveLength(250);
	});
});

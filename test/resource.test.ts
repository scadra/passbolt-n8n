import { describe, expect, it, vi } from 'vitest';

vi.mock('../nodes/Passbolt/session', () => ({ withSession: vi.fn() }));

import {
	resourceCreate,
	resourceDelete,
	resourceGet,
	resourceGetAll,
	resourceMove,
	resourceUpdate,
} from '../nodes/Passbolt/handlers/resource.handlers';
import { fakeSession, paramsContext } from './fakeSession';

const R1 = '11111111-1111-4111-8111-111111111111';

describe('get a password', () => {
	it('outputs the resource view of the SDK, metadata and secret decrypted', async () => {
		const session = fakeSession();
		const view = { id: R1, name: 'GitHub', resource_type: 'v5-default', password: 'gh-pass' };
		session.getResourceView.mockResolvedValue(view);
		const resource = await resourceGet.call(paramsContext({ resourceId: R1 }), 0);

		expect(resource).toEqual(view);
		expect(session.getResourceView).toHaveBeenCalledWith(R1);
	});
});

describe('list passwords', () => {
	const views = [
		{ id: 'r1', name: 'GitHub', folder_parent_id: 'f1' },
		{ id: 'r2', name: 'GitLab', folder_parent_id: null },
		{ id: 'r3', name: 'AWS', folder_parent_id: 'f1' },
	];
	const ids = (list: Array<{ id?: unknown }>) => list.map((r) => r.id);

	function withViews() {
		const session = fakeSession();
		session.listResourceViews.mockResolvedValue(structuredClone(views));
		// listResources(search, favoritesOnly, ownedByMe)
		session.listResources.mockImplementation(async (_search, favorites, owned) =>
			favorites ? [{ id: 'r1' }] : owned ? [{ id: 'r1' }, { id: 'r2' }] : [],
		);
		return session;
	}

	it('searches the decrypted names, then decrypts the secrets of what it returns', async () => {
		const session = withViews();
		session.getResourceView.mockImplementation(async (id: string) => ({ id, password: 'p' }));
		const context = paramsContext({ returnAll: false, limit: 2, filters: { search: 'git' } });

		expect(await resourceGetAll.call(context, 0)).toEqual([
			{ id: 'r1', password: 'p' },
			{ id: 'r2', password: 'p' },
		]);
		expect(session.listResourceViews).toHaveBeenCalledWith('git', false);
		expect(session.getResourceView).toHaveBeenCalledTimes(2);
	});

	it('skips the secrets when asked, and stops at the limit', async () => {
		const session = withViews();
		const context = paramsContext({
			returnAll: false,
			limit: 2,
			decryptSecrets: false,
			filters: {},
		});

		expect(ids(await resourceGetAll.call(context, 0))).toEqual(['r1', 'r2']);
		expect(session.getResourceView).not.toHaveBeenCalled();
	});

	it.each([
		[{ 'filter[has-parent]': 'f1' }, ['r1', 'r3']],
		[{ 'filter[is-favorite]': '1' }, ['r1']],
		[{ 'filter[is-favorite]': '0' }, ['r2', 'r3']],
		[{ 'filter[is-owned-by-me]': true }, ['r1', 'r2']],
		[{ 'filter[is-shared-with-me]': true }, ['r3']],
		[{ 'filter[has-parent]': 'f1', 'filter[is-owned-by-me]': true }, ['r1']],
	])('filters %j', async (filters, expected) => {
		withViews();
		const context = paramsContext({ returnAll: true, decryptSecrets: false, filters });
		expect(ids(await resourceGetAll.call(context, 0))).toEqual(expected);
	});
});

describe('create a password', () => {
	it('creates it with the SDK and outputs its view', async () => {
		const session = fakeSession();
		session.createResource.mockResolvedValue({ id: 'new' });
		session.getResourceView.mockResolvedValue({ id: 'new', name: 'AWS', password: 'aws-pass' });
		const context = paramsContext({
			name: 'AWS',
			password: 'aws-pass',
			additionalFields: { description: 'root', uri: 'https://aws.example', username: 'ops' },
		});

		expect(await resourceCreate.call(context, 0)).toMatchObject({ id: 'new', name: 'AWS' });
		expect(session.createResource).toHaveBeenCalledWith({
			name: 'AWS',
			password: 'aws-pass',
			username: 'ops',
			uris: ['https://aws.example'],
			description: 'root',
			folder_parent_id: null,
		});
	});
});

describe('update a password', () => {
	it('sends only the fields given, and outputs the view', async () => {
		const session = fakeSession();
		session.getResourceView.mockResolvedValue({ id: R1, password: 'new-pass' });
		const context = paramsContext({
			resourceId: R1,
			updateFields: { password: 'new-pass', description: '', uri: 'https://x.test' },
		});

		expect(await resourceUpdate.call(context, 0)).toEqual({ id: R1, password: 'new-pass' });
		expect(session.updateResource).toHaveBeenCalledWith(R1, {
			password: 'new-pass',
			description: '',
			uris: ['https://x.test'],
		});
	});

	it('changes the name alone', async () => {
		const session = fakeSession();
		await resourceUpdate.call(paramsContext({ resourceId: R1, updateFields: { name: 'New' } }), 0);
		expect(session.updateResource).toHaveBeenCalledWith(R1, { name: 'New' });
	});
});

describe('move a password', () => {
	it('moves it into a folder, or to the root', async () => {
		const session = fakeSession();
		session.getResourceView.mockResolvedValue({ id: R1 });
		const move = (destinationFolderId: string) =>
			resourceMove.call(paramsContext({ resourceId: R1, destinationFolderId }), 0);

		expect(await move('f1')).toEqual({ id: R1 });
		expect(session.moveResource).toHaveBeenLastCalledWith(R1, 'f1');
		await move('');
		expect(session.moveResource).toHaveBeenLastCalledWith(R1, null);
	});
});

describe('delete a password', () => {
	it('deletes it', async () => {
		const session = fakeSession();
		expect(await resourceDelete.call(paramsContext({ resourceId: R1 }), 0)).toEqual({
			deleted: true,
		});
		expect(session.deleteResource).toHaveBeenCalledWith(R1);
	});
});

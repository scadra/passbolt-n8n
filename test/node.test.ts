import { describe, expect, it } from 'vitest';

import { Passbolt } from '../nodes/Passbolt/Passbolt.node';
import { executeContext } from './context';
import { encryptFor, FakePassbolt } from './fakePassbolt';

const node = new Passbolt();

async function withFolders(): Promise<FakePassbolt> {
	return (await FakePassbolt.create())
		.on('GET', '/folders/f1.json', () => ({ id: 'f1' }))
		.on('GET', '/folders/f2.json', () => ({ id: 'f2' }));
}

describe('Passbolt node', () => {
	it('runs the operation once per item and pairs the output', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, [
			{ resource: 'folder', operation: 'get', folderId: 'f1' },
			{ resource: 'folder', operation: 'get', folderId: 'f2' },
		]);
		const [output] = await node.execute.call(context);

		expect(output).toEqual([
			{ json: { id: 'f1' }, pairedItem: { item: 0 } },
			{ json: { id: 'f2' }, pairedItem: { item: 1 } },
		]);
	});

	it('returns one item per element of a list', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users.json', () => [
			{ id: 'u1' },
			{ id: 'u2' },
		]);
		const context = executeContext(passbolt, {
			resource: 'user',
			operation: 'getAll',
			returnAll: false,
			limit: 10,
			filters: {},
		});
		const [output] = await node.execute.call(context);
		expect(output?.map((o) => o.json.id)).toEqual(['u1', 'u2']);
	});

	it('fails on an unknown operation', async () => {
		const passbolt = await withFolders();
		const context = executeContext(passbolt, { resource: 'folder', operation: 'share' });
		await expect(node.execute.call(context)).rejects.toThrow('Unsupported operation: share');
	});

	it('keeps going with Continue On Fail', async () => {
		const passbolt = await withFolders();
		const context = executeContext(
			passbolt,
			[
				{ resource: 'folder', operation: 'get', folderId: 'missing' },
				{ resource: 'folder', operation: 'get', folderId: 'f2' },
			],
			{ continueOnFail: true },
		);
		const [output] = await node.execute.call(context);

		expect(output?.[0]?.json.error).toBeDefined();
		expect(output?.[1]).toEqual({ json: { id: 'f2' }, pairedItem: { item: 1 } });
	});

	it('decrypts a message with the utility', async () => {
		const passbolt = await FakePassbolt.create();
		const encrypted = async (text: string) => encryptFor(text, passbolt.user.armoredPublic);
		const context = executeContext(passbolt, [
			{ resource: 'utility', operation: 'decrypt', encryptedData: await encrypted('{"a":1}') },
			{ resource: 'utility', operation: 'decrypt', encryptedData: await encrypted('plain') },
		]);
		const [output] = await node.execute.call(context);

		expect(output?.map((o) => o.json)).toEqual([{ a: 1 }, { decryptedText: 'plain' }]);
	});
});

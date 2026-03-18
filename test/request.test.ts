import { describe, expect, it } from 'vitest';

import { getResourceTypeId, passboltApiRequest } from '../nodes/Passbolt/GenericFunctions';
import { executeContext } from './context';
import { FakePassbolt, HttpError } from './fakePassbolt';

describe('passboltApiRequest', () => {
	it('returns the body of the Passbolt envelope', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/folders/f1.json', () => ({
			id: 'f1',
			name: 'Ops',
		}));
		const folder = await passboltApiRequest.call(
			executeContext(passbolt, {}),
			'GET',
			'/folders/f1.json',
		);
		expect(folder).toEqual({ id: 'f1', name: 'Ops' });
	});

	it('sends the query string and the body', async () => {
		const passbolt = (await FakePassbolt.create()).on('POST', '/folders.json', (req) => req.body);
		const context = executeContext(passbolt, {});
		await passboltApiRequest.call(context, 'POST', '/folders.json', { name: 'Ops' }, { a: 1 });

		const call = passbolt.calls.at(-1);
		expect(call?.body).toEqual({ name: 'Ops' });
		expect(call?.qs).toEqual({ a: 1 });
	});

	it('skips TLS checks only when the credential asks for it', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/users/me.json', () => ({}));
		const strict = executeContext(passbolt, {});
		await passboltApiRequest.call(strict, 'GET', '/users/me.json');
		expect(passbolt.calls.every((c) => !c.skipSslCertificateValidation)).toBe(true);

		const insecure = await FakePassbolt.create();
		insecure.on('GET', '/users/me.json', () => ({}));
		const context = executeContext(insecure, {});
		context.getCredentials = (async () => ({
			...insecure.credentials,
			allowUnauthorizedCerts: true,
		})) as typeof context.getCredentials;
		await passboltApiRequest.call(context, 'GET', '/users/me.json');
		expect(insecure.calls.map((c) => c.skipSslCertificateValidation)).toEqual([true, true, true]);
	});

	it('shows the Passbolt error message and the fields that failed', async () => {
		const passbolt = (await FakePassbolt.create()).on('PUT', '/resources/r1.json', () => {
			throw new HttpError('400', 'Could not validate resource data.', {
				name: { _required: 'A name is required.' },
			});
		});
		const request = passboltApiRequest.call(
			executeContext(passbolt, {}),
			'PUT',
			'/resources/r1.json',
			{ name: '' },
		);
		await expect(request).rejects.toMatchObject({
			message: 'Could not validate resource data.',
			description: '{"name":{"_required":"A name is required."}}',
			httpCode: '400',
		});
	});

	it('wraps HTTP errors', async () => {
		const passbolt = await FakePassbolt.create();
		await expect(
			passboltApiRequest.call(executeContext(passbolt, {}), 'GET', '/nowhere.json'),
		).rejects.toMatchObject({ name: 'NodeApiError' });
	});
});

describe('getResourceTypeId', () => {
	it('finds a resource type by slug', async () => {
		const passbolt = (await FakePassbolt.create()).on('GET', '/resource-types.json', () => [
			{ id: 't1', slug: 'password-string' },
			{ id: 't2', slug: 'password-and-description' },
		]);
		const id = await getResourceTypeId.call(
			executeContext(passbolt, {}),
			'password-and-description',
		);
		expect(id).toBe('t2');
	});
});

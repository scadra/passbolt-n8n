import { afterAll, describe, expect, it } from 'vitest';

import { passboltApiRequest } from '../../nodes/Passbolt/GenericFunctions';
import { context, e2e, run, unique } from './env';

describe.runIf(e2e)('utility', () => {
	let resourceId = '';

	afterAll(async () => {
		if (resourceId) await run({ resource: 'resource', operation: 'delete', resourceId });
	});

	it('decrypts a secret read from the API', async () => {
		const [created] = await run({
			resource: 'resource',
			operation: 'create',
			name: unique('decrypt'),
			password: 'to-decrypt',
			additionalFields: {},
		});
		resourceId = created?.id as string;
		const secret = await passboltApiRequest.call(
			context({}),
			'GET',
			`/secrets/resource/${resourceId}.json`,
		);

		const [decrypted] = await run({
			resource: 'utility',
			operation: 'decrypt',
			encryptedData: secret.data,
		});
		// A v5 secret also names its type (`object_type`).
		expect(decrypted).toMatchObject({ password: 'to-decrypt' });
	});
});

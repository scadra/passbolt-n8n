import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import type { User } from '../sdk';
import { withSession } from '../session';
import { getId, Param } from './utils';

function userOutput(user: User): JsonObject {
	return user as unknown as JsonObject;
}

export async function userGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const userId = getId.call(this, Param.USER_ID, i);
	return withSession(this, async (session) => userOutput(await session.getUser(userId)));
}

/** Lists users, searched and filtered by group and admin role by the server. */
export async function userGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const filters = this.getNodeParameter(Param.FILTERS, i, {}) as {
		'filter[search]'?: string;
		'filter[has-groups]'?: string;
		'filter[is-admin]'?: '' | '1' | '0';
	};
	const limit = returnAll ? Infinity : this.getNodeParameter(Param.LIMIT, i);
	const admin = filters['filter[is-admin]'];

	let users = await withSession(this, async (session) =>
		session.listUsers(
			filters['filter[search]'] || null,
			filters['filter[has-groups]'] || null,
			admin === '1' ? true : null,
		),
	);
	if (admin === '0') users = users.filter((user) => user.role?.name !== 'admin');
	return users.slice(0, limit).map(userOutput);
}

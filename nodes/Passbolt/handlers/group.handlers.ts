import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import type { Group } from '../sdk';
import { withSession } from '../session';
import { getId, Param } from './utils';

function groupOutput(group: Group): JsonObject {
	return group as unknown as JsonObject;
}

export async function groupGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const groupId = getId.call(this, Param.GROUP_ID, i);
	return withSession(this, async (session) => groupOutput(await session.getGroup(groupId)));
}

/** Lists groups; the member and manager filters and the limit apply here. */
export async function groupGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const returnAll = this.getNodeParameter(Param.RETURN_ALL, i);
	const filters = this.getNodeParameter(Param.FILTERS, i, {}) as {
		'filter[has-users]'?: string;
		'filter[has-managers]'?: string;
	};
	const limit = returnAll ? Infinity : this.getNodeParameter(Param.LIMIT, i);
	const member = filters['filter[has-users]'];
	const manager = filters['filter[has-managers]'];

	let groups = await withSession(this, async (session) => session.listGroups());
	if (member) {
		groups = groups.filter((group) => group.groups_users.some((gu) => gu.user_id === member));
	}
	if (manager) {
		groups = groups.filter((group) =>
			group.groups_users.some((gu) => gu.user_id === manager && gu.is_admin),
		);
	}
	return groups.slice(0, limit).map(groupOutput);
}

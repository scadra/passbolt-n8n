import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import { passboltApiRequest } from '../GenericFunctions';
import { PASSBOLT_API, HttpMethod } from '../constants';
import { buildFiltersQs, fetchList, getId, Param } from './utils';

export async function userGet(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const userId = getId.call(this, Param.USER_ID, i);
	return passboltApiRequest.call(this, HttpMethod.GET, PASSBOLT_API.USER(userId));
}

export async function userGetAll(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const qs = buildFiltersQs.call(this, i);
	return fetchList.call(this, i, PASSBOLT_API.USERS, qs);
}

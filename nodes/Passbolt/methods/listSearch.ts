import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { passboltApiRequestAllItems } from '../GenericFunctions';
import { HttpMethod, PASSBOLT_API } from '../constants';

interface Named {
	id: string;
	name?: string | null;
}

function byName(a: { name: string }, b: { name: string }): number {
	return a.name.localeCompare(b.name);
}

/** Folders whose name contains the filter (searched by the server). */
export async function searchFolders(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const folders = (await passboltApiRequestAllItems.call(
		this,
		HttpMethod.GET,
		PASSBOLT_API.FOLDERS,
		undefined,
		filter ? { 'filter[search]': filter } : {},
	)) as unknown as Named[];
	return {
		results: folders.map((f) => ({ name: f.name ?? f.id, value: f.id })).sort(byName),
	};
}

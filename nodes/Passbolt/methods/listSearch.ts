import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { passboltApiRequest, passboltApiRequestAllItems } from '../GenericFunctions';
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

const RESOURCE_PAGE = 100;
const RESOURCE_RESULTS = 50;

/**
 * Passwords whose name contains the filter. Passbolt cannot search resources (names may be
 * encrypted metadata), so pages are read and filtered here until enough match; the
 * pagination token is the next page to read.
 */
export async function searchResources(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const needle = filter?.toLowerCase() ?? '';
	const results: Array<{ name: string; value: string }> = [];
	let page = Number(paginationToken ?? 1);
	let more = true;

	while (more && results.length < RESOURCE_RESULTS) {
		const resources = (await passboltApiRequest.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCES,
			undefined,
			{ page, limit: RESOURCE_PAGE },
		)) as unknown as Named[];
		for (const resource of resources) {
			const name = resource.name ?? resource.id;
			if (name.toLowerCase().includes(needle)) results.push({ name, value: resource.id });
		}
		more = resources.length === RESOURCE_PAGE;
		page++;
	}

	return { results, paginationToken: more ? String(page) : undefined };
}

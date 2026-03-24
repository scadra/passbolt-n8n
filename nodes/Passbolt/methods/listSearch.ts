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

interface User {
	id: string;
	username: string;
	active?: boolean;
	profile?: { first_name?: string; last_name?: string };
}

/** Active users whose name or email contains the filter (searched by the server). */
export async function searchUsers(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const users = (await passboltApiRequestAllItems.call(
		this,
		HttpMethod.GET,
		PASSBOLT_API.USERS,
		undefined,
		filter ? { 'filter[search]': filter } : {},
	)) as unknown as User[];
	return {
		results: users
			.filter((u) => u.active !== false)
			.map((u) => {
				const fullName = [u.profile?.first_name, u.profile?.last_name].filter(Boolean).join(' ');
				return { name: fullName ? `${fullName} (${u.username})` : u.username, value: u.id };
			})
			.sort(byName),
	};
}

/**
 * Groups whose name contains the filter. `/groups.json` has no search filter and no
 * pagination, so all groups are read once and filtered here.
 */
export async function searchGroups(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const groups = (await passboltApiRequest.call(
		this,
		HttpMethod.GET,
		PASSBOLT_API.GROUPS,
	)) as unknown as Named[];
	const needle = filter?.toLowerCase() ?? '';
	return {
		results: groups
			.map((g) => ({ name: g.name ?? g.id, value: g.id }))
			.filter((g) => g.name.toLowerCase().includes(needle))
			.sort(byName),
	};
}

const RESOURCE_PAGE = 100;
const RESOURCE_RESULTS = 50;
/** Pages read per call at most, so a search that matches nothing still answers quickly. */
const RESOURCE_PAGES_PER_CALL = 10;

/**
 * Passwords whose name or ID contains the filter. Passbolt cannot search resources (names
 * may be encrypted metadata), so pages are read and filtered here until enough match; the
 * pagination token is the next page to read. On Passbolt 5 the name of a resource is
 * encrypted in its metadata: it is listed by ID until the node can decrypt metadata.
 */
export async function searchResources(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const needle = filter?.toLowerCase() ?? '';
	const results: Array<{ name: string; value: string }> = [];
	let page = Number(paginationToken ?? 1);
	const lastPage = page + RESOURCE_PAGES_PER_CALL - 1;
	let more = true;

	while (more && results.length < RESOURCE_RESULTS && page <= lastPage) {
		const resources = (await passboltApiRequest.call(
			this,
			HttpMethod.GET,
			PASSBOLT_API.RESOURCES,
			undefined,
			{ page, limit: RESOURCE_PAGE },
		)) as unknown as Named[];
		for (const resource of resources) {
			const name = resource.name ?? `${resource.id} (encrypted name)`;
			if (`${name} ${resource.id}`.toLowerCase().includes(needle)) {
				results.push({ name, value: resource.id });
			}
		}
		more = resources.length === RESOURCE_PAGE;
		page++;
	}

	return { results, paginationToken: more ? String(page) : undefined };
}

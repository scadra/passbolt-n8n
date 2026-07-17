import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { passboltApiRequest, passboltApiRequestAllItems } from '../GenericFunctions';
import { HttpMethod, PASSBOLT_API } from '../constants';
import type { PassboltSession, ResourceView } from '../sdk';
import { withSession } from '../session';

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
/** How long the picker reuses the decrypted list: decrypting thousands of names takes seconds. */
const VIEWS_TTL_MS = 60_000;
const viewsCache = new WeakMap<PassboltSession, { at: number; views: Promise<ResourceView[]> }>();

function cachedViews(session: PassboltSession): Promise<ResourceView[]> {
	const cached = viewsCache.get(session);
	if (cached && Date.now() - cached.at < VIEWS_TTL_MS) return cached.views;
	const views = session.listResourceViews(undefined, false);
	viewsCache.set(session, { at: Date.now(), views });
	views.catch(() => viewsCache.delete(session));
	return views;
}

/**
 * Passwords whose decrypted name or ID contains the filter, sorted by name, 100 at a
 * time; the pagination token is the offset of the next ones.
 */
export async function searchResources(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const views = await withSession(this, cachedViews);
	const needle = filter?.toLowerCase() ?? '';
	const matches = views
		.map((view) => ({
			name: view.name || `${view.id} (${view.error ? 'cannot be decrypted' : 'no name'})`,
			value: view.id,
		}))
		.filter((item) => `${item.name} ${item.value}`.toLowerCase().includes(needle))
		.sort(byName);
	const start = Number(paginationToken ?? 0);
	const next = start + RESOURCE_PAGE;
	return {
		results: matches.slice(start, next),
		paginationToken: next < matches.length ? String(next) : undefined,
	};
}

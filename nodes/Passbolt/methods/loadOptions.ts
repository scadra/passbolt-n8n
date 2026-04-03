import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';

import { searchFolders, searchGroups, searchUsers } from './listSearch';

/** Every folder the user can see, for the parent-folder dropdowns inside collections. */
export async function getFolders(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const { results } = await searchFolders.call(this);
	return results.map(({ name, value }) => ({ name, value }));
}

/** The root of the user's workspace, then every folder: destinations of a move. */
export async function getFoldersAndRoot(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return [{ name: '(Root)', value: '' }, ...(await getFolders.call(this))];
}

/** Every group, for the group filters. */
export async function getGroups(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const { results } = await searchGroups.call(this);
	return results.map(({ name, value }) => ({ name, value }));
}

/** Every active user, for the user filters. */
export async function getUsers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const { results } = await searchUsers.call(this);
	return results.map(({ name, value }) => ({ name, value }));
}

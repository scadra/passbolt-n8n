import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';

import { searchFolders } from './listSearch';

/** Every folder the user can see, for the parent-folder dropdowns inside collections. */
export async function getFolders(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const { results } = await searchFolders.call(this);
	return results.map(({ name, value }) => ({ name, value }));
}

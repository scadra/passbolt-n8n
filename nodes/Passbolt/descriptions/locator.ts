import type { INodeProperties } from 'n8n-workflow';

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

/**
 * A resource locator to pick a Passbolt entity from a searchable list, by a link copied
 * from the Passbolt web app (`/app/<urlPath>/view/<id>`) or by its ID.
 * The handlers read it with `getId`, which returns the plain UUID.
 */
export function locator(options: {
	displayName: string;
	name: string;
	searchListMethod: string;
	urlPath: 'passwords' | 'folders' | 'users' | 'groups';
	description: string;
	displayOptions: INodeProperties['displayOptions'];
}): INodeProperties {
	return {
		displayName: options.displayName,
		name: options.name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: options.description,
		displayOptions: options.displayOptions,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: options.searchListMethod, searchable: true },
			},
			{
				displayName: 'By URL',
				name: 'url',
				type: 'string',
				placeholder: `https://passbolt.example.com/app/${options.urlPath}/view/xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`,
				validation: [
					{
						type: 'regex',
						properties: {
							regex: `.*/app/${options.urlPath}/view/${UUID}.*`,
							errorMessage: `Not a link to Passbolt ${options.urlPath}`,
						},
					},
				],
				extractValue: { type: 'regex', regex: `/app/${options.urlPath}/view/(${UUID})` },
			},
			{
				displayName: 'ID',
				name: 'id',
				type: 'string',
				placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
				validation: [
					{ type: 'regex', properties: { regex: `^${UUID}$`, errorMessage: 'Not a valid UUID' } },
				],
			},
		],
	};
}

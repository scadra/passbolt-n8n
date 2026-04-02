import type { INodeProperties } from 'n8n-workflow';

import { locator } from './locator';

export const folderOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['folder'],
			},
		},
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a new folder.',
				action: 'Create a folder',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a folder.',
				action: 'Delete a folder',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a folder.',
				action: 'Get a folder',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many folders.',
				action: 'Get many folders',
			},
			{
				name: 'Move',
				value: 'move',
				description: 'Move a folder into another folder or to the root.',
				action: 'Move a folder',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a folder.',
				action: 'Update a folder',
			},
		],
		default: 'getAll',
	},
];

export const folderFields: INodeProperties[] = [
	/* -------------------------------------------------------------------------- */
	/*                                 folder:move                                */
	/* -------------------------------------------------------------------------- */
	locator({
		displayName: 'Folder',
		name: 'folderId',
		searchListMethod: 'searchFolders',
		urlPath: 'folders',
		description: 'The folder to move',
		displayOptions: { show: { resource: ['folder'], operation: ['move'] } },
	}),
	{
		displayName: 'Destination Folder Name or ID',
		name: 'destinationFolderId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getFoldersAndRoot' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['folder'], operation: ['move'] } },
	},
	// ----------------------------------
	//         folder: create
	// ----------------------------------
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		description: 'Name of the folder.',
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['create'],
			},
		},
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['create'],
			},
		},
		options: [
			{
				displayName: 'Parent Folder Name or ID',
				name: 'folder_parent_id',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFolders' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
	},

	// ----------------------------------
	//         folder: delete
	// ----------------------------------
	locator({
		displayName: 'Folder',
		name: 'folderId',
		searchListMethod: 'searchFolders',
		urlPath: 'folders',
		description: 'The folder to delete',
		displayOptions: { show: { resource: ['folder'], operation: ['delete'] } },
	}),

	// ----------------------------------
	//         folder: get
	// ----------------------------------
	locator({
		displayName: 'Folder',
		name: 'folderId',
		searchListMethod: 'searchFolders',
		urlPath: 'folders',
		description: 'The folder to retrieve',
		displayOptions: { show: { resource: ['folder'], operation: ['get'] } },
	}),

	// ----------------------------------
	//         folder: getAll
	// ----------------------------------
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		noDataExpression: true,
		default: false,
		description: 'Whether to return all results or only up to a given limit.',
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['getAll'],
			},
		},
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 50,
		description: 'Max number of results to return.',
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['getAll'],
			},
		},
		options: [
			{
				displayName: 'Search',
				name: 'filter[search]',
				type: 'string',
				default: '',
				description: 'Filter folders by name (partial match).',
			},
			{
				displayName: 'Parent Folder Name or ID',
				name: 'filter[has-parent]',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFolders' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Name Contains',
				name: 'filter[search]',
				type: 'string',
				default: '',
				description: 'Return only folders whose name contains this text',
			},
		],
	},

	// ----------------------------------
	//         folder: update
	// ----------------------------------
	locator({
		displayName: 'Folder',
		name: 'folderId',
		searchListMethod: 'searchFolders',
		urlPath: 'folders',
		description: 'The folder to update',
		displayOptions: { show: { resource: ['folder'], operation: ['update'] } },
	}),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['folder'],
				operation: ['update'],
			},
		},
		options: [
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'New name for the folder.',
			},
			{
				displayName: 'Parent Folder Name or ID',
				name: 'folder_parent_id',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFolders' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
	},
];

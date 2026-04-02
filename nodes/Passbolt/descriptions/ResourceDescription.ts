import type { INodeProperties } from 'n8n-workflow';

import { locator } from './locator';

export const resourceOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['resource'],
			},
		},
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a new resource (password).',
				action: 'Create a resource',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a resource.',
				action: 'Delete a resource',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a resource.',
				action: 'Get a resource',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many resources.',
				action: 'Get many resources',
			},
			{
				name: 'Move',
				value: 'move',
				description: 'Move a resource to another folder.',
				action: 'Move a resource',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a resource.',
				action: 'Update a resource',
			},
		],
		default: 'getAll',
	},
];

export const resourceFields: INodeProperties[] = [
	/* -------------------------------------------------------------------------- */
	/*                                resource:move                               */
	/* -------------------------------------------------------------------------- */
	locator({
		displayName: 'Password',
		name: 'resourceId',
		searchListMethod: 'searchResources',
		urlPath: 'passwords',
		description: 'The password to move',
		displayOptions: { show: { resource: ['resource'], operation: ['move'] } },
	}),
	{
		displayName: 'Destination Folder Name or ID',
		name: 'destinationFolderId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getFoldersAndRoot' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		displayOptions: { show: { resource: ['resource'], operation: ['move'] } },
	},
	// ----------------------------------
	//         resource: create
	// ----------------------------------
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		description: 'Name of the resource.',
		displayOptions: {
			show: {
				resource: ['resource'],
				operation: ['create'],
			},
		},
	},
	{
		displayName: 'Password',
		name: 'password',
		type: 'string',
		typeOptions: { password: true },
		required: true,
		default: '',
		description: 'Password or secret value.',
		displayOptions: {
			show: {
				resource: ['resource'],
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
				resource: ['resource'],
				operation: ['create'],
			},
		},
		options: [
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				default: '',
				description: 'A description or note for the resource.',
			},
			{
				displayName: 'Folder Name or ID',
				name: 'folder_parent_id',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFolders' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'URI',
				name: 'uri',
				type: 'string',
				default: '',
				description: 'URI or URL associated with the resource.',
			},
			{
				displayName: 'Username',
				name: 'username',
				type: 'string',
				default: '',
				description: 'Username associated with the resource.',
			},
		],
	},

	// ----------------------------------
	//         resource: delete
	// ----------------------------------
	locator({
		displayName: 'Password',
		name: 'resourceId',
		searchListMethod: 'searchResources',
		urlPath: 'passwords',
		description: 'The password to delete',
		displayOptions: { show: { resource: ['resource'], operation: ['delete'] } },
	}),

	// ----------------------------------
	//         resource: get
	// ----------------------------------
	locator({
		displayName: 'Password',
		name: 'resourceId',
		searchListMethod: 'searchResources',
		urlPath: 'passwords',
		description: 'The password to retrieve',
		displayOptions: { show: { resource: ['resource'], operation: ['get'] } },
	}),

	// ----------------------------------
	//         resource: getAll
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
				resource: ['resource'],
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
				resource: ['resource'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},
	{
		displayName: 'Decrypt Secrets',
		name: 'decryptSecrets',
		type: 'boolean',
		default: true,
		description:
			'Whether to fetch and decrypt the secret of each password. Turn off to list them faster.',
		displayOptions: { show: { resource: ['resource'], operation: ['getAll'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: {
			show: {
				resource: ['resource'],
				operation: ['getAll'],
			},
		},
		options: [
			{
				displayName: 'Folder Name or ID',
				name: 'filter[has-parent]',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getFolders' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				hint: 'Subfolders are not included.',
			},
			{
				displayName: 'Favorite Only',
				name: 'filter[is-favorite]',
				type: 'options',
				noDataExpression: true,
				default: '',
				description: 'Return only favorited, only non-favorited, or all resources.',
				options: [
					{ name: 'Any', value: '' },
					{ name: 'Yes', value: '1' },
					{ name: 'No', value: '0' },
				],
			},
			{
				displayName: 'Owned by Me',
				name: 'filter[is-owned-by-me]',
				type: 'boolean',
				default: false,
				description: 'Whether to return only the passwords you own',
			},
			{
				displayName: 'Shared with Group Name or ID',
				name: 'filter[is-shared-with-group]',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getGroups' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Shared with Me',
				name: 'filter[is-shared-with-me]',
				type: 'boolean',
				default: false,
				description: 'Whether to return only the passwords others shared with you',
			},
		],
	},

	// ----------------------------------
	//         resource: update
	// ----------------------------------
	locator({
		displayName: 'Password',
		name: 'resourceId',
		searchListMethod: 'searchResources',
		urlPath: 'passwords',
		description: 'The password to update',
		displayOptions: { show: { resource: ['resource'], operation: ['update'] } },
	}),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['resource'],
				operation: ['update'],
			},
		},
		options: [
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				default: '',
				description: 'New description for the resource.',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'New name for the resource.',
			},
			{
				displayName: 'Password',
				name: 'password',
				type: 'string',
				typeOptions: { password: true },
				default: '',
				description: 'New password or secret value.',
			},
			{
				displayName: 'URI',
				name: 'uri',
				type: 'string',
				default: '',
				description: 'New URI or URL.',
			},
			{
				displayName: 'Username',
				name: 'username',
				type: 'string',
				default: '',
				description: 'New username.',
			},
		],
	},
];

import type { INodeProperties } from 'n8n-workflow';

import { locator } from './locator';

import { PermissionType } from '../constants';

export const shareOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['share'],
			},
		},
		options: [
			{
				name: 'Get Password Permissions',
				value: 'getPermissions',
				description: 'List who has access to a resource, and how.',
				action: 'Get the permissions of a resource',
			},
			{
				name: 'Share Folder',
				value: 'shareFolder',
				description: 'Share a folder with a user or group.',
				action: 'Share a folder',
			},
			{
				name: 'Share Password',
				value: 'shareResource',
				description: 'Share a resource with a user or group.',
				action: 'Share a resource',
			},
			{
				name: 'Unshare Password',
				value: 'unshareResource',
				description: 'Remove the access of a user or group to a resource.',
				action: 'Unshare a resource',
			},
		],
		default: 'shareResource',
	},
];

export const shareFields: INodeProperties[] = [
	// ----------------------------------
	//         share: shareFolder
	// ----------------------------------
	locator({
		displayName: 'Folder',
		name: 'folderId',
		searchListMethod: 'searchFolders',
		urlPath: 'folders',
		description: 'The folder to share',
		displayOptions: { show: { resource: ['share'], operation: ['shareFolder'] } },
	}),
	{
		displayName: 'Include Content',
		name: 'includeContent',
		type: 'boolean',
		default: true,
		description:
			'Whether to also share the passwords and folders inside, at any depth, that you own',
		displayOptions: { show: { resource: ['share'], operation: ['shareFolder'] } },
	},
	// ----------------------------------
	//         share: shareResource
	// ----------------------------------
	locator({
		displayName: 'Password',
		name: 'resourceId',
		searchListMethod: 'searchResources',
		urlPath: 'passwords',
		description: 'The password to share, or to read or remove the access of',
		displayOptions: {
			show: {
				resource: ['share'],
				operation: ['getPermissions', 'shareResource', 'unshareResource'],
			},
		},
	}),
	{
		displayName: 'Share With',
		name: 'shareWith',
		type: 'options',
		noDataExpression: true,
		required: true,
		default: 'user',
		options: [
			{ name: 'User', value: 'user' },
			{ name: 'Group', value: 'group' },
		],
		description: 'Whether to share with a user or a group.',
		displayOptions: {
			show: {
				resource: ['share'],
				operation: ['shareFolder', 'shareResource', 'unshareResource'],
			},
		},
	},
	locator({
		displayName: 'User',
		name: 'shareUserId',
		searchListMethod: 'searchUsers',
		urlPath: 'users',
		description: 'The user to share with',
		displayOptions: {
			show: {
				resource: ['share'],
				operation: ['shareFolder', 'shareResource', 'unshareResource'],
				shareWith: ['user'],
			},
		},
	}),
	locator({
		displayName: 'Group',
		name: 'shareGroupId',
		searchListMethod: 'searchGroups',
		urlPath: 'groups',
		description: 'The group to share with',
		displayOptions: {
			show: {
				resource: ['share'],
				operation: ['shareFolder', 'shareResource', 'unshareResource'],
				shareWith: ['group'],
			},
		},
	}),
	{
		displayName: 'Permission Type',
		name: 'permissionType',
		type: 'options',
		noDataExpression: true,
		required: true,
		default: PermissionType.READ,
		options: [
			{ name: 'Read', value: PermissionType.READ, description: 'View the resource only' },
			{ name: 'Update', value: PermissionType.UPDATE, description: 'View and edit the resource' },
			{
				name: 'Owner',
				value: PermissionType.OWNER,
				description: 'Full control: view, edit, share, and delete',
			},
		],
		description: 'Permission level to grant.',
		displayOptions: {
			show: {
				resource: ['share'],
				operation: ['shareFolder', 'shareResource'],
			},
		},
	},
];

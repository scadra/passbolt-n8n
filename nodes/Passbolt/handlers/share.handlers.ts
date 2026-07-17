import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import { PassboltAro, PermissionType, ShareTarget } from '../constants';
import type { Permission } from '../sdk';
import { withSession } from '../session';
import { getId, Param } from './utils';

/** What `shareResource` and `shareFolder` of the SDK take to remove an access. */
const REVOKE = -1;

/** Names of the permission types, as the Passbolt web app shows them. */
const PERMISSION_NAMES: Record<number, string> = {
	[PermissionType.READ]: 'read',
	[PermissionType.UPDATE]: 'update',
	[PermissionType.OWNER]: 'owner',
};

/** Who to share with: a user or a group, as Passbolt names them in permissions. */
interface ShareTargetAro {
	aro: PassboltAro;
	aroId: string;
}

/** Reads the Share With / User / Group parameters of item `i`. */
function getShareTarget(this: IExecuteFunctions, i: number): ShareTargetAro {
	const shareWith = this.getNodeParameter(Param.SHARE_WITH, i) as string;
	return shareWith === ShareTarget.USER
		? { aro: PassboltAro.USER, aroId: getId.call(this, Param.SHARE_USER_ID, i) }
		: { aro: PassboltAro.GROUP, aroId: getId.call(this, Param.SHARE_GROUP_ID, i) };
}

/** The `userIds` and `groupIds` arguments of the SDK share methods. */
function shareArguments({ aro, aroId }: ShareTargetAro): [string[], string[]] {
	return aro === PassboltAro.USER ? [[aroId], []] : [[], [aroId]];
}

/**
 * Shares a password with a user or group. The SDK encrypts the secret for each new
 * recipient (every member of a group), converts personal v5 metadata to the shared key,
 * and changes the permission of someone who already has access.
 */
export async function shareResource(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const permissionType = this.getNodeParameter(Param.PERMISSION_TYPE, i) as number;
	const target = getShareTarget.call(this, i);

	await withSession(this, async (session) =>
		session.shareResource(resourceId, ...shareArguments(target), permissionType),
	);
	return {
		shared: true,
		resource_id: resourceId,
		aro: target.aro,
		aro_foreign_key: target.aroId,
		type: permissionType,
	};
}

/** Lists who has access to a password (one item per user or group), and how. */
export async function getPermissions(this: IExecuteFunctions, i: number): Promise<JsonObject[]> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const permissions = await withSession(this, async (session) =>
		session.getResourcePermissions(resourceId),
	);
	return permissions.map((permission) => permissionOutput(resourceId, permission));
}

function permissionOutput(resourceId: string, permission: Permission): JsonObject {
	const profile = permission.user?.profile;
	const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
	const type = permission.type ?? 0;
	return {
		id: permission.id,
		resource_id: resourceId,
		aro: permission.aro,
		aro_foreign_key: permission.aro_foreign_key,
		name: permission.group?.name ?? (fullName || permission.user?.username || null),
		username: permission.user?.username ?? null,
		type,
		permission: PERMISSION_NAMES[type] ?? String(type),
	};
}

/**
 * Removes the access of a user or group to a password. Passbolt refuses to remove the
 * last owner. Returns `unshared: false` when they had no direct access.
 */
export async function unshareResource(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const resourceId = getId.call(this, Param.RESOURCE_ID, i);
	const target = getShareTarget.call(this, i);

	const unshared = await withSession(this, async (session) => {
		const permissions = await session.getResourcePermissions(resourceId);
		const existing = permissions.some(
			(p) => p.aro === target.aro && p.aro_foreign_key === target.aroId,
		);
		if (existing) await session.shareResource(resourceId, ...shareArguments(target), REVOKE);
		return existing;
	});
	return { unshared, resource_id: resourceId, aro: target.aro, aro_foreign_key: target.aroId };
}

/**
 * Shares a folder with a user or group, and with Include Content the folders and
 * passwords inside it, at any depth, that the user owns.
 */
export async function shareFolder(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const folderId = getId.call(this, Param.FOLDER_ID, i);
	const permissionType = this.getNodeParameter(Param.PERMISSION_TYPE, i) as number;
	const includeContent = this.getNodeParameter(Param.INCLUDE_CONTENT, i, true) as boolean;
	const target = getShareTarget.call(this, i);

	await withSession(this, async (session) =>
		session.shareFolder(folderId, ...shareArguments(target), permissionType, includeContent),
	);
	return {
		shared: true,
		folder_id: folderId,
		aro: target.aro,
		aro_foreign_key: target.aroId,
		type: permissionType,
		include_content: includeContent,
	};
}

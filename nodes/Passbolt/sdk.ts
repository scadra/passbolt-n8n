/**
 * The Passbolt SDK (`@switch-case/passbolt-sdk`): the Rust SDK compiled to WebAssembly.
 * It does the HTTP calls (with the global `fetch`), the GPG login and all the OpenPGP
 * work; the node only maps n8n parameters to it. Everything goes through this module.
 */
export { PassboltSession, decryptMessage, getKeyFingerprint } from '@switch-case/passbolt-sdk';
export type {
	Folder,
	Group,
	LoginOptions,
	NewResource,
	Permission,
	Resource,
	ResourceChanges,
	ResourceView,
	User,
} from '@switch-case/passbolt-sdk';

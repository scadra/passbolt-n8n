import type { ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * n8n credential type for the Passbolt password manager API.
 *
 * Stores the four values required for both JWT authentication and end-to-end
 * GPG encryption:
 * - **serverUrl** — base URL of the Passbolt instance.
 * - **userId** — UUID of the authenticating user (shown in the Passbolt profile).
 * - **privateKey** — OpenPGP private key used to sign challenge responses and
 *   decrypt secrets. Export it from the Passbolt profile page (Keys inspector)
 *   or via `gpg --armor --export-secret-keys <email>`.
 * - **passphrase** — passphrase protecting the private key.
 *
 * The credential is tested by the Passbolt node (`testedBy: 'passboltApiTest'`) with a
 * full GPG login, so a wrong URL, user ID, key or passphrase is reported on save.
 */
export class PassboltApi implements ICredentialType {
	name = 'passboltApi';
	displayName = 'Passbolt API';
	documentationUrl = 'https://github.com/scadra/passbolt-n8n';
	properties: INodeProperties[] = [
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'string',
			default: '',
			placeholder: 'https://passbolt.example.com',
			description: 'Base URL of your Passbolt instance (without trailing slash).',
			required: true,
		},
		{
			displayName: 'User ID',
			name: 'userId',
			type: 'string',
			default: '',
			placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
			description: 'Passbolt user UUID (found in your Passbolt profile).',
			required: true,
		},
		{
			displayName: 'Private Key (Armored)',
			name: 'privateKey',
			type: 'string',
			typeOptions: {
				password: true,
				rows: 5,
			},
			default: '',
			placeholder: '-----BEGIN PGP PRIVATE KEY BLOCK-----',
			description:
				'Your OpenPGP private key in armored format. Export it from your Passbolt ' +
				'profile page (Keys inspector → Export secret key), or via ' +
				'`gpg --armor --export-secret-keys <email>`.',
			required: true,
		},
		{
			displayName: 'Passphrase',
			name: 'passphrase',
			type: 'string',
			typeOptions: {
				password: true,
			},
			default: '',
			hint: 'The passphrase you set when exporting your private key from Passbolt.',
			description: 'The passphrase used to protect your private key.',
			required: true,
		},
		{
			displayName: 'TOTP Secret (MFA)',
			name: 'totpSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Only if the user has MFA with an authenticator app: the base32 secret of the TOTP ' +
				'(the text under the QR code when setting it up). The node then answers the MFA challenge.',
		},
		{
			displayName: 'Server Key Fingerprint',
			name: 'serverKeyFingerprint',
			type: 'string',
			default: '',
			placeholder: '2FC8 9458 33C5 1946 E937 F9FE D47B 0811 573E E67E',
			description:
				'Fingerprint of the OpenPGP key of your Passbolt server, as shown by your administrator. ' +
				'When set, the node refuses a server whose key is different.',
		},
		{
			displayName: 'Ignore SSL Issues (Insecure)',
			name: 'allowUnauthorizedCerts',
			type: 'boolean',
			default: false,
			description:
				'Whether to connect even if the TLS certificate of the server cannot be verified. ' +
				'Only for a test server with a self-signed certificate.',
		},
	];
}

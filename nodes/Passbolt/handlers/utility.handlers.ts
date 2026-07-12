import type { IExecuteFunctions, JsonObject } from 'n8n-workflow';

import { decryptMessage } from '../sdk';
import type { PassboltApiCredentials } from '../types';
import { Param } from './utils';

/**
 * Standalone utility: decrypts an arbitrary PGP-encrypted string with the private key
 * of the credential.
 *
 * Returns the parsed JSON object if the decrypted text is valid JSON,
 * otherwise returns `{ decryptedText }`.
 */
export async function decrypt(this: IExecuteFunctions, i: number): Promise<JsonObject> {
	const encryptedData = this.getNodeParameter(Param.ENCRYPTED_DATA, i) as string;
	const credentials = await this.getCredentials<PassboltApiCredentials>('passboltApi');
	const privateKey = credentials.privateKey.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
	const decryptedText = new TextDecoder().decode(
		await decryptMessage(encryptedData.trim(), privateKey, credentials.passphrase),
	);
	try {
		return JSON.parse(decryptedText) as JsonObject;
	} catch {
		return { decryptedText };
	}
}

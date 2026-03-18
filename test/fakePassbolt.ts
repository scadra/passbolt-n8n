import type { IHttpRequestOptions } from 'n8n-workflow';
import * as openpgp from 'openpgp';

export interface Key {
	privateKey: openpgp.PrivateKey;
	armoredPrivate: string;
	armoredPublic: string;
}

export const PASSPHRASE = 'passphrase';

export async function generateKey(name: string): Promise<Key> {
	const { privateKey, publicKey } = await openpgp.generateKey({
		userIDs: [{ name, email: `${name}@passbolt.test` }],
		passphrase: PASSPHRASE,
		type: 'ecc',
		curve: 'curve25519',
	});
	return {
		privateKey: await openpgp.decryptKey({
			privateKey: await openpgp.readPrivateKey({ armoredKey: privateKey }),
			passphrase: PASSPHRASE,
		}),
		armoredPrivate: privateKey,
		armoredPublic: publicKey,
	};
}

export async function encryptFor(text: string, armoredPublic: string): Promise<string> {
	return openpgp.encrypt({
		message: await openpgp.createMessage({ text }),
		encryptionKeys: await openpgp.readKey({ armoredKey: armoredPublic }),
	}) as Promise<string>;
}

export async function decryptWith(armored: string, key: Key): Promise<string> {
	const { data } = await openpgp.decrypt({
		message: await openpgp.readMessage({ armoredMessage: armored }),
		decryptionKeys: key.privateKey,
	});
	return data as string;
}

type Route = (req: IHttpRequestOptions) => unknown;

/** Shaped like the error n8n's `httpRequest` throws: the Passbolt envelope in `response.data`. */
export class HttpError extends Error {
	response: { status: number; data: { header: { message: string }; body: unknown } };

	constructor(
		public httpCode: string,
		message: string,
		body: unknown = null,
	) {
		super(`Request failed with status code ${httpCode}`);
		this.response = { status: Number(httpCode), data: { header: { message }, body } };
	}
}

let serverCount = 0;

/**
 * In-memory Passbolt: real GPG login and JWT refresh, plus routes added by each test.
 * Every instance has its own URL so the node's token cache never leaks between tests.
 */
export class FakePassbolt {
	readonly url = `https://passbolt-${++serverCount}.test`;
	readonly userId = '8bb8c8c5-0f2a-4a11-9c8b-1a6f1d5c0001';
	readonly calls: IHttpRequestOptions[] = [];
	logins = 0;
	refreshes = 0;
	routes = new Map<string, Route>();
	private accessToken = '';
	private refreshToken = '';

	constructor(
		readonly server: Key,
		readonly user: Key,
	) {}

	static async create(): Promise<FakePassbolt> {
		return new FakePassbolt(await generateKey('server'), await generateKey('ada'));
	}

	get credentials() {
		return {
			serverUrl: `${this.url}/`,
			userId: this.userId,
			privateKey: this.user.armoredPrivate,
			passphrase: PASSPHRASE,
		};
	}

	on(method: string, path: string, route: Route): this {
		this.routes.set(`${method} ${path}`, route);
		return this;
	}

	/** Makes the current access token unusable, as if it had expired on the server. */
	expireAccessToken(): void {
		this.accessToken = 'expired';
	}

	httpRequest = async (req: IHttpRequestOptions): Promise<unknown> => {
		this.calls.push(req);
		const path = req.url.replace(this.url, '');
		const method = req.method ?? 'GET';

		if (path === '/auth/verify.json') {
			return { header: {}, body: { fingerprint: '', keydata: this.server.armoredPublic } };
		}
		if (path === '/auth/jwt/login.json') return this.login(req);
		if (path === '/auth/jwt/refresh.json') return this.refresh(req);

		const auth = (req.headers?.Authorization as string) ?? '';
		if (!this.accessToken || auth !== `Bearer ${this.accessToken}`) {
			throw new HttpError('401', 'Authentication is required to continue');
		}
		const route = this.routes.get(`${method} ${path}`);
		if (!route) throw new HttpError('404', `No route for ${method} ${path}`);
		return { header: { code: 200 }, body: route(req) };
	};

	paths(method?: string): string[] {
		return this.calls
			.filter((c) => !method || (c.method ?? 'GET') === method)
			.map((c) => c.url.replace(this.url, ''));
	}

	private async login(req: IHttpRequestOptions) {
		const { user_id: userId, challenge } = req.body as { user_id: string; challenge: string };
		if (userId !== this.userId) throw new HttpError('404', 'The user does not exist');
		const { data, signatures } = await openpgp.decrypt({
			message: await openpgp.readMessage({ armoredMessage: challenge }),
			decryptionKeys: this.server.privateKey,
			verificationKeys: await openpgp.readKey({ armoredKey: this.user.armoredPublic }),
		});
		await signatures[0]?.verified;
		const { verify_token: verifyToken, domain } = JSON.parse(data as string);
		if (domain !== this.url) throw new HttpError('400', 'Wrong domain');

		this.logins++;
		this.accessToken = `access-${this.logins}`;
		this.refreshToken = `refresh-${this.logins}`;
		const response = JSON.stringify({
			version: '1.0.0',
			domain,
			verify_token: verifyToken,
			access_token: this.accessToken,
			refresh_token: this.refreshToken,
		});
		return {
			header: {},
			body: {
				challenge: await openpgp.encrypt({
					message: await openpgp.createMessage({ text: response }),
					encryptionKeys: await openpgp.readKey({ armoredKey: this.user.armoredPublic }),
					signingKeys: this.server.privateKey,
				}),
			},
		};
	}

	private refresh(req: IHttpRequestOptions) {
		const body = req.body as { user_id?: string; refresh_token?: string };
		if (body.user_id !== this.userId || body.refresh_token !== this.refreshToken) {
			throw new HttpError('400', 'The refresh token provided is invalid.');
		}
		this.refreshes++;
		this.accessToken = `access-refreshed-${this.refreshes}`;
		// Passbolt rotates the refresh token and only returns the new one as a cookie.
		this.refreshToken = `refresh-rotated-${this.refreshes}`;
		const payload = { header: {}, body: { access_token: this.accessToken } };
		if (!req.returnFullResponse) return payload;
		return {
			body: payload,
			headers: {
				'set-cookie': [`refresh_token=${this.refreshToken}; path=/; secure; HttpOnly`],
			},
			statusCode: 200,
		};
	}
}

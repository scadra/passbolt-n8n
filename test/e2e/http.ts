import { request } from 'node:https';
import type { IHttpRequestOptions } from 'n8n-workflow';

/** `host:port:address`, like curl's `--resolve`: reach a ddev name from a container. */
export function lookupFor(resolve: string | undefined) {
	if (!resolve) return undefined;
	const [host, , address] = resolve.split(':');
	return (hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
		if (hostname !== host) throw new Error(`No --resolve entry for ${hostname}`);
		return options.all ? callback(null, [{ address, family: 4 }]) : callback(null, address, 4);
	};
}

function queryString(url: URL, qs: IHttpRequestOptions['qs']): void {
	for (const [key, value] of Object.entries(qs ?? {})) {
		if (Array.isArray(value)) {
			for (const item of value) url.searchParams.append(`${key}[]`, String(item));
		} else if (value !== undefined) {
			url.searchParams.set(key, String(value));
		}
	}
}

/**
 * The part of n8n's `helpers.httpRequest` the node relies on, over node:https:
 * JSON bodies, `qs` with `arrayFormat: 'brackets'`, `returnFullResponse`,
 * `skipSslCertificateValidation`, and errors carrying `response.data`.
 */
export function httpRequest(resolve?: string) {
	const lookup = lookupFor(resolve);
	return (options: IHttpRequestOptions): Promise<unknown> =>
		new Promise((resolvePromise, reject) => {
			const url = new URL(options.url);
			queryString(url, options.qs);
			const body = options.body === undefined ? undefined : JSON.stringify(options.body);
			const req = request(
				url,
				{
					method: options.method ?? 'GET',
					headers: {
						...(options.headers as Record<string, string>),
						...(body ? { 'Content-Length': String(Buffer.byteLength(body)) } : {}),
					},
					rejectUnauthorized: !options.skipSslCertificateValidation,
					lookup: lookup as never,
				},
				(res) => {
					let text = '';
					res.on('data', (chunk) => (text += chunk));
					res.on('end', () => {
						let data: unknown = text;
						try {
							data = JSON.parse(text);
						} catch {
							// Not JSON: keep the text.
						}
						const status = res.statusCode ?? 0;
						if (status >= 400) {
							return reject(
								Object.assign(new Error(`Request failed with status code ${status}`), {
									httpCode: String(status),
									response: { status, data },
								}),
							);
						}
						resolvePromise(
							options.returnFullResponse
								? { body: data, headers: res.headers, statusCode: status }
								: data,
						);
					});
				},
			);
			req.on('error', reject);
			if (body) req.write(body);
			req.end();
		});
}

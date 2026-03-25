import type { INodeProperties, INodePropertyMode } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { Passbolt } from '../nodes/Passbolt/Passbolt.node';

const node = new Passbolt();
const UUID = '0e4b4b7c-3f53-4a7e-9a37-b1c8f2e1d001';

function allProperties(properties: INodeProperties[]): INodeProperties[] {
	return properties.flatMap((p) => [
		p,
		...allProperties((p.options ?? []).filter((o): o is INodeProperties => 'type' in o)),
	]);
}

const properties = allProperties(node.description.properties);
const locators = properties.filter((p) => p.type === 'resourceLocator');

describe('node description', () => {
	it('has a search method for every list', () => {
		for (const locator of locators) {
			const list = locator.modes?.find((m) => m.type === 'list');
			const method = list?.typeOptions?.searchListMethod as string;
			expect(node.methods.listSearch, locator.name).toHaveProperty(method);
		}
		for (const property of properties.filter((p) => p.typeOptions?.loadOptionsMethod)) {
			const method = property.typeOptions?.loadOptionsMethod as string;
			expect(node.methods.loadOptions, property.name).toHaveProperty(method);
		}
	});

	it.each(locators.map((l) => [l.name, l] as const))(
		'%s takes a Passbolt link or an ID',
		(_name, locator) => {
			const mode = (name: string) =>
				locator.modes?.find((m) => m.name === name) as INodePropertyMode;
			const url = mode('url');
			const path = /\/app\/(\w+)\/view/.exec(url.placeholder ?? '')?.[1];
			const link = `https://passbolt.example.com/app/${path}/view/${UUID}?x=1`;

			const extract = url.extractValue as { regex: string };
			expect(new RegExp(extract.regex).exec(link)?.[1]).toBe(UUID);
			const [urlRule] = url.validation as unknown as Array<{ properties: { regex: string } }>;
			expect(new RegExp(urlRule!.properties.regex).test(link)).toBe(true);
			const [idRule] = mode('id').validation as unknown as Array<{ properties: { regex: string } }>;
			expect(new RegExp(idRule!.properties.regex).test(UUID)).toBe(true);
		},
	);
});

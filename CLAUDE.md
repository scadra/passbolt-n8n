# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install          # Install dependencies
npm run build        # Compile TypeScript + copy SVG/JSON assets to dist/
npm run dev          # Watch mode (TypeScript only, no assets)
npm run lint         # ESLint check
npm run lintfix      # ESLint auto-fix
npm run format       # Prettier format (nodes + credentials)
npm run format:check # Prettier check, as in CI
npm run typecheck    # tsc on nodes, credentials and tests (no emit)
npm test             # vitest
npm run test:e2e     # against a real Passbolt, see .env.e2e.example (skipped without PASSBOLT_E2E_URL)
```

CI (`.github/workflows/ci.yml`) runs format:check, lint, typecheck, test, build and `npm pack --dry-run` on every push to main and every pull request. Publishing happens on a GitHub release (`publish.yml`); the tag must match the `package.json` version.

`npm run build` runs `tsc` then `gulp build:icons` (copies `.svg` and `.node.json` files to `dist/nodes`). Both steps are required — the compiled JS won't work without the icon/metadata assets.

Tests live in `test/` and run against `FakePassbolt` (`test/fakePassbolt.ts`): an in-memory server with a real GPG login, JWT refresh with rotated refresh-token cookie, and routes each test declares with `.on(method, path, handler)`. `executeContext` (`test/context.ts`) builds the `IExecuteFunctions` a handler or the node needs. Each `FakePassbolt` has its own URL, so the module-level token cache never leaks between tests.

End-to-end suites live in `test/e2e/*.e2e.test.ts` (own config, `vitest.e2e.config.ts`, files run one after the other). `test/e2e/http.ts` reimplements the parts of n8n's `httpRequest` the node uses over `node:https`; `run(params)` executes the whole node. Run them before merging anything that touches the API calls.

## Architecture

This is an **n8n community node package** that integrates the [Passbolt](https://www.passbolt.com/) password manager API into n8n workflows.

### Entry points

- `credentials/PassboltApi.credentials.ts` — declares the `passboltApi` credential type (serverUrl, userId, privateKey, passphrase)
- `nodes/Passbolt/Passbolt.node.ts` — the single n8n node, handles all resources/operations
- `nodes/Passbolt/GenericFunctions.ts` — all GPG crypto and HTTP logic

### Passbolt SDK

The node is moving to `@switch-case/passbolt-sdk` (the Rust SDK compiled to WebAssembly, AGPL), imported only through `nodes/Passbolt/sdk.ts`. The SDK does its HTTP with the global `fetch`, not with n8n's `httpRequest`: n8n's proxy and SSL settings do not apply to it. In the e2e tests, `test/e2e/env.ts` routes `fetch` through an undici dispatcher (`PASSBOLT_E2E_RESOLVE`, `PASSBOLT_E2E_TLS_SKIP_VERIFY`).

### GPG authentication flow

Passbolt uses end-to-end GPG encryption with JWT auth. `GenericFunctions.ts` implements:

1. **Challenge-response auth** (`authenticate`): builds a JSON challenge, encrypts it with the server's public key (signed with user's private key), POSTs to `/auth/jwt/login.json`, decrypts the server's response to extract JWT tokens, verifies the `verify_token` matches to prevent MITM. It takes an `HttpRequest` function and throws plain `Error`s, so the credential test (`CredentialTest.ts`, wired with `testedBy`) can run it through the legacy `helpers.request`.
2. **Token caching**: an in-process `Map<string, TokenCache>` keyed by `serverUrl::userId::keyFingerprint` caches JWT tokens. On expiry it refreshes with `{ user_id, refresh_token }` in the body; Passbolt rotates the refresh token and returns the new one only in a `refresh_token` cookie. A failed refresh falls back to a full login.
3. **Per-execution context**: `getCredentialsAndPrivateKey` memoizes the decrypted key per `IExecuteFunctions` (WeakMap), so the key is decrypted once per run.
4. **Secret encryption**: secrets are stored as JSON `{ password, description }` encrypted with OpenPGP. `encryptSecretForSelf` derives the public key from the user's private key. `encryptSecretForUser` fetches the recipient's armored public key from the API. Updating a secret re-encrypts it for every user with access (`filter[has-access]`).

Passbolt wraps every response in `{ header, body }`: `passboltApiRequest` returns `body`, and turns `header.message` plus validation errors into the `NodeApiError` message. Known API quirks: a share entry for someone who already has a permission must carry that permission's `id` (otherwise `permission_unique` fails), and `{ id, delete: true }` removes it; `/share/folder/:id.json` only shares the folder itself, so `shareFolder` walks the content (`filter[has-parent]`) and shares what the user owns; `/resources.json` returns `secrets: []` with `contain[secret]` as soon as the request has a `limit`, so Get Many lists first and then reads secrets by `filter[has-id][]` without `limit` (`fetchSecrets`); `/groups.json` ignores `page` (the paginator stops on a page with nothing new), and moving a folder needs `PUT /move/folder/:id.json` (`folder_parent_id` is ignored on `PUT /folders/:id.json`).

### Node structure

`Passbolt.node.ts` routes by `resource` + `operation` to handler functions. The five resource types (Resource/Password, Folder, User, Group, Share) each have a corresponding description file in `nodes/Passbolt/descriptions/` that exports `*Operations` and `*Fields` arrays for the n8n UI.

The `passboltApiRequest` helper in `GenericFunctions.ts` handles credential retrieval, GPG key decryption, token acquisition, and HTTP via `this.helpers.httpRequest`. `passboltApiRequestAllItems` paginates using `page` + `limit=100` query params.

### Share operation

Sharing a resource requires decrypting the secret first, then re-encrypting it with each recipient's public key (fetched from the API). For group sharing, this means one API call per group member.

### Build output

TypeScript compiles to `dist/` (CommonJS, ES2020 target). The gulp step copies `.svg` and `.node.json` files into `dist/nodes/`. The `n8n` key in `package.json` points n8n to `dist/credentials/PassboltApi.credentials.js` and `dist/nodes/Passbolt/Passbolt.node.js`.

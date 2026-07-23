# n8n-nodes-passbolt

> **⚠️ Warning: this project is not stable.** It is a work in progress and may change or break at
> any time. Any use is at your own risk: Passbolt SA accepts no responsibility for it.

An [n8n](https://n8n.io/) community node for [Passbolt](https://www.passbolt.com/) — the open-source password manager for teams.

Create, read, update, move and share passwords and folders from your workflows, and look up
users and groups. Secrets are encrypted and decrypted by the node with your OpenPGP key: they
leave n8n encrypted, as they would from the Passbolt browser extension.

## Requirements

- n8n >= 1.36.0
- Node.js >= 22.x

> **Note:** This node uses `openpgp` as a runtime dependency for GPG encryption.
> It cannot be submitted for n8n Cloud verification (which requires zero runtime dependencies).
> It is available as a self-hosted community node only.

## Installation

### Community Node (Recommended)

1. Open your n8n instance
2. Go to **Settings > Community Nodes**
3. Select **Install a community node**
4. Enter `n8n-nodes-passbolt`
5. Confirm the installation

### Manual Installation

```bash
cd ~/.n8n/nodes
npm install n8n-nodes-passbolt
```

Then restart n8n.

## Credentials

You need the following from your Passbolt instance:

| Field | Description |
|-------|-------------|
| **Server URL** | Base URL of your Passbolt instance (e.g. `https://passbolt.example.com`) |
| **User ID** | Your Passbolt user UUID (found in your profile) |
| **Private Key** | Your OpenPGP private key in armored format |
| **Passphrase** | The passphrase that protects your private key |
| **TOTP Secret (MFA)** | Only if the user has MFA with an authenticator app: the base32 secret |
| **Server Key Fingerprint** | Optional: the node then refuses a server whose OpenPGP key changed |
| **Ignore SSL Issues** | Only for a test server with a self-signed certificate |

When you save the credential, n8n tests it with a real login: a wrong URL, private key,
passphrase, TOTP secret or server key is reported right away.

> **Tip:** create a dedicated Passbolt user for n8n and share with it only the passwords
> and folders your workflows need. Every action of the node shows up in Passbolt under
> that user.

### How to export your private key

From the Passbolt browser extension:
1. Click your avatar > **Profile**
2. Go to **Keys Inspector**
3. Copy or export your private key

Or use the CLI:
```bash
gpg --armor --export-secret-keys your@email.com
```

## Supported Operations

### Resource (Password)
- **Create** — Create a password, of the type your server creates by default
- **Get** — Retrieve a password: name, username, URIs, description, password and the whole
  decrypted secret, for every type (Passbolt 4 and 5)
- **Get Many** — List passwords, with their secrets decrypted (turn off **Decrypt Secrets**
  to list faster). Filters: name contains, folder, favorite, owned by me, shared with me
- **Move** — Move a password entry into a folder, or to the root
- **Update** — Update a password entry (re-encrypted for everyone who has access)
- **Delete** — Delete a password entry

### Folder
- **Create** — Create a new folder
- **Get** — Retrieve a folder
- **Get Many** — List folders
- **Move** — Move a folder into another folder, or to the root
- **Update** — Update a folder (rename / move)
- **Delete** — Delete a folder

### User
- **Get** — Retrieve a user's details
- **Get Many** — List users with optional filters

### Group
- **Get** — Retrieve a group's details
- **Get Many** — List groups with optional filters

### Share
- **Get Password Permissions** — Who has access to a password, and how (read, update, owner)
- **Share Folder** — Share a folder with a user or group; with **Include Content** (default),
  also the passwords and folders inside it, at any depth, that you own
- **Share Password** — Share a password with a user or group (re-encrypts the secret for each
  recipient). Sharing again with someone who has access changes their permission.
- **Unshare Password** — Remove the access of a user or group

### Picking passwords, folders, users and groups

Every ID field is a picker: choose **From List** (searchable), paste a link copied from
the Passbolt web app (**By URL**, e.g. `https://passbolt.example.com/app/passwords/view/<id>`),
or give the **ID**, possibly from an expression.

Passwords are listed by their decrypted names, Passbolt 5 metadata included.

## Limitations

- **MFA**: only TOTP (authenticator app) is supported, not Duo or Yubikey.
- **Network settings**: the Passbolt SDK uses Node's `fetch`, so n8n's proxy settings and
  "Ignore SSL Issues" do not apply to passwords. For a self-signed certificate, give n8n the
  CA with `NODE_EXTRA_CA_CERTS`.
- **Self-hosted only**: the node bundles `openpgp`, so it cannot be verified for n8n Cloud.

## How It Works

Passbolt uses end-to-end GPG encryption. This node handles the full authentication and encryption flow:

1. **Authentication**: GPG challenge-response + JWT token exchange. Tokens are cached per
   server, user and private key, and renewed with the refresh token.
2. **Creating secrets**: Encrypts with your public key before sending to the server
3. **Reading secrets**: Fetches encrypted data from the server and decrypts with your private key
4. **Updating**: A new password or description is re-encrypted for every user who has
   access to the password
5. **Sharing**: Decrypts the secret, then re-encrypts it with each recipient's public key

## Example

[`examples/share-new-password.json`](examples/share-new-password.json) creates a password in a
folder and shares it with a group. Import it in n8n (**Workflows > Import from File**), pick
your Passbolt credential, folder and group, and run it.

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch mode
npm run dev

# Lint, typecheck and tests
npm run lint
npm run typecheck
npm test
```

### End-to-end tests

`npm run test:e2e` runs the node against a real Passbolt server: login, credential test,
passwords, folders, sharing, users, groups and pickers. Each suite creates its own data and
deletes it afterwards. Use a test server and a user without MFA:

```bash
cp .env.e2e.example .env.e2e   # then fill it in
set -a; . ./.env.e2e; set +a
npm run test:e2e
```

Without `PASSBOLT_E2E_URL` the suites are skipped.

## License

[AGPL-3.0-or-later](LICENSE). The node is built on the Passbolt SDK, which is AGPL as well.

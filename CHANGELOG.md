# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- The node runs on the Passbolt SDK (`@switch-case/passbolt-sdk`) and is now AGPL-3.0.
- Passwords: Get, Get Many, Create, Update, Move and Delete go through the SDK. Passbolt 5
  metadata is decrypted and every resource type is read. The output is the resource view of
  the SDK (`name`, `username`, `uris`, `description`, `password`, `secret`…) instead of
  `secret_clear`.
- Get Many: the **Shared with Group** filter is gone; **Name Contains** is new.
- Share goes through the SDK: it shares Passbolt 5 passwords (personal metadata moves to the
  shared key). Its output no longer counts the secrets added and the items shared.

- Folders, users, groups and the pickers go through the SDK too.

### Fixed
- The folder filters listed the name search twice.

### Added
- MFA with a TOTP secret, and an optional pinned server key fingerprint, in the credential.

## [0.2.0] - 2026-04-10

### Added
- Pickers for every ID: search a list, paste a Passbolt link, or give the ID.
- Password: **Move** to a folder or to the root.
- Folder: **Move** to another folder or to the root.
- Share: **Share Folder**, with what is inside it at any depth (Include Content).
- Share: **Get Password Permissions** and **Unshare Password**.
- Get Many passwords: **Decrypt Secrets** option, and the Owned by Me, Shared with Me and
  Shared with Group filters. Folders: Name Contains filter. Users and groups filters are
  dropdowns.
- Credential test with a real GPG login, and an **Ignore SSL Issues** option.
- Passbolt error messages and the fields that failed validation are shown in n8n.
- Unit tests against an in-memory Passbolt, end-to-end tests against a real one, and CI.

### Fixed
- Every operation returned the raw `{ header, body }` envelope; creating a password failed.
- Get Many returned no secret (Passbolt drops secrets on paginated requests).
- Tokens were never refreshed: a full GPG login happened every 5 minutes.
- Return All on groups looped forever with 100 groups or more.
- Updating a shared password was refused, and the description was lost on every update.
- Moving a folder with Update did nothing.
- Sharing again with someone who had access failed instead of changing the permission.
- Share returned an empty item.
- Tokens were cached per server and user only: another credential with the same user ID but
  a different key could reuse them.

### Changed
- The armored secret is no longer in the output of Get; only `secret_clear` is.
- The private key is decrypted once per execution instead of once per request.

## [0.1.0] - 2026-03-08

First version: passwords, folders, users, groups, sharing and decryption.

[0.2.0]: https://github.com/scadra/passbolt-n8n/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/scadra/passbolt-n8n/releases/tag/v0.1.0

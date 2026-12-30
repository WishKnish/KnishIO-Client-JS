# Changelog

All notable changes to the KnishIO Client JS SDK are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Releases are published to npm (`@wishknish/knishio-client-js`) from a git tag.
Conventions for tags, commits, and these entries: `docs/SDK-RELEASE-CONVENTIONS.md`
in the KnishIOClientSDK monorepo.

This file was backfilled on 2026-07-27 from the repository's own tag and commit
history. Entries at and below `0.7.8` are reconstructed from commit messages
rather than written at release time; where the history does not substantiate a
detail, the entry says so instead of guessing.

## [Unreleased]

### Added

- Validator key pin: the `KnishIOClient` option `validatorKeyFingerprint` (64 hex characters,
  the lowercase hex SHA-256 of the validator's raw ML-KEM public key, as the validator computes
  its `kem_fingerprint`). With it set, a sign-in or stored token whose validator key is absent,
  not strict base64 or of another fingerprint throws `CodeException` and nothing is stored. Unset,
  any key is accepted as before.
- `CheckMolecule.verifyFromServerData(moleculeData, { expectedSignerAddress })`: verifies only if
  the signing wallet address (`atoms[0].walletAddress`, the address the signature binds) equals the
  expected one. The molecule's bundle is not signed, so it is not an option.
- `UnknownOutcomeException`: a write or login that may have reached the validator without a verdict
  coming back (lost connection, deadline, cancellation after sending, HTTP 408, 5xx or another
  unexpected status, unreadable reply, GraphQL errors, "Molecule with this hash already exists")
  throws this instead of looking like a failure or a rejection. It carries `molecularHash` and
  `handle`, which holds everything needed to recover the molecule. Store the handle like a
  credential; printing the exception does not show it.
- `KnishIOClient.resolveOutcome(handle)` asks the validator what became of such a molecule and
  returns `{ molecularHash, status, reason }` with status `accepted`, `rejected`, `pending` or
  `unknown`. It needs no session and never logs in, signs or submits. Validators without recovery
  support are asked for the status alone if the client has a session, otherwise the answer is `unknown`.
- `KnishIOClient.resubmit(handle)` sends the identical signed molecule once more. Without a valid
  session it first signs in, for this call only, from a wallet the lost molecule cannot have used.
- `KnishIOClient.runExclusive(work, { signal })` builds, signs and sends custom molecules without
  another write of the same identity getting in between.
- Every method that signs a molecule accepts a `signal` (`AbortSignal`). Aborting it before the
  molecule is signed cancels the call without signing or sending anything.
- `requestTimeout` option of `KnishIOClient` (milliseconds, 60000 by default).

### Changed

- Node.js 22.12 or newer is required (`engines.node >=22.12.0`); Node.js 20 reached end of life
  on 2026-04-30. Subscriptions need the built-in `WebSocket`, which Node.js 20 has switched off.
- Writes of one identity run one after another within a process, across cells and clients; other
  identities are not held up. Overlapping writes used to sign from the same position, so that one
  of them was rejected.
- An expired or missing login is renewed once for all waiting calls, and before a write chooses
  what to sign with. Queries wait for the login that the client starts in the background.
- A cancelled query rejects with an `AbortError`.
- A reply with a status other than 2xx is an error (`HTTP <status>: <message>`) whatever its body says.
- A login throws `WalletCredentialException`, and signs and sends nothing, when the validator names a
  ContinuID wallet that the secret does not derive under OTS version 1 or 2. It used to continue from
  a fresh AUTH wallet, which gave a session that could not write. An AUTH wallet is now used only for
  a first login, or once after the ledger rejected a login signed from the ContinuID wallet.
  `WalletCredentialException` is exported.
- No request follows a redirect, so tokens and signed molecules stay with the configured node.
- `setUri()` to another node stops the subscriptions and drops the socket endpoint unless that is on
  the new node. Call `setSocketUri()` afterwards to subscribe there. Before, the old socket could
  receive the auth token of the new node.
- After a molecule you built and sent yourself, the next write reads the ContinuID head again.
- After switching to another identity the client no longer uses the login of the previous one. An
  auth token is sent only to the endpoint that issued it.
- `ResponseContinuId.payload()` throws `InvalidResponseException` for an answer that is neither a
  wallet nor null.
- Subscriptions are refused while encryption is on: they travel over the WebSocket without the
  CipherHash envelope. `UrqlClientWrapper.subscribe` throws `CodeException` unless the client is
  built with `allowPlaintextSubscriptions: true`. Clients without encryption are unaffected.

### Fixed

- A failed or malformed ContinuID read is never taken for a new identity: nothing is signed unless
  the validator returned a usable USER wallet or an explicit null. This includes logins, which used
  to sign from a fresh AUTH wallet when the validator returned a wallet of another token.
- Within one process, clients sign only one molecule at a position. The clients share a record of the
  positions they signed at, which lasts as long as the process and survives a change of node, cell or
  identity. It counts whether the first molecule was accepted, rejected, refused with an HTTP 4xx,
  never sent, or its outcome is unknown. Writes and logins throw `UnknownOutcomeException` for an
  unfinished one (`outcome` says which case it is) until the validator names a new ContinuID wallet.
  Before, a write after a rate limit, an ended session or a failed connection could sign a second
  molecule with the same one-time key. Other processes, `worker_threads` and a restarted program do
  not share the record, and a molecule you sign outside a client counts only once you send it.
- While the outcome of a login is unknown, no client in the process logs that identity in by itself.
- The response to a rejected molecule has `handle()`, and the exception of a rejected login has
  `handle`. If the reason was temporary, pass it to `resubmit()`.
- An exception that kept a signed molecule from being sent, or an HTTP 4xx answer to it, has a
  `handle`. Pass it to `resubmit()`, which is the way on in both cases.
- A molecule from `createMolecule()` cannot be signed again after it was changed.
- Invalid input (amounts, metadata, policies, rules) is refused before the molecule is signed, so it
  does not use up a signing position.
- A pointer-signed login is not retried from an AUTH wallet unless the first one was rejected.
- With several nodes configured, a subscription authenticates with the token of the node its socket
  is on, also when it reconnects.
- A verdict on a proposed molecule counts even if the reply also reports GraphQL errors.
- When the validator answers HTTP 401 because it has ended a session, the client drops that login and
  the next read or `resubmit()` signs in again. It used to keep sending the dead token until its
  expiry time.
- The 60-second deadline, `cancelQuery` and `cancelAllQueries` now end the request and close its
  connection. Previously they had no effect.
- Each subscription handle stops its own stream. Subscriptions without an operation name shared one
  handle, so stopping the first stopped the second and left the first running.
- The log no longer contains the auth token.

## [1.8.0] — 2026-12-07

### Added

- ML-DSA-87 (FIPS 204, pure variant, external interface): `mldsa87PublicKeyFromSeed(seed)`,
  `mldsa87Sign(seed, message, context?)` (hedged), `mldsa87SignDeterministic(seed, message, context?)`
  (FIPS 204 deterministic variant) and `mldsa87Verify(publicKey, message, signature, context?)`, with
  the 32-byte seed as the private key and an optional context string of up to 255 bytes; a longer
  context makes signing throw `TypeError` and verification return false. Per-wallet
  `getMlDsaPublicKey()` (base64) and `signMlDsa(message)` (hedged, empty context; experimental, not a
  protocol commitment) derive their seed as `generateSecret("KnishIO-ML-DSA-87|" + key, 64)`
  (docs/ML_DSA_SPECIFICATION.md). kcore runs them when a kcore 0.3.0+ binding is loaded (the declared
  `^0.2.0` range does not install one yet; use `KNISHIO_KCORE_MODULE`); otherwise
  `@noble/post-quantum`. `bin/mldsa-cli.mjs` exposes them for the cross-SDK ML-DSA
  matrix. Nothing is computed in the constructor and no ML-DSA key is stored or serialized. No
  molecule, signature-scheme or wire format changes.

## [1.7.1] — 2026-11-13

### Fixed

- `KnishIOClient.getFingerprint` and `getFingerprintData` called ThumbmarkJS's deprecated
  `getFingerprint` / `getFingerprintData` functions; they now read the `thumbmark` and
  `components` of `new Thumbmark().get()`. In the ThumbmarkJS source (1.11 and 1.12) the
  deprecated functions are wrappers that call the same `getThumbmark` pipeline with the same
  default options; the two were not compared in a browser.

## [1.7.0] — 2026-11-13

### Upgrade notes

- A reply to a request sent in the CipherHash envelope is accepted only as an encrypted envelope; a
  plaintext reply now fails (see Security).
- The built bundles in `dist/` are no longer tracked in git; the npm package is unchanged (see
  Security).

### Security

- A failed ML-KEM decryption (`Wallet.decryptMessage`, and the encrypted transport's reply
  decryption) no longer logs the ML-KEM shared secret, the deserialized ciphertext or the decrypted
  bytes. The error and the wallet's public key are still logged.
- A reply to a request the client wrapped in the CipherHash envelope is accepted only if it is an
  envelope that decrypts for this wallet, or an errors-only reply (`data` absent, `null` or empty),
  which is passed through so the validator's `errors` stay visible. Anything else is now an error
  instead of being returned as if it had arrived encrypted: plaintext `data`
  (`CipherHash: plaintext reply to an encrypted request`), an envelope that does not decrypt
  (`CipherHash: reply could not be decrypted`) and a non-JSON 2xx body
  (`CipherHash: reply is not valid JSON`). This is the rule the PHP and C SDKs already apply.
  Bootstrap operations sent in plaintext (`__schema`, `ContinuId`, `AccessToken`, U-isotope
  `ProposeMolecule`) are unaffected.
- The built bundles in `dist/` are no longer tracked in git (`/dist/` is ignored). The tracked
  copies predated the two fixes above, so a checkout or a git-URL install served bundles that
  still logged the ML-KEM shared secret and accepted plaintext replies to encrypted requests.
  The npm package is unaffected (it is built at publish time); a git checkout now needs
  `npm run build` before `dist/` exists.

### Added

- CI generates a CycloneDX SBOM of the published dependency graph (`.github/scripts/sbom.sh`) and scans it
  with OSV on every push and weekly. Each GitHub Release attaches it as `knishio-client-js-<version>.cdx.json`.
- `tests/kcore-parity-vectors.test.js` checks the cross-SDK kcore parity vectors
  (`tests/fixtures/kcore-parity-vectors.json`): 16 signed molecules (metadata, value transfer,
  token creation, wallet creation × OTS v1/v2 × unique/colliding `createdAt`). Each must verify
  (molecular hash and OTS) and re-sign to the same molecular hash and byte-identical
  `otsFragment`s. Under `KNISHIO_KCORE=require` it also asserts that kcore computed every chain.
  CI now runs the jest suite under `KNISHIO_KCORE=off` as well as under `require`: with kcore
  installed as an optionalDependency, the default mode loaded it, so the pure-JS path never ran in CI.

### Fixed

- `exports["."].browser` points at the ES module (`./dist/client.es.mjs`) instead of the IIFE
  bundle. Browser-targeting bundlers (Vite, webpack, Rollup, esbuild) pick the `browser`
  condition first and received a script with no exports that expects globals (`jsSHA`,
  `UrqlCore`), so `import { KnishIOClient } from '@wishknish/knishio-client-js'` failed. The
  top-level `browser` field still names the IIFE for script-tag use.
- `requestGuestAuthToken` accepts the reply its own mutation asks for. `MutationRequestAuthorizationGuest`
  selects `token pubkey expiresAt`, but `ResponseRequestAuthorizationGuest` read `key` and `encrypt`
  and threw `InvalidResponseException` on that reply. `pubKey()` now reads `pubkey` (falling back
  to the legacy `key`), `encrypt()` returns `null` when the reply carries no flag, and the auth
  token then uses the `encrypt` mode the caller requested.
- `Molecule.fill()` copies the given object's properties. It iterated the array indices of
  `Object.keys()` (`for … in`), so it set properties named `0`, `1`, … and copied nothing.
- `CheckMolecule.isotopeV()` with no sender wallet no longer throws `TransferRemainderException`
  when the last V atom is non-zero. That atom is a transfer's remainder, so the rule rejected
  ordinary balanced transfers checked without a wallet (`Molecule.check()`, `verifyFromServerData`);
  the validator does not apply it and the C, C++ and Python SDKs never did. V-only conservation is
  still enforced, and the checks that need a sender wallet are unchanged.

## [1.6.0] — 2026-10-21

### Changed

- `KnishIOClient` defaults to OTS version 2 and ML-KEM-1024. It creates keys and signs at OTS
  version 2 (was 1); ML-KEM-1024 stays the post-quantum transport parameter set, as it has been
  by default since 1.0.0 (ML-KEM-768 remains the opt-in step-back). An identity a version-2
  client signs for moves to version 2 and stays there, so the client needs a validator that
  accepts version 2 (0.8.0 or later). Pass `otsVersion: 1` to keep version 1. Standalone
  `Wallet` construction still defaults to version 1.

## [1.5.3] — 2026-10-16

### Fixed

- `CheckMolecule.verifyFromServerData` (`verify_from_server_data`) verifies molecules whose atoms
  carry any version, hashing them the way validators do, including molecules signed with atom
  version 3 and served without their version.

## [1.5.2] — 2026-10-15

### Fixed

- `CheckMolecule.verifyFromServerData` (and `queryMetaVerified`) verify molecules whose atoms
  were signed with atom version 4, including molecules served without a version.

### Changed

- Through-molecule meta queries (`queryMeta({ throughMolecule: true })`, `queryMetaVerified`)
  request each atom's `version` and need validator 0.8.5 or later; an older validator rejects
  the query with an unknown-field error.

## [1.5.1] — 2026-10-14

### Fixed

- `CheckMolecule.fromServerData`, `verifyFromServerData` and `queryMetaVerified` accept the
  RFC 3339 `createdAt` that validators return, so molecules served by a meta query verify.

## [1.5.0] — 2026-10-13

### Added

- **Opt-in OTS v2 signatures.** New API, all additive:
  - `new Wallet({ …, otsVersion: 2 })`, `Wallet.create({ …, otsVersion })` and
    `Wallet.generateKey({ …, otsVersion })`; any version other than 1 or 2 throws
    `KnishIO: unsupported OTS version …`. `wallet.otsVersion` defaults to 1.
  - `Wallet.generateAddress` takes a 2048- or 8192-character key.
  - `molecule.signingOtsVersion()`: a molecule signs with its source wallet's version, and the
    remainder, ContinuID and buffer wallets it creates take the higher of that version and
    `new Molecule({ …, minOtsVersion })` (`molecule.successorOtsVersion()`).
  - `wallet.createRemainder(secret, minOtsVersion)`: the remainder takes the higher of the
    wallet's version and `minOtsVersion` (default 1).

  v1 stays the default and is unchanged.
- **Client-level OTS version.** `new KnishIOClient({ …, otsVersion })` (1 default, or 2),
  `getOtsVersion()` and `setOtsVersion()`. Keys the client creates from its secret (the first
  source wallet, AUTH and guest wallets, `createWallet`, token and claim wallets) use it.
- `Wallet.detectOtsVersion({ secret, token, position, address, preferred })`: the OTS version
  whose derived address equals `address`, or `null`. `Wallet.checkedOtsVersion()`, and
  `wallet.setOtsVersion()` for a wallet that holds no key.
- `AuthToken` snapshots carry `wallet.otsVersion`; a snapshot without it restores at 1.

### Changed

- `CheckMolecule.ots()` verifies both OTS v1 and v2 signatures; a signature of any other size
  throws `SignatureMalformedException`.
- `CheckMolecule.ots()` throws `SignatureMalformedException` unless the declared
  `molecularHash` is exactly 64 characters of `0-9a-g`.
- `KnishIOClient.createMolecule()` creates its default remainder wallet at the higher of the
  source wallet's and the client's OTS version.
- A client set to `otsVersion: 2` creates the ContinuID head, token remainders and deposit buffer
  of every molecule it signs at version 2, so an identity created at version 1 moves to version 2
  on its next sign-in or molecule. A client at version 1 keeps a version 2 identity at version 2.
- `ResponseWalletList.getWallets(secret)` keys each wallet at the OTS version its address was
  derived at, and returns it without a key when neither version derives that address.
- `Molecule.sign()` throws `SignatureMalformedException` unless the computed `molecularHash` is
  exactly 64 characters of `0-9a-g`.
- Wallets the ledger returns for this client (the ContinuID head in `getSourceWallet()` and the
  login pointer, `querySourceWallet()`, and the balance wallets `replenishToken()` and
  `fuseToken()` sign from) are used at the OTS version their address was derived at.
  `getSourceWallet()`, `querySourceWallet()` and those balance wallets throw
  `WalletCredentialException` when neither version derives the address; the login pointer falls
  back to an AUTH wallet as before.
- With kcore 0.2.0 (`@wishknish/knishio-kcore` 0.2.0), OTS v2 addresses are computed by kcore.

## [1.4.1] — 2026-10-04

### Fixed

- `require('@wishknish/knishio-client-js')` returned an empty object in 1.3.2 and 1.4.0: the
  CommonJS bundle was named `dist/client.cjs.js` in a `"type": "module"` package, so Node loaded
  it as ESM. It is now `dist/client.cjs` (`main` and `exports["."].require`), and CI fails if
  the CommonJS entry does not export the API. `@noble/post-quantum` is bundled into the
  CommonJS output, so it loads on every Node.js the package supports (`engines` ≥ 20.0; checked
  on 20.0.0, 20.10.0, 20.18.3, 20.20.2 and 24.21.0); the ESM entry is unchanged.

## [1.4.0] — 2026-10-04

### Added

- Optional kcore backend: when the application installs `@wishknish/knishio-kcore`, the WOTS+
  chains and address (`Wallet.generateAddress`, `Molecule.sign`, `CheckMolecule.ots`) and
  ML-KEM-1024/768 keygen, encapsulation and decapsulation run in the shared C core. Outputs are
  identical to the pure-JS path, which stays the fallback for a missing package, browsers, and any
  input kcore is not guaranteed to treat identically (peer OTS text that is not lowercase hex,
  counts outside 0..64). `KNISHIO_KCORE=auto|off|require` selects the mode (`require` throws
  `KcoreUnavailable` when kcore cannot be loaded) and `KNISHIO_KCORE_MODULE` overrides the module
  path. Loading needs Node.js ≥ 20.16 or ≥ 22.3 (`process.getBuiltinModule`).
- `@wishknish/knishio-kcore` `^0.1.0` is an `optionalDependency`, so kcore is on by default
  wherever npm can install it; `--omit=optional`, unsupported platforms and browsers run the
  pure-JS path.
- CI: a `Tests (kcore required)` step reruns the jest suite with `KNISHIO_KCORE=require`.
- README: "Thread safety" (calls run on the calling thread; use `worker_threads` or processes for
  multi-core throughput).

## [1.3.2] — 2026-09-29

### Fixed

- `createToken` sends `tokenUnits` as `[id, name, metas]` triples (a bare id becomes
  `[id, id, {}]`), the form every other unit operation already uses; pinned by the
  `create_token_units` vector.

## [1.3.1] — 2026-09-28

### Fixed

- `replenishToken` builds the molecule validator 0.6.0 and later accept: a C atom with meta
  `action` = `add`, signed by the USER wallet like `createToken`, crediting the identity's wallet
  for the token (from `queryBalance`, or a new one) through the metas `address`, `position`,
  `pubkey`, `batchId` (only when that wallet has one) and `tokenUnits` (only for stackable units),
  followed by the ContinuID atom. It built two positive V atoms that its own `check()` rejected
  (`TransferUnbalancedException`), so no replenish was ever sent. A stackable token without units
  now throws `StackableUnitAmountException`, and an amount that is not positive throws
  `NegativeAmountException`, before anything is sent. `Molecule.replenishToken` now takes the
  credited wallet (`creditedWallet`).
- `fuseToken` builds the conserved four-atom fusion molecule: V source (-balance, carrying the
  fused units), V burn (+(M-1) to the zero bundle, all fused units but the last), F recipient (+1,
  the new unit, whose `fusedTokenUnits` meta lists every fused unit) and V remainder (+(balance-M),
  the kept units, emitted even when it is 0). It emitted an unconserved `V(-n) F(+1) V(balance-n)`.
  When the source wallet has a batch ID the remainder keeps it and the burn and F atoms get fresh
  ones. Fusing fewer than two units, a unit the wallet does not hold, or a new unit whose ID the
  wallet already holds throws `TransferBalanceException`. `Molecule.fuseToken` now takes
  `{ fusedTokenUnitIds, newTokenUnit, recipientWallet }`.
- `withdrawBufferToken` sends the change of a partial withdraw to a fresh remainder wallet
  (`createRemainder`) instead of back to the buffer wallet's own, just-consumed position, where
  validator 0.6.1 rejects it ("Value may not be credited to a consumed signing position").
- Pinned by the cross-SDK vectors `token_replenish`, `stackable_fusion_conservation` and
  `buffer_withdraw_fresh_remainder` (`tests/patent-vectors.test.js` against the master,
  `tests/phaseb-vectors.test.js` against frozen copies) and by `tests/phaseb-vectors.test.js`
  ("pre-submit molecule check"), which locks in that high-level operations run `check()` before
  sending while the raw `MutationProposeMolecule` path sends a caller-built molecule unchanged.

## [1.3.0] — 2026-09-26

### Changed

- Removed the `signingWallet` option from `KnishIOClient.withdrawBufferToken`,
  `MutationWithdrawBufferToken.fillMolecule` and `Molecule.initWithdrawBuffer`, and removed
  `AtomMeta.setSigningWallet`. Code that passes `signingWallet` no longer has any effect on the
  molecule and code that calls `setSigningWallet` throws a `TypeError`; either way it only ever
  produced a molecule that validator 0.5.0 and later reject.

### Fixed

- A returning user's login (`requestProfileAuthToken`, which `requestAuthToken` calls when it
  has a secret) is now signed from the ContinuID pointer, with the USER wallet registered there,
  instead of from a fresh AUTH wallet at a random position. Validator 0.5.0 and later issue a
  proven token only for such a login, so the user keeps read and subscription access to
  permissioned and private cells. The pointer is looked up with `queryContinuId({ bundle, token:
  'USER' })`; `queryContinuId` gained the optional `token` filter for this. A first login (no
  pointer) is unchanged. A pointer-signed login the ledger rejects falls back once to the
  previous, unproven AUTH-wallet login, so one login sends at most two authorization molecules.
  `CheckMolecule` accepts a U atom with token USER as well as AUTH, and the `AuthToken` session
  snapshot records the bound wallet's token so `restore()` rebuilds a USER wallet's keys; a
  snapshot without it restores as AUTH, as before. Pinned by `tests/knishioclient.test.js`
  ("profile re-login from the ContinuID pointer", "AuthToken snapshot") and
  `tests/isotopes.test.js` (isotopeU).
- A rejected login no longer leaves the client stuck in its "login in progress" state.
  `requestAuthToken` cleared that state only when the login succeeded, so after an
  `AuthorizationRejectedException` `client()` never authorized again and `executeQuery` never
  refreshed an expired token. It is now cleared whether the login succeeds or fails. Calling
  `requestProfileAuthToken` or `requestGuestAuthToken` directly now also marks a login in
  progress, so `client()` no longer starts a second, concurrent login that would sign from the
  same ContinuID pointer. Pinned by `tests/knishioclient.test.js` ("clears the in-progress flag
  after a rejected login so client() authorizes again", "a direct profile login keeps client()
  from starting a second login").
- `claimShadowWallet` without a `batchId` now takes the batch ID from the first shadow wallet
  that `queryWallets({ token })` returns (the TS SDK also resolves it from that query), and
  throws `WalletShadowException` when the token has none. It sent the claim with no batch ID,
  which validator 0.5.0 rejects with "Shadow wallet claim requires batch_id". An explicit
  `batchId` is used as before. Pinned by `tests/knishioclient.test.js` ("claimShadowWallet batch
  id resolution").

### Security

- The verifier no longer honours a `signingWallet` meta on the first atom. `CheckMolecule.ots()`
  compared the address recovered from the OTS signature against the address named in that meta
  instead of `atoms[0].walletAddress`, so a molecule claiming one wallet's address but signed by
  another wallet verified as valid. This affects offline verifiers that rely on `check()`, such
  as knishproof. The address is now compared only with `atoms[0].walletAddress`. `sign()` no
  longer reads the meta either and signs from `atoms[0].position`. Pinned by
  `tests/signing-wallet-forgery.test.js` against the cross-SDK fixture
  `tests/fixtures/signing-wallet-forgery.json`.

## [1.2.1] — 2026-09-25

### Fixed

- After a profile authorization (`requestProfileAuthToken`, which `requestAuthToken` calls when
  it has a secret), the next molecule is signed from the ContinuID position the validator reports
  (`queryContinuId`) instead of from the auth molecule's cached USER remainder wallet. From
  validator 0.5.0 an unproven re-authorization (every login of an identity after its first) no
  longer creates a wallet at its I-atom position or moves the ContinuID pointer there, so the
  first molecule after such a login was rejected with `Wallet not found: bundle=…, position=…`.
  Querying the pointer is correct against earlier validators too. Pinned by
  `tests/knishioclient.test.js` ("signs the first molecule after profile auth from the ContinuID
  pointer, not the auth remainder").

### Notes

- Needed against validator 0.5.0 and later, which testnet.knish.io has run since 2026-09-24:
  earlier releases are rejected with `Wallet not found` on the first molecule after the second
  and later logins of an identity.

## [1.2.0] — 2026-09-20

### Changed

- The GraphQL transport **fails closed**. An encryption-enabled client with no authorized
  wallet or no validator ML-KEM public key now throws `CodeException('Authorized wallet
  missing.')` / `CodeException('Server public key missing.')` instead of silently sending the
  request in plaintext. The bypass set (`__schema`, `ContinuId`, `AccessToken`, U-isotope
  `ProposeMolecule`) is decided first, so the auth bootstrap is unaffected
  (`src/libraries/urql/UrqlClientWrapper.js`).

### Notes

- Both live CipherHash cases (`tests/cipherhash-live.test.js`) passed against
  `testnet.knish.io` on 2026-09-20 at ML-KEM-1024 and ML-KEM-768, including the validator
  refusing a plaintext query from an `encrypt: true` session.

## [1.1.0] — 2026-09-12

### Added

- **`FileStorageBackend`**: Node-only persistent storage backend storing key-value pairs atomically in a JSON file with restrictive 0o600 permissions, using temporary file creation and atomic rename.
- **`WebStorageBackend`**: browser persistent storage backend adapting Web Storage (`localStorage` or `sessionStorage`) to `IStorageBackend.keys()` with prefix filtering (`knishio:` by default).
- **Secret Recovery (`recoverSecret` & `recoveryPassphrase`)**: cross-SDK secret recovery envelope support. When `options.recoveryPassphrase` is provided to `storeSecret`, a secondary software envelope is sealed and stored under `knishio:recovery:<bundleHash>`. `recoverSecret` opens the recovery record and re-enrolls the master secret under a fresh hardware KEK.
- **Hardware provider recovery requirement**: `WebAuthnPrfSecretStorageProvider` and `NonExtractableKeySecretStorageProvider` require `options.recoveryPassphrase` unless `allowUnrecoverable: true` is explicitly passed.
- **`WebAuthnPrfSecretStorageProvider.unenroll()`**: unenrolls the resident passkey credential, removing the stored PRF record and clearing cached passphrase material.
- **`WebAuthnPrfSecretStorageProvider` error handling**: wraps `credentials.get` errors, mapping `NotAllowedError` to `SecretStorageException.unavailable('webauthn-prf', 'authenticator refused or credential missing')`.
- **`WebAuthnPrfSecretStorageProvider`**: passkey PRF secret storage provider using the WebAuthn PRF (Pseudo-Random Function) extension. Wraps a random device passphrase under an HKDF-derived AES-GCM KEK bound to a resident passkey credential (authenticator-bound PRF secret with unattested hardware custody, `isHardwareBacked: false`).
- **`NonExtractableKeySecretStorageProvider`**: secret storage provider backed by a non-extractable WebCrypto AES-GCM CryptoKey stored in `IndexedDbKeyStore` (or `MemoryKeyStore` for headless/test environments).
- **`sealEnvelope` and `openEnvelope`**: custody-agnostic functions extracted from `WebCryptoSecretStorageProvider` for sealing and opening cross-SDK encrypted secret envelopes.

### Changed

- **BREAKING:** **`hardwareBacked` is no longer a caller claim.** `WebCryptoSecretStorageProvider` and `createDefaultSecretStorage()` no longer accept a `hardwareBacked` option; the software provider always reports and persists `hardwareBacked: false`. Envelopes previously written with a caller-supplied `true` were never attested and remain readable. Source-level break for callers that passed the option; the wire format (`metadata.hardwareBacked`, required boolean) is unchanged.

### Fixed

- **Frozen cross-SDK envelope test**: `tests/secret-storage.test.js` now decrypts the TS 0.9.7 envelope from the shared vector and asserts the emitted metadata key contract.

## [1.0.0] — 2026-09-10

### Added

- A wallet now decrypts records addressed to **its own ML-KEM-768 identity even when configured at
  ML-KEM-1024**, by deriving that identity on demand from the same 64-byte wallet seed. The seed is
  parameter-set-independent, so both identities belong to one wallet; only the final `keygen` call
  differs. Reading pre-bump 768 records therefore needs no configuration change and no second wallet.
- `Wallet.decryptMyMessageML()` tries both identities' `CipherHash` map keys, so a `CipherHash`
  envelope a pre-bump peer addressed to `hashShare(our_768_pubkey)` is found rather than missed.
- `Wallet.mlKemParameterSetFromPubkey()` recovers a parameter set from a serialized public key's
  length (FIPS 203's 1568/1184 lengths are disjoint).

  Encapsulation and the advertised public key are unchanged and remain single-set: inbound is
  permissive, outbound is strict. Reading a 768 record you own downgrades nothing — its
  confidentiality was fixed at 768 by the sender — whereas permissive outbound would be a real
  downgrade vector.

### Changed

- **ML-KEM-1024 is the default parameter set** for the post-quantum transport, replacing
  ML-KEM-768. `Wallet` and `KnishIOClient` accept an `mlKemParameterSet` option (`1024` default,
  `768` step-back); `KnishIOClient.setMlKemParameterSet()` validates it.
- Encapsulation is strict and **throws** on a wrong-length recipient key rather than silently
  downgrading to whatever the peer advertised.
- **A supported Node floor is now declared: `engines.node` `>=20.0.0`.** The package previously
  declared none while being unusable below Node 20 — `@noble/post-quantum` encapsulation reaches
  `@noble/hashes`' `randomBytes`, which needs `globalThis.crypto`, unflagged only from Node 19.
  Measured on Node 18, 25 of 143 tests fail across 13 suites. Declaring the floor turns a runtime
  crash into an install-time warning; 1.0.0 is the breaking release in which to set it.

### Removed

- `Wallet.encryptStringML768()` and `Wallet.decryptMyMessageML768()`. Use `encryptStringML()` and
  `decryptMyMessageML()`. No aliases are retained.

### Fixed

- The auth-token session snapshot now records the wallet's ML-KEM parameter set, and `restore()`
  honours it. A session persisted by an 0.9.x build restores as ML-KEM-768 instead of silently
  becoming ML-KEM-1024 with a public key the validator never recorded for that token. Resolution is
  three-tiered: an explicit snapshot field, then the stored validator key's length, then
  ML-KEM-768 — never the constructor default, which is what produced the defect.

### Notes

- `0.9.5`–`0.9.9` were never published. The ML-KEM-1024 cutover is a breaking API change, so it
  takes the 1.0.0 line.
- A frozen pre-bump ML-KEM-768 auth molecule
  (`vectors.legacyMlkem768AuthMolecule` in `cross-platform-test-vectors.json`) is validated by this
  SDK from a 1024-default build, so the compatibility claim rests on a signed artifact rather than
  on parameter-set-independent hashing.

## [0.9.4] — 2026-09-04

### Added

- **Hardware Envelope Encryption & Secure Memory Provider**: Introduced `SecretStorageException`
  (`src/exception/SecretStorageException.js`).
- **WebCrypto Envelope Encryption Provider** (`src/storage/WebCryptoSecretStorageProvider.js`): AES-GCM
  (256-bit) envelope encryption with PBKDF2-HMAC-SHA256 (100,000 iterations) key derivation, pluggable
  `MemoryStorageBackend`, and auto-zeroized intermediate buffers.
- **In-Memory Storage Provider** (`src/storage/MemorySecretStorageProvider.js`): In-memory storage fallback
  for headless environments and test harnesses.
- **Memory Hygiene & Zeroization Utilities** (`src/libraries/secureMemory.js`): Explicit buffer clearing
  (`zeroizeBytes`), scoped execution (`withSecureBytes`, `withSecureString`), and timing-safe comparison
  (`constantTimeCompare`).
- **KnishIOClient Secret Storage Integration**: `KnishIOClient` accepts `secretStorage` in constructor and
  `initialize()`, provides `setSecretStorage()`, `getSecretStorage()`, and `retrieveSecret()`, and unwraps
  the master secret just-in-time for molecule construction (`createMolecule()`) and auth token refresh
  (`executeQuery()`) without permanently retaining cleartext secrets in client heap memory.
- `Molecule.sign()` default parameter: defaults to `{}` so calling `sign()` without arguments does not throw.

### Changed — cross-SDK gauntlet reporting integrity

- The self-test now publishes cross-validation **coverage**, not just a verdict:
  `crossValidation.{ran,targetsExpected,targetsValidated}` and `runId` sit alongside
  `crossSdkCompatible` in the results file. The boolean alone could not distinguish
  "validated every peer, all passed" from "validated nothing and so found no failures".
- `crossSdkCompatible` now defaults to **false** and must be earned. It was `true`, so every
  early return out of cross-validation published a pass.
- Cross-validation **fails** instead of reporting "compatible" when the shared results
  directory is missing or holds no peer results. Absence of evidence is not evidence of
  compatibility.
- Round 1 no longer asserts a cross-SDK verdict it cannot have.
- A coverage floor is required before a pass: every expected peer must have been validated,
  in addition to no individual check having failed.
- Each peer is now checked for all 7 required molecule types. The validation loop iterates
  the molecule keys that are **present**, so an omitted molecule was indistinguishable from
  a validated one.
- Peer results are matched with `*-results.json`. ``.endsWith('.json')`` also matched the canonical vector
  **masters** living in that directory and fed them into the peer loop as SDK results.

Contract for these fields: `sdks/canonical-test-keys.json` in the KnishIOClientSDK
monorepo. Audit: `docs/audits/REPORTING-INTEGRITY-2026-08-05.md`.

### Changed

- The Round-1 exit code no longer requires `crossSdkCompatible`, a check Round 1 skips by
  design.

### Added

- Yarn Berry pinned via `.yarnrc.yml` and `.yarn/releases/`.
- CI gates a CHANGELOG entry on manifest version bumps.

## [0.9.3] — 2026-07-21

### Fixed

- Stack-safe base64 serialization of ML-KEM keys in `Wallet`: the previous
  `String.fromCharCode.apply(null, bytes)` spread overflowed the JS call stack
  for large encrypted payloads. Now chunked.
- The same overflow in the shared public helpers `hexToBase64`, `base64ToHex`,
  and `chunkArray` (they carried an independent copy of the bug).
- `randomString` was brought onto the same chunked pattern for consistency. Its
  input is capped by the 65 536-byte `crypto.getRandomValues` quota, so it could
  not actually overflow — this is a parity change, not a crash fix.

## [0.9.2] — 2026-07-12

Coordinated dependency-security release across all 8 SDKs. Release record:
`docs/sdk-release-0.9.2-execution-2026-07-12.md` (monorepo).

### Changed

- Replaced the unmaintained dev toolchain (jest 30 + `@swc` transform).

### Added

- `npm audit --omit=dev --audit-level=high` gate in CI.
- Tag-driven publish workflow using npm Trusted Publishing (OIDC); `NPM_TOKEN`
  dropped. The publish job runs in the `release` GitHub environment.

### Notes

- `0.9.1` was staged in `package.json` on 2026-06-30 (a clear error message when
  a node advertises a non-ML-KEM recipient key) but was never tagged and never
  published to npm. That fix ships in `0.9.2`.

## [0.9.0] — 2026-06-29

Coordinated `0.9.0` across all 8 SDKs, marking the post-quantum ML-KEM transport
milestone. Runbook: `docs/sdk-release-audit-2026-06-29.md` (monorepo).

### Added

- **ML-KEM768 CipherHash encrypted transport** plus auth-time conveyance of the
  source wallet's ML-KEM public key (PQ Phase E).
- Multi-recipient stackable (NFT) transfer builder (WP-544).
- Cross-SDK canonical parity vectors in the self-test: `tokenCreation`,
  `walletCreation`, `shadowWalletClaim`, and `mlkem768` keygen + decrypt.
- `buffer_withdraw_conservation` regression lock.
- First CI workflow for this repo (ESLint gate + jest) — the lint gate had been
  local-only and bypassable until now.

### Removed

- Dead `QueryUserActivity` query.
- Dead, non-conserving `addStackableTransfer` (staged as `0.8.3`, never
  published; its removal reaches consumers here).

### Changed

- Refreshed stale 1024-era cross-platform test data to the canonical 2048-hex
  secret.
- The CipherHash round-trip test asserts decrypted payload contents rather than
  only `success()`.

## [0.8.2] — 2026-06-13

### Changed

- Repaired the ESLint configuration and made a clean pass over the sources.

### Added

- Query cancellation support.

## [0.8.1] — 2026-06-13

### Added

- `defaultRequestPolicy` client option — fresh-by-default reads for long-lived
  clients.
- Cross-SDK vector assertions for `atom_value_format` and
  `buffer_deposit_conservation` (the JS SDK is the reference anchor for both),
  plus a shared-master vectors test and a meta-verification test.

### Fixed

- urql `requestPolicy` is now forwarded, so a caller-supplied policy actually
  takes effect (previously silently ignored, yielding stale reads).
- Subscriptions: wonka v3 requires `pipe(..., subscribe(h))` (F-22).

## [0.8.0] — 2026-06-05

Published to npm; no corresponding git tag exists in this repository.

### Changed

- **BREAKING:** `generateSecret` now outputs the canonical 2048-hex secret
  (previously 1024). The 1024 output was a prefix of the 2048 one, so derived
  bundle hashes change for callers that relied on the old length.

### Added

- Patent vector asserting the WOTS+ OTS address under the two-pass protocol
  derivation.

## [0.7.8] — 2026-06-03

Published to npm; no corresponding git tag exists in this repository.

### Fixed

- Policy ContinuID signing (F-3): the R-atom is signed from the established
  source wallet instead of a freshly created one, so policy molecules pass
  ContinuID validation.

### Added

- `setSocketUri`.
- DataBraid embedding-status observability.

## Earlier releases

`0.7.7` and earlier predate this project's conventional-commit discipline; their
commit messages do not support accurate reconstruction. See the git tag history
and the [npm version list](https://www.npmjs.com/package/@wishknish/knishio-client-js?activeTab=versions).

[Unreleased]: https://github.com/WishKnish/KnishIO-Client-JS/compare/v1.8.0...HEAD
[1.8.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.8.0
[1.7.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.7.1
[1.7.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.7.0
[1.6.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.6.0
[1.5.3]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.5.3
[1.5.2]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.5.2
[1.5.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.5.1
[1.5.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.5.0
[1.4.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.4.1
[1.4.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.4.0
[1.3.2]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.3.2
[1.3.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.3.1
[1.3.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.3.0
[1.2.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.2.1
[1.2.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.2.0
[1.1.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.1.0
[1.0.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v1.0.0
[0.9.4]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v0.9.4
[0.9.3]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v0.9.3
[0.9.2]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v0.9.2
[0.9.0]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/v0.9.0
[0.8.2]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/0.8.2
[0.8.1]: https://github.com/WishKnish/KnishIO-Client-JS/releases/tag/0.8.1
[0.8.0]: https://www.npmjs.com/package/@wishknish/knishio-client-js/v/0.8.0
[0.7.8]: https://www.npmjs.com/package/@wishknish/knishio-client-js/v/0.7.8

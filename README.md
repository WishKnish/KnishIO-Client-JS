<div style="text-align:center">
  <img src="https://raw.githubusercontent.com/WishKnish/KnishIO-Technical-Whitepaper/master/KnishIO-Logo.png" alt="Knish.IO: Post-Blockchain Platform" />
</div>
<div style="text-align:center">info@wishknish.com | https://wishknish.com</div>

# Knish.IO Javascript Client SDK

This is the official Javascript / NodeJS implementation of the Knish.IO client SDK. Its purpose is to expose class libraries for building and signing Knish.IO Molecules, composing Atoms, generating Wallets, and much more.

## Installation

The SDK needs Node.js 22.12 or newer.

The SDK can be installed via either of the following:

1. `yarn add @wishknish/knishio-client-js`

2. `npm install @wishknish/knishio-client-js --save`

(**Note:** For installations in a Vite-based environment, you will need to install the https://www.npmjs.com/package/vite-plugin-node-polyfills plugin to ensure compatibility with Node.js libraries.)

### kcore acceleration (Node.js)

`@wishknish/knishio-kcore` (the Node binding of the shared KnishIO Crypto Core) is an optional dependency, so `npm install` brings it in wherever it installs. The SDK then uses it for the WOTS+ chain and address hashing behind wallet creation, `Molecule.sign` and `CheckMolecule.ots`, and for ML-KEM-1024/768 key generation, encapsulation and decapsulation. Where it is not installed (`--omit=optional`, an unsupported platform) and in browsers, the pure-JavaScript code runs as before and produces identical signatures and addresses. Loading needs `process.getBuiltinModule` (Node.js ≥ 20.16 or ≥ 22.3).

| Variable | Values | Effect |
|---|---|---|
| `KNISHIO_KCORE` | `auto` (default), `off`, `require` | `off` never loads kcore; `require` throws `KcoreUnavailable` from every call when kcore cannot be loaded |
| `KNISHIO_KCORE_MODULE` | module specifier or absolute directory | Loads kcore from there instead of `@wishknish/knishio-kcore` |

Both are read on first use. `available()` and `backend()` (`'napi'`, `'wasm'` or `null`) from `@wishknish/knishio-client-js/src/libraries/kcore.js` report what loaded.

### ML-DSA-87 (FIPS 204), experimental

`mldsa87PublicKeyFromSeed`, `mldsa87Sign`, `mldsa87SignDeterministic`, `mldsa87Verify` (package exports) provide ML-DSA-87: a public key from a 32-byte seed, hedged signing (`mldsa87Sign`, the default), the FIPS 204 deterministic variant (`mldsa87SignDeterministic`, for reproducible signatures; FIPS 204 prefers hedged signing where side channels matter) and verification (`mldsa87Verify`), each with an optional context string of up to 255 bytes. `wallet.getMlDsaPublicKey()` and `wallet.signMlDsa(message)` use a key derived from the wallet.

This is a library-level primitive. Molecules are still signed with WOTS+; nothing on the ledger uses ML-DSA, and the wallet key derivation may change before it does.

Backend: `@noble/post-quantum`; a loaded kcore 0.3.0+ binding takes over. Specification and test vectors: `docs/ML_DSA_SPECIFICATION.md` and `sdks/shared-test-results/mldsa-vectors.json` in the KnishIOClientSDK repository.

### Thread safety

SDK calls, kcore included, run synchronously on the calling thread; kcore starts no threads of its own. For multi-core throughput, spread independent work (signing or verifying many molecules) across `worker_threads` or several processes. Each isolate loads kcore independently, and loading it in many workers at once is safe. Let only one worker or process sign for an identity: they do not know what the others have signed (see [Writes](#writes-order-cancellation-and-unknown-outcomes)).

## Basic Usage

The purpose of the Knish.IO SDK is to expose various ledger functions to new or existing applications.

There are two ways to take advantage of these functions:

1. The easy way: use the `KnishIOClient` wrapper class

2. The granular way: build `Atom` and `Molecule` instances and broadcast GraphQL messages yourself

This document will explain both ways.

## The Easy Way: KnishIOClient Wrapper

1. Include the wrapper class in your application code:
   ```javascript
   import { KnishIOClient } from '@wishknish/knishio-client-js'
   ```

2. Instantiate the class with your node URI:
   ```javascript
   const client = new KnishIOClient({
     uri: myNodeURI,
     cellSlug: myCellSlug,
     serverSdkVersion: 3, // Optional, defaults to 3
     logging: false // Optional, enables logging
   });
   ```

3. Request authorization token from the node:
   ```javascript
   await client.requestAuthToken({
     seed: 'myTopSecretCode',
     encrypt: true // Optional, enables encryption
   });
   ```

   (**Note:** The `seed` parameter can be a salted combination of username + password, a biometric hash, an existing user identifier from an external authentication process, for example)

   If the validator names a ContinuID wallet that your secret does not derive, the login throws a
   `WalletCredentialException` and sends nothing. Check that the secret and the node belong together:
   such a session could not write anyway.

4. Begin using `client` to trigger commands described below...

### KnishIOClient Methods

- Query metadata for a **Wallet Bundle**. Omit the `bundle` parameter to query your own Wallet Bundle:
  ```javascript
  const result = await client.queryBundle({
    bundle: 'c47e20f99df190e418f0cc5ddfa2791e9ccc4eb297cfa21bd317dc0f98313b1d',
  });

  console.log(result); // Raw Metadata
  ```

- Query metadata for a **Meta Asset**:

  ```javascript
  const result = await client.queryMeta({
    metaType: 'Vehicle',
    metaId: null, // Meta ID
    key: 'LicensePlate',
    value: '1H17P',
    latest: true, // Limit meta values to latest per key
    throughAtom: true // Optional, query through Atom (default: true)
  });

  console.log(result); // Raw Metadata
  ```

- Writing new metadata for a **Meta Asset**:

  ```javascript
  const result = await client.createMeta({
    metaType: 'Pokemon',
    metaId: 'Charizard',
    meta: {
      type: 'fire',
      weaknesses: [
        'rock',
        'water',
        'electric'
      ],
      immunities: [
        'ground',
      ],
      hp: 78,
      attack: 84,
    },
    policy: {} // Optional policy object
  });

  if (result.success()) {
    // Do things!
  }

  console.log(result.data()); // Raw response
  ```

- Query Wallets associated with a Wallet Bundle:

  ```javascript
  const result = await client.queryWallets({
    bundle: 'c47e20f99df190e418f0cc5ddfa2791e9ccc4eb297cfa21bd317dc0f98313b1d',
    token: 'FOO', // Optional, filter by token
    unspent: true // Optional, limit results to unspent wallets
  });

  console.log(result); // Raw response
  ```

- Declaring new **Wallets**:

  (**Note:** If Tokens are sent to undeclared Wallets, **Shadow Wallets** will be used (placeholder
  Wallets that can receive, but cannot send) to store tokens until they are claimed.)

  ```javascript
  const result = await client.createWallet({
    token: 'FOO' // Token Slug for the wallet we are declaring
  });

  if (result.success()) {
    // Do things!
  }

  console.log(result.data()); // Raw response
  ```

- Issuing new **Tokens**:

  ```javascript
  const result = await client.createToken({
    token: 'CRZY', // Token slug (ticker symbol)
    amount: '100000000', // Initial amount to issue
    meta: {
      name: 'CrazyCoin', // Public name for the token
      fungibility: 'fungible', // Fungibility style (fungible / nonfungible / stackable)
      supply: 'limited', // Supply style (limited / replenishable)
      decimals: '2' // Decimal places
    },
    units: [], // Optional, for stackable tokens
    batchId: null // Optional, for stackable tokens
  });

  if (result.success()) {
    // Do things!
  }

  console.log(result.data()); // Raw response
  ```

- Transferring **Tokens** to other users:

  ```javascript
  const result = await client.transferToken({
    bundleHash: '7bf38257401eb3b0f20cabf5e6cf3f14c76760386473b220d95fa1c38642b61d', // Recipient's bundle hash
    token: 'CRZY', // Token slug
    amount: '100',
    units: [], // Optional, for stackable tokens
    batchId: null // Optional, for stackable tokens
  });

  if (result.success()) {
    // Do things!
  }

  console.log(result.data()); // Raw response
  ```

- Creating a new **Rule**:

  ```javascript
  const result = await client.createRule({
    metaType: 'MyMetaType',
    metaId: 'MyMetaId',
    rule: [
      // Rule definition
    ],
    policy: {} // Optional policy object
  });

  if (result.success()) {
    // Do things!
  }

  console.log(result.data()); // Raw response
  ```

- Querying **Atoms**:

  ```javascript
  const result = await client.queryAtom({
    molecularHash: 'hash',
    bundleHash: 'bundle',
    isotope: 'V',
    tokenSlug: 'CRZY',
    latest: true,
    queryArgs: {
      limit: 15,
      offset: 1
    }
  });

  console.log(result.data()); // Raw response
  ```

- Working with **Buffer Tokens**:

  ```javascript
  // Deposit to buffer
  const depositResult = await client.depositBufferToken({
    tokenSlug: 'CRZY',
    amount: 100,
    tradeRates: {
      'OTHER_TOKEN': 0.5
    }
  });

  // Withdraw from buffer
  const withdrawResult = await client.withdrawBufferToken({
    tokenSlug: 'CRZY',
    amount: 50
  });

  console.log(depositResult.data(), withdrawResult.data()); // Raw responses
  ```

- Getting client fingerprint:

  ```javascript
  const fingerprint = await client.getFingerprint();
  console.log(fingerprint);

  const fingerprintData = await client.getFingerprintData();
  console.log(fingerprintData);
  ```

### DataBraid: Embedding Status (Observability)

When the validator has DataBraid embeddings enabled (`EMBEDDING_ENABLED=true`), the SDK can query the embedding state of meta assets. This allows apps to render UI indicators such as spinner badges for in-progress embeddings or completion checkmarks.

The SDK automatically detects whether the connected server supports this feature. If it does not, `queryEmbeddingStatus()` returns `null` instead of throwing an error.

- Query embedding status for a **single Meta Asset**:

  ```javascript
  const response = await client.queryEmbeddingStatus({
    metaType: 'Vehicle',
    metaId: 'VIN-12345'
  });

  if (response) {
    const items = response.payload();
    // items[0] = {
    //   metaType: 'Vehicle',
    //   metaId: 'VIN-12345',
    //   state: 'COMPLETE',     // 'PENDING' | 'STALE' | 'COMPLETE'
    //   totalMetas: 5,         // Total meta rows for this instance
    //   embeddedCount: 5,      // Rows with embeddings
    //   embeddedAt: 1713100800, // Unix timestamp of last embedding
    //   model: 'nomic-embed-text-v1.5'
    // }
  } else {
    // Server does not support embedding status
  }
  ```

- **Bulk** embedding status for multiple assets in a single request:

  ```javascript
  const response = await client.queryEmbeddingStatus({
    instances: [
      { metaType: 'Vehicle', metaId: 'VIN-12345' },
      { metaType: 'Vehicle', metaId: 'VIN-67890' },
      { metaType: 'Profile', metaId: 'user_42' }
    ]
  });

  if (response) {
    const items = response.payload();
    // items.length === 3, one per input, in the same order
    for (const item of items) {
      console.log(`${item.metaType}:${item.metaId} → ${item.state}`);
    }
  }
  ```

- **Capability detection** — check if the server supports a query field before calling it:

  ```javascript
  const supported = await client.hasQueryField('embeddingStatus');
  // true if the server's GraphQL schema includes the field, false otherwise
  // Result is cached per URI — no repeated network round-trips
  ```

  **Embedding States:**
  | State | Meaning | Suggested UI |
  |-------|---------|-------------|
  | `PENDING` | No embeddings generated yet | Spinner / gray badge |
  | `STALE` | Embeddings exist but model has changed | Refresh indicator |
  | `COMPLETE` | All meta rows have current-model embeddings | Green checkmark |

## Advanced Usage: Working with Molecules

For more granular control, you can work directly with Molecules:

- Create a new Molecule:
  ```javascript
  const molecule = await client.createMolecule();
  ```

- Create a custom Mutation:
  ```javascript
  const mutation = await client.createMoleculeMutation({
    mutationClass: MyCustomMutationClass
  });
  ```

- Sign and check a Molecule:
  ```javascript
  molecule.sign();
  if (!molecule.check()) {
    // Handle error
  }
  ```

- Execute a custom Query or Mutation:
  ```javascript
  const result = await client.executeQuery(myQueryOrMutation, variables);
  ```

- Build, sign and send a custom Molecule while other writes may be running. Everything inside
  `runExclusive` happens without another write of the same identity in between; `await` each step,
  and use `session` rather than `client`:
  ```javascript
  const response = await client.runExclusive(async session => {
    const molecule = await session.createMolecule();
    molecule.initMeta({ metaType: 'Pokemon', metaId: 'Charizard', meta: { type: 'fire' } });
    molecule.sign();
    const mutation = await session.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule
    });
    return session.executeQuery(mutation);
  });
  ```

## Writes: Order, Cancellation and Unknown Outcomes

Each identity signs its molecules one after another, because every molecule continues from the
wallet the previous one registered. The client takes care of this for all calls in one process;
several processes writing for the same identity need to coordinate themselves.

Methods that write accept a `signal`. Aborting it before the molecule is signed cancels the call.
Once the molecule was sent, its fate is up to the validator.

A signed molecule is sent exactly once. If no verdict comes back, the call throws an
`UnknownOutcomeException`: the write may or may not be on the ledger. Do not simply repeat it.

```javascript
import { UnknownOutcomeException } from '@wishknish/knishio-client-js'

try {
  await client.createMeta({ metaType: 'Pokemon', metaId: 'Charizard', meta: { type: 'fire' } })
} catch (error) {
  if (!(error instanceof UnknownOutcomeException)) throw error

  // Contains a recovery secret: store it like a credential, and never log it
  const { handle } = error
  const { status, reason } = await client.resolveOutcome(handle)
  // 'accepted' or 'rejected': decided, carry on. Writing goes on from the validator's new head
  // 'pending': ask again later
  // 'unknown': no answer, which is not a rejection. client.resubmit(handle) sends the same molecule again
}
```

`resolveOutcome` needs no session, so it also works when a login got lost. As long as the outcome of a
login is unknown, no client in this process logs that identity in by itself. Resolve the login; calling
`requestAuthToken` yourself also works, but the lost login stops the next automatic one until it is
resolved.

A signing key works once. The clients in one process share a record of every position they signed at,
which lasts as long as the process. None of them signs another molecule at a recorded position, however
that is spelled (upper case or leading zeros give the same key), and whether
the first was accepted, lost, rejected, refused with an HTTP 4xx or never sent. Changing the node, the
cell or the identity does not clear the record, and a node that names an outdated ContinuID wallet
changes nothing either. If an earlier molecule may still need you, writes and logins throw an
`UnknownOutcomeException` for it, whose `outcome` is `'unknown'`, `'rejected'`, `'refused'` or
`'unsent'`; if it was accepted, they throw an `InvalidResponseException`. Writing goes on as soon as the
validator names a new wallet.

After a rejection the validator normally names a new wallet by itself. If it does not, and the reason
was temporary (the validator was catching up, had stopped storing, or the cell was inactive), send the
same molecule again with `client.resubmit(response.handle())`. Otherwise this process cannot use the
position again. For a rejected login the handle is on the `AuthorizationRejectedException`.

A molecule that was refused with an HTTP 4xx (a rate limit or an ended session, for example), or that
was signed but could not be sent (the node is unreachable, or you cancelled the call at that moment),
throws an ordinary exception that has a `handle` too. Send that same molecule with
`client.resubmit(error.handle)` once the node can take it: a changed one cannot take its place. Without
a `handle`, nothing was signed and you can simply try again.

**What the record does not cover.** It is in memory and belongs to one process, and within that to one
thread: other processes, `worker_threads` and browser tabs have their own, and a restart begins with an
empty one. Store the handle of an unfinished molecule, and after a restart pass it to `resolveOutcome`
or `resubmit` before writing or logging in: it counts from that moment. The client learns of a molecule
you signed without it, for example with `new Molecule().sign()`, only when you send that molecule
through the client.

`resubmit` also works after the session has expired or the program was restarted: call `setSecret`,
and `switchEncryption(true)` if the session was encrypted. The client then signs in just for this one
call. If the validator has ended a session the client still believed in, a write or the first
`resubmit` fails with HTTP 401; call `resubmit` again.

The recovery secret is only sent over https, to the local machine or inside an encrypted session.

## The Hard Way: DIY Everything

This method involves individually building Atoms and Molecules, triggering the signature and validation processes, and communicating the resulting signed Molecule mutation or Query to a Knish.IO node via your favorite GraphQL client.

1. Include the relevant classes in your application code:
    ```javascript
    import { Molecule, Wallet, Atom } from '@wishknish/knishio-client-js'
    ```

2. Generate a 2048-symbol hexadecimal secret, either randomly, or via hashing login + password + salt, OAuth secret ID, biometric ID, or any other static value.

3. (optional) Initialize a signing wallet with:
   ```javascript
   const wallet = new Wallet({
     secret: mySecret,
     token: tokenSlug,
     position: myCustomPosition, // (optional) instantiate specific wallet instance vs. random
     characters: myCharacterSet // (optional) override the character set used by the wallet
   })
   ```

   **WARNING 1:** If ContinuID is enabled on the node, you will need to use a specific wallet, and therefore will first need to query the node to retrieve the `position` for that wallet.

   **WARNING 2:** The Knish.IO protocol mandates that all C and M transactions be signed with a `USER` token wallet.

4. Build your molecule with:
   ```javascript
   const molecule = new Molecule({
     secret: mySecret,
     sourceWallet: mySourceWallet, // (optional) wallet for signing
     remainderWallet: myRemainderWallet, // (optional) wallet to receive remainder tokens
     cellSlug: myCellSlug, // (optional) used to point a transaction to a specific branch of the ledger
     version: 4 // (optional) specify the molecule version
   });
   ```

5. Either use one of the shortcut methods provided by the `Molecule` class (which will build `Atom` instances for you), or create `Atom` instances yourself.

   DIY example:
    ```javascript
    // This example records a new Wallet on the ledger

    // Define metadata for our new wallet
    const newWalletMeta = {
      address: newWallet.address,
      token: newWallet.token,
      bundle: newWallet.bundle,
      position: newWallet.position,
      batchId: newWallet.batchId,
    }

    // Build the C isotope atom
    const walletCreationAtom = new Atom({
      position: sourceWallet.position,
      walletAddress: sourceWallet.address,
      isotope: 'C',
      token: sourceWallet.token,
      metaType: 'wallet',
      metaId: newWallet.address,
      meta: newWalletMeta,
      index: molecule.generateIndex()
    })

    // Add the atom to our molecule
    molecule.addAtom(walletCreationAtom)

    // Adding a ContinuID / remainder atom
    molecule.addContinuIdAtom();
    ```

   Molecule shortcut method example:
    ```javascript
    // This example commits metadata to some Meta Asset

    // Defining our metadata
    const metadata = {
      foo: 'Foo',
      bar: 'Bar'
    }

    molecule.initMeta({
      meta: metadata,
      metaType: 'MyMetaType',
      metaId: 'MetaId123',
      policy: {} // Optional policy object
    });
    ```

6. Sign the molecule with the stored user secret:
    ```javascript
    molecule.sign()
    ```

7. Make sure everything checks out by verifying the molecule:
    ```javascript
    try {
      molecule.check();
      // If we're validating a V isotope transaction,
      // add the source wallet as a parameter
      molecule.check(sourceWallet);
    } catch (error) {
      console.error('Molecule check failed:', error);
      // Handle the error
    }
    ```

8. Broadcast the molecule to a Knish.IO node:
    ```javascript
    // Build our query object using the KnishIOClient wrapper
    const mutation = await client.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule: molecule
    });

    // Send the query to the node and get a response
    const response = await client.executeQuery(mutation);
    ```

9. Inspect the response...
    ```javascript
    // For basic queries, we look at the data property:
    console.log(response.data())

    // For mutations, check if the molecule was accepted by the ledger:
    console.log(response.success())

    // We can also check the reason for rejection
    console.log(response.reason())

    // Some queries may also produce a payload, with additional data:
    console.log(response.payload())
    ```

   Payloads are provided by responses to the following queries:
    1. `QueryBalance` and `QueryContinuId` -> returns a `Wallet` instance
    2. `QueryWalletList` -> returns a list of `Wallet` instances
    3. `MutationProposeMolecule`, `MutationRequestAuthorization`, `MutationCreateIdentifier`, `MutationLinkIdentifier`, `MutationClaimShadowWallet`, `MutationCreateToken`, `MutationRequestTokens`, and `MutationTransferTokens` -> returns molecule metadata
    4. `QueryEmbeddingStatus` -> returns an array of `{ metaType, metaId, state, totalMetas, embeddedCount, embeddedAt, model }` objects

## Network Freshness

`KnishIOClient` runs on [urql](https://urql.dev), which caches GraphQL responses
(`cache-first` by default). For a **long-lived server/sync client**, pass
`defaultRequestPolicy: 'network-only'` so reads always reflect current ledger
state (e.g. a meta created *after* the client started). Browser/SPA clients
should keep the default `cache-first`.

```js
const client = new KnishIOClient({
  uri: 'https://your-node/graphql',
  cellSlug: 'YOURCELL',
  defaultRequestPolicy: 'network-only' // server/long-lived: always-fresh reads
})

// Per call:  client.queryMeta({ metaType: 'Foo', requestPolicy: 'network-only' })
// Toggle:    client.setDefaultRequestPolicy('network-only')
// Inspect:   client.getDefaultRequestPolicy()
```

Precedence: a query's own context (e.g. ContinuID's `network-only`, which always
wins) > per-call `requestPolicy` > client `defaultRequestPolicy` > urql default.

## Secret storage

Master secrets are stored at rest in the cross-SDK AES-256-GCM envelope (PBKDF2-HMAC-SHA256 ×100000, camelCase metadata; frozen in `sdks/shared-test-results/cross-platform-test-vectors.json`). Every SDK decrypts every other SDK's envelope.

| Provider | `providerType` | Custody (`hardwareBacked`) | Where the key lives | Recovery passphrase |
|---|---|---|---|---|
| `MemorySecretStorageProvider` | `memory` | Software (`false`) | Process memory | Optional |
| `WebCryptoSecretStorageProvider` | `webcrypto-aes-gcm` | Software (`false`) | Any `IStorageBackend` (`MemoryStorageBackend`, `FileStorageBackend` [0o600 Node-only], `WebStorageBackend`) | Optional |
| `NonExtractableKeySecretStorageProvider` | `webcrypto-nonextractable` | Software (`false`) | Non-extractable `CryptoKey` in IndexedDB (not hardware) | Required unless `allowUnrecoverable` |
| `WebAuthnPrfSecretStorageProvider` | `webauthn-prf` | Software (`false`) — PRF secret is authenticator-bound but custody is unattested | Platform authenticator via WebAuthn PRF extension | Required unless `allowUnrecoverable` |

`hardwareBacked` is derived by the provider from the platform, never accepted from the caller; software providers always report `false`. A hardware provider refuses to store without a recovery passphrase unless `allowUnrecoverable` is set — the recovery envelope (`knishio:recovery:<bundleHash>`, `providerType: "webcrypto-aes-gcm"`) is *software* custody whose strength is bounded by that passphrase: enforce passphrase entropy or keep it on a second device.

## Getting Help

Knish.IO is under active development, and our team is ready to assist with integration questions. The best way to seek help is to stop by our [Telegram Support Channel](https://t.me/wishknish). You can also [send us a contact request](https://knish.io/contact) via our website.

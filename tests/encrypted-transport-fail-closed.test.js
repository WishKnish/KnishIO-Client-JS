/**
 * Encrypted transport must fail CLOSED (PQ-transport Phase E).
 *
 * An encryption-enabled client that has no authorized wallet or no validator ML-KEM public key
 * used to fall through to the plaintext body: `cipherFetch` gated encryption on
 * `wallet && serverPubkey && …`, and when that was false it simply POSTed the unencrypted
 * operation. The caller asked for an encrypted transport and silently got none — no error, no
 * log, confidential request on the wire.
 *
 * PHP (Libraries/Cipher.php) and Kotlin (httpClient/HttpClient.kt) already threw
 * `Authorized wallet missing.` / `Server public key missing.` in exactly this situation; these
 * tests pin the same behaviour for JS.
 *
 * The bypass set must keep working: the auth bootstrap (`__schema`, `ContinuId`, `AccessToken`,
 * U-isotope `ProposeMolecule`) cannot be encrypted, because the server pubkey is what it is
 * fetching. If those raised, an encrypted client could never authenticate at all.
 */
import { describe, test, expect, jest, afterEach } from '@jest/globals'
import UrqlClientWrapper from '../src/libraries/urql/UrqlClientWrapper'
import Wallet from '../src/Wallet'
import KnishIOClient from '../src/KnishIOClient'
import AuthToken from '../src/AuthToken'

const testUri = 'https://test.local/graphql'
const SECRET = 'a1b2c3d4e5f6'.repeat(8)
const BALANCE_QUERY = 'query B { Balance(token: "USER") { address } }'
const INTROSPECTION_QUERY = 'query { __schema { types { name } } }'

const originalFetch = globalThis.fetch

/** Records every fetch that reaches the network and answers with an empty GraphQL result. */
function recordingFetch () {
  const sent = []
  globalThis.fetch = jest.fn(async (input, init) => {
    sent.push({ url: String(input), body: init && init.body })
    return new Response(JSON.stringify({ data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  })
  return sent
}

/** Answers every fetch with the given raw body and status (a stand-in validator reply). */
function replyingFetch (body, status = 200) {
  globalThis.fetch = jest.fn(async () => new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json' }
  }))
}

/** A client that wraps every non-bootstrap operation in the CipherHash envelope. */
function keyedWrapper () {
  const wallet = new Wallet({ secret: SECRET, token: 'AUTH' })
  const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })
  wrapper.setAuthData({ token: 'T', pubkey: wallet.pubkey, wallet })
  return wrapper
}

/** urql surfaces a throwing fetch as a CombinedError networkError on the formatted response. */
function networkErrorMessage (response) {
  const error = response.errors && response.errors[0]
  return error && error.networkError ? error.networkError.message : (error && error.message)
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('an encryption-enabled client with no transport keys', () => {
  test('refuses to send a normal operation instead of downgrading to plaintext', async () => {
    const sent = recordingFetch()
    const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })

    const response = await wrapper.query({ query: BALANCE_QUERY, variables: {} })

    expect(networkErrorMessage(response)).toBe('Authorized wallet missing.')
    // The decisive assertion: nothing at all went on the wire.
    expect(sent).toHaveLength(0)
  })

  test('refuses when only the validator public key is missing', async () => {
    const sent = recordingFetch()
    const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })
    wrapper.setAuthData({ token: 'T', pubkey: null, wallet: new Wallet({ secret: SECRET, token: 'AUTH' }) })

    const response = await wrapper.query({ query: BALANCE_QUERY, variables: {} })

    expect(networkErrorMessage(response)).toBe('Server public key missing.')
    expect(sent).toHaveLength(0)
  })

  test('still sends a bypassed operation in plaintext, so the auth bootstrap works', async () => {
    const sent = recordingFetch()
    const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })

    const response = await wrapper.query({ query: INTROSPECTION_QUERY, variables: {} })

    expect(response.errors).toBeUndefined()
    expect(sent).toHaveLength(1)
    expect(String(sent[0].body)).toContain('__schema')
  })
})

describe('an encryption-enabled client WITH transport keys', () => {
  test('wraps the operation in the CipherHash envelope', async () => {
    const sent = recordingFetch()
    const wallet = new Wallet({ secret: SECRET, token: 'AUTH' })
    const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })
    wrapper.setAuthData({ token: 'T', pubkey: wallet.pubkey, wallet })

    await wrapper.query({ query: BALANCE_QUERY, variables: {} })

    expect(sent).toHaveLength(1)
    const body = JSON.parse(String(sent[0].body))
    expect(body.query).toContain('CipherHash')
    expect(typeof body.variables.Hash).toBe('string')
    expect(String(sent[0].body)).not.toContain('Balance')
  })
})

/**
 * A reply to a wrapped request is accepted only as a decryptable envelope or an errors-only reply
 * (the rule PHP Cipher.php and C client.c apply). Before this, any reply without an envelope was
 * handed to the caller as if it had come back encrypted, so whoever answered the request could
 * substitute plaintext data.
 */
describe('the reply to an encrypted request', () => {
  test('rejects a plaintext data reply to an encrypted request', async () => {
    replyingFetch(JSON.stringify({ data: { Balance: { address: 'x' } } }))

    const response = await keyedWrapper().query({ query: BALANCE_QUERY, variables: {} })

    expect(networkErrorMessage(response)).toBe('CipherHash: plaintext reply to an encrypted request')
    expect(response.data).toBeUndefined()
  })

  test('passes an errors-only reply through', async () => {
    replyingFetch(JSON.stringify({
      data: null,
      errors: [{ message: 'CipherHash: no envelope addressed to the validator' }]
    }))

    const response = await keyedWrapper().query({ query: BALANCE_QUERY, variables: {} })

    expect(response.errors[0].networkError).toBeUndefined()
    expect(response.errors[0].message).toContain('CipherHash: no envelope addressed to the validator')
  })

  test('rejects an envelope that does not decrypt', async () => {
    replyingFetch(JSON.stringify({ data: { CipherHash: { hash: '{}' } } }))

    const response = await keyedWrapper().query({ query: BALANCE_QUERY, variables: {} })

    expect(networkErrorMessage(response)).toBe('CipherHash: reply could not be decrypted')
    expect(response.data).toBeUndefined()
  })

  test('rejects a non-JSON 200 reply', async () => {
    replyingFetch('<html>not graphql</html>')

    const response = await keyedWrapper().query({ query: BALANCE_QUERY, variables: {} })

    expect(networkErrorMessage(response)).toBe('CipherHash: reply is not valid JSON')
  })
})

/**
 * A pinned validator key fingerprint (lowercase hex SHA-256 of the raw ML-KEM key) refuses a
 * sign-in whose validator key does not match it, before the key reaches the transport.
 */
describe('the validator key pin', () => {
  // 1,568 bytes of 0x01 and its fingerprint; 0x02 bytes give the wrong fingerprint
  const KEY = Buffer.alloc(1568, 0x01).toString('base64')
  const OTHER_KEY = Buffer.alloc(1568, 0x02).toString('base64')
  const FINGERPRINT = '2580b8f4d43523776340a2895a99bcb943f42f6aa46ff7d35692ac7b2113aa8a'
  const WRONG_FINGERPRINT = '804da2290fddcb44d163679b0f6f64eeff2b1fc47d44778075fbd3b4c85f178e'

  /** A client whose transport the test can inspect directly. */
  function pinnedClient (validatorKeyFingerprint) {
    const wrapper = new UrqlClientWrapper({ serverUri: testUri, encrypt: true })
    const client = new KnishIOClient({ uri: testUri, client: wrapper, validatorKeyFingerprint })
    return { client, wrapper }
  }

  const token = pubkey => AuthToken.create({ token: 'T', expiresAt: null, encrypt: true, pubkey }, null)

  test('(a) a matching pin stores the key', () => {
    const { client, wrapper } = pinnedClient(FINGERPRINT.toUpperCase())

    client.setAuthToken(token(KEY))

    expect(wrapper.getPubKey()).toBe(KEY)
    expect(client.getAuthToken().getPubkey()).toBe(KEY)
  })

  test('(b) a mismatch throws and leaves no key stored', () => {
    const { client, wrapper } = pinnedClient(WRONG_FINGERPRINT)

    expect(() => client.setAuthToken(token(KEY))).toThrow('Validator ML-KEM key does not match the pinned fingerprint')
    expect(wrapper.getPubKey()).toBeNull()
    expect(client.getAuthToken()).toBeUndefined()
  })

  test('(b) a key that is not strict base64 is a mismatch', () => {
    const { client, wrapper } = pinnedClient(FINGERPRINT)

    expect(() => client.setAuthToken(token(`${ KEY }\n`))).toThrow('Validator ML-KEM key does not match the pinned fingerprint')
    expect(wrapper.getPubKey()).toBeNull()
  })

  test('(c) no pin stores any key', () => {
    const { client, wrapper } = pinnedClient(null)

    client.setAuthToken(token(OTHER_KEY))

    expect(wrapper.getPubKey()).toBe(OTHER_KEY)
  })

  test('(d) a pin with an absent key throws', () => {
    const { client, wrapper } = pinnedClient(FINGERPRINT)

    expect(() => client.setAuthToken(token(null))).toThrow('Validator sent no ML-KEM key; a fingerprint is pinned')
    expect(wrapper.getPubKey()).toBeNull()
  })

  test('(e) a 63-character fingerprint throws at configuration', () => {
    expect(() => pinnedClient(FINGERPRINT.slice(1))).toThrow('validatorKeyFingerprint must be 64 hex characters')
  })
})

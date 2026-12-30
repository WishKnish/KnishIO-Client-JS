import {
  createClient,
  createRequest,
  subscriptionExchange,
  cacheExchange,
  fetchExchange
} from '@urql/core'
import { createClient as createWSClient } from 'graphql-ws'
import { pipe, filter, map, subscribe, take } from 'wonka'
import CodeException from '../../exception/CodeException.js'
import InvalidResponseException from '../../exception/InvalidResponseException.js'
import { followSignals } from '../abort.js'

// PQ-transport Phase E (cycle 163): the post-quantum CipherHash wrapper query. The validator
// intercepts the `CipherHash` op, decrypts `$Hash`, executes the inner request, and returns the
// encrypted response in `{ data: { CipherHash: { hash } } }`.
const CIPHER_HASH_QUERY = 'query ( $Hash: String! ) { CipherHash ( Hash: $Hash ) { hash } }'

/**
 * Light parse of a GraphQL request body's operation type + root field name, for the CipherHash
 * bypass decision (no full GraphQL parse needed). Operation type = the first query/mutation/
 * subscription keyword (default 'query' for an anonymous `{ ... }`); root field = the first
 * identifier inside the top-level selection set.
 */
function parseOperation (query) {
  const typeMatch = (query || '').match(/\b(query|mutation|subscription)\b/i)
  const type = typeMatch ? typeMatch[1].toLowerCase() : 'query'
  const braceIdx = (query || '').indexOf('{')
  const nameMatch = braceIdx >= 0 ? query.slice(braceIdx + 1).match(/[A-Za-z_][A-Za-z0-9_]*/) : null
  return { type, name: nameMatch ? nameMatch[0] : '' }
}

// Node.js error codes of a TLS connection that was never established: the certificate was refused,
// or the two sides did not agree on a protocol. Errors of an established one are not among them.
const TLS_NOT_ESTABLISHED = /^(ERR_TLS_|CERT_|CRL_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_CERT|HOSTNAME_MISMATCH|INVALID_CA|INVALID_PURPOSE|PATH_LENGTH_EXCEEDED|ERR_SSL_.*(VERSION|PROTOCOL|HANDSHAKE_FAILURE|PACKET_LENGTH_TOO_LONG))/

/**
 * Whether a fetch failed while connecting, before any byte of the request was sent. Only Node.js
 * says so; elsewhere, and whenever it is unclear, the answer is false.
 */
function failedToConnect (error) {
  const cause = error && error.cause
  if (!cause) {
    return false
  }
  // Several addresses were tried: every one of them must have failed to connect
  const failures = cause.errors && cause.errors.length ? cause.errors : [cause]
  return failures.every(({ syscall, code, message }) => ['connect', 'getaddrinfo'].includes(syscall) ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    TLS_NOT_ESTABLISHED.test(code) ||
    /before secure TLS connection was established/.test(message))
}

/**
 * Describes a non-2xx reply, with the validator's own error message when there is one
 */
function httpError (status, text) {
  let message
  try {
    message = JSON.parse(text).errors[0].message
  } catch (e) {
    // Not a GraphQL error reply: the status is all there is to report
  }
  return new InvalidResponseException(`HTTP ${ status }${ message ? `: ${ message }` : '' }`)
}

class UrqlClientWrapper {
  /**
   * @param {string} serverUri
   * @param {object|null} socket
   * @param {boolean} encrypt
   * @param {boolean} allowPlaintextSubscriptions
   * @param {number} requestTimeout - milliseconds after which an unanswered request is closed
   */
  constructor ({ serverUri, socket = null, encrypt = false, allowPlaintextSubscriptions = false, requestTimeout = 60000 }) {
    this.$__requestTimeout = requestTimeout
    // Called with the endpoint and the auth token when a validator answers 401 to that token
    this.onTokenRefused = null
    // Endpoint => its current auth token
    this.$__tokens = new Map()
    this.$__client = this.createUrqlClient({ serverUri, socket, encrypt })
    this.$__authToken = ''
    this.$__pubkey = null
    this.$__wallet = null
    this.serverUri = serverUri
    this.soketi = socket
    this.cipherLink = !!encrypt
    // Subscriptions travel over the socket unencrypted; while encryption is on they are refused
    // unless the caller opts in
    this.$__allowPlaintextSubscriptions = !!allowPlaintextSubscriptions
    this.$__subscriptionManager = new Map()
  }

  /**
   * A transport with the same settings but its own endpoint and session, so that what happens to
   * either one does not affect requests running on the other. It has no subscription socket.
   *
   * @param {string} serverUri
   * @param {{token: string, pubkey: string|null, wallet: Wallet|null}|null} authData
   * @param {boolean} encrypt
   * @return {UrqlClientWrapper}
   */
  fork ({ serverUri, authData = null, encrypt = false }) {
    const transport = Object.create(this)
    transport.serverUri = serverUri
    transport.$__tokens = new Map()
    transport.soketi = null
    transport.cipherLink = !!encrypt
    transport.setAuthData(authData || { token: '', pubkey: null, wallet: null })
    return transport
  }

  createUrqlClient ({ serverUri, socket, encrypt }) {
    const exchanges = [cacheExchange, fetchExchange]

    // Add subscription support if socket is configured
    if (socket && socket.socketUri) {
      // A socket connects again by itself, possibly after this client has moved to another
      // endpoint: it must keep sending the token of the endpoint it was opened for
      const wsClient = createWSClient({
        url: socket.socketUri,
        connectionParams: () => ({
          authToken: this.$__tokens.get(serverUri) || ''
        })
      })

      exchanges.push(subscriptionExchange({
        forwardSubscription: operation => ({
          subscribe: sink => {
            const disposable = wsClient.subscribe(operation, sink)
            return { unsubscribe: disposable }
          }
        })
      }))
    }

    return createClient({
      url: serverUri,
      exchanges,
      // urql 5 had no default and always POSTed; urql 6 defaults to 'within-url-limit', which
      // URL-encodes short queries and sends NO body. That would silently disable the CipherHash
      // envelope below — encryptRequest's `typeof body === 'string'` guard fails on a GET, so
      // the query would leave as plaintext URL parameters with no error. Pin POST explicitly.
      preferGetMethod: false,
      fetch: (input, init) => this.$__fetch(input, init, encrypt),
      fetchOptions: () => ({
        headers: {
          'X-Auth-Token': this.$__authToken
        }
      })
    })
  }

  /**
   * The `fetch` given to urql. urql overwrites the `signal` of its fetch options with its own
   * teardown signal, so the deadline and the caller's signal are joined with it here; aborting
   * closes the socket. A reply counts only with a 2xx status, whatever its body says. Redirects are
   * not followed: they would carry tokens and signed molecules to another host.
   *
   * `init.dispatch`, set by mutate(), carries the caller's signal in and reports back whether the
   * request was certainly not sent (`unsent`) and the HTTP status of the reply (`httpStatus`).
   */
  async $__fetch (input, { dispatch = {}, ...init }, encrypt) {
    const { signal, release } = followSignals([init.signal, dispatch.signal, AbortSignal.timeout(this.$__requestTimeout)])
    try {
      const { body, wallet } = encrypt ? await this.encryptRequest(init.body) : { body: init.body, wallet: null }
      signal.throwIfAborted()

      dispatch.unsent = false
      let response
      try {
        response = await fetch(input, { ...init, body, signal, redirect: 'manual' })
      } catch (error) {
        dispatch.unsent = !signal.aborted && failedToConnect(error)
        throw error
      }
      dispatch.httpStatus = response.status
      if (response.status === 401 && init.headers['x-auth-token']) {
        // Not serverUri: this transport may have moved on while the request was running
        this.onTokenRefused?.(input, init.headers['x-auth-token'])
      }

      let text = await response.text()
      if (wallet) {
        text = await this.decryptReply(text, wallet, response.ok)
      }
      if (!response.ok) {
        throw httpError(response.status, text)
      }
      return new Response(text, { status: response.status, statusText: response.statusText, headers: response.headers })
    } finally {
      release()
    }
  }

  /**
   * Whether an outgoing GraphQL request body should be wrapped in CipherHash. Bypass (plaintext):
   * introspection `__schema`, `ContinuId`, the `AccessToken` mutation, and the U-isotope
   * `ProposeMolecule` (auth bootstrap — the key exchange itself can't be encrypted). Mirrors the
   * Kotlin/validator bypass set.
   */
  shouldEncrypt (body) {
    let parsed
    try {
      parsed = JSON.parse(body)
    } catch (e) {
      return false
    }
    const { type, name } = parseOperation(parsed.query)
    if (type === 'query' && (name === '__schema' || name === 'ContinuId')) return false
    if (type === 'mutation' && name === 'AccessToken') return false
    if (type === 'mutation' && name === 'ProposeMolecule') {
      const isotope = parsed.variables && parsed.variables.molecule &&
        parsed.variables.molecule.atoms && parsed.variables.molecule.atoms[0] &&
        parsed.variables.molecule.atoms[0].isotope
      if (isotope === 'U') return false
    }
    return true
  }

  /**
   * Wraps a GraphQL request body in the ML-KEM CipherHash envelope (PQ-transport Phase E). Operates
   * on the raw POST body (mirrors Kotlin's encryptBody). Reads the CURRENT client wallet +
   * validator pubkey from auth.
   *
   * @param {*} body
   * @return {Promise<{body: *, wallet: Wallet|null}>} the body to send and the wallet that opens
   *   the reply, or null for a request that goes out in plaintext
   */
  async encryptRequest (body) {
    const wallet = this.getWallet()
    const serverPubkey = this.getPubKey()

    // Decide the bypass FIRST, then demand the keys: a bypassed operation (`__schema`,
    // `ContinuId`, `AccessToken`, U-isotope `ProposeMolecule`) must still go out in plaintext or
    // the auth bootstrap would deadlock encrypting to a server pubkey it has not learned yet.
    // Anything else on an encryption-enabled client fails closed rather than silently
    // downgrading to plaintext (matches PHP Cipher.php / Kotlin HttpClient).
    if (typeof body !== 'string' || !this.shouldEncrypt(body)) {
      return { body, wallet: null }
    }
    if (!wallet) {
      throw new CodeException('Authorized wallet missing.')
    }
    if (!serverPubkey) {
      throw new CodeException('Server public key missing.')
    }
    const hashVar = await wallet.encryptStringML(body, serverPubkey)
    return { body: JSON.stringify({ query: CIPHER_HASH_QUERY, variables: { Hash: hashVar } }), wallet }
  }

  /**
   * Decrypts a CipherHash reply back to the inner GraphQL response JSON. A reply to a wrapped
   * request is accepted only as a decryptable envelope or an errors-only reply (`data` absent,
   * null or empty), so a plaintext `data` payload cannot stand in for the encrypted one (matches
   * PHP Cipher.php / C client.c).
   *
   * @param {string} text
   * @param {Wallet} wallet
   * @param {boolean} ok - whether the HTTP status was 2xx
   * @return {Promise<string>}
   */
  async decryptReply (text, wallet, ok) {
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      if (ok) {
        throw new CodeException('CipherHash: reply is not valid JSON')
      }
      return text
    }
    const hash = parsed && parsed.data && parsed.data.CipherHash && parsed.data.CipherHash.hash
    if (typeof hash === 'string') {
      let map
      try {
        map = JSON.parse(hash)
      } catch (e) {
        throw new CodeException('CipherHash: reply could not be decrypted')
      }
      // Not wrapped: KNISHIO_KCORE=require with no loadable kcore must keep failing loudly.
      const decrypted = await wallet.decryptMyMessageML(map)
      if (decrypted == null) {
        throw new CodeException('CipherHash: reply could not be decrypted')
      }
      return decrypted
    }
    const data = parsed && parsed.data
    if (data == null || (typeof data === 'object' && Object.keys(data).length === 0)) {
      // Errors-only reply (e.g. the validator refused the envelope): pass through so its
      // `errors` stay visible.
      return text
    }
    throw new CodeException('CipherHash: plaintext reply to an encrypted request')
  }

  setAuthData ({ token, pubkey, wallet }) {
    this.$__authToken = token
    this.$__tokens.set(this.serverUri, token)
    this.$__pubkey = pubkey
    this.$__wallet = wallet

    // Recreate client with new auth data
    this.$__client = this.createUrqlClient({
      serverUri: this.serverUri,
      socket: this.soketi,
      encrypt: !!this.cipherLink
    })
  }

  /**
   * Waits for the result of an urql operation, or rejects with the abort reason. urql shares one
   * request between identical running queries, so cancelling only leaves it: urql closes the
   * request once nobody waits for it.
   */
  $__settle (source, signal) {
    if (!signal) {
      return source.toPromise()
    }
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason)
        return
      }
      const onAbort = () => {
        subscription.unsubscribe()
        reject(signal.reason)
      }
      signal.addEventListener('abort', onAbort, { once: true })
      const subscription = pipe(
        source,
        filter(result => !result.stale && !result.hasNext),
        take(1),
        subscribe(result => {
          signal.removeEventListener('abort', onAbort)
          resolve(result)
        })
      )
    })
  }

  /**
   * @param {object} context - `requestPolicy` for urql, and `fetchOptions.signal` to cancel
   */
  async query ({ query, variables, context = {} }) {
    const opts = context.requestPolicy ? { requestPolicy: context.requestPolicy } : undefined
    const source = this.$__client.query(query, variables || {}, opts)
    return this.formatResponse(await this.$__settle(source, context.fetchOptions?.signal))
  }

  /**
   * Sends a mutation exactly once: nothing here retries it.
   *
   * @param {object} context - as for query(), plus `extensions` for the request body and a
   *   `dispatch` object that reports whether the request was sent (see $__fetch)
   */
  async mutate ({ mutation, variables, context = {} }) {
    const signal = context.fetchOptions?.signal
    const dispatch = Object.assign(context.dispatch || {}, { signal, unsent: true })
    const opts = {
      ...(context.requestPolicy ? { requestPolicy: context.requestPolicy } : {}),
      // urql replaces, not merges, the client-level fetch options: the auth header is needed again
      fetchOptions: {
        headers: { 'X-Auth-Token': this.$__authToken },
        dispatch
      }
    }
    const source = context.extensions
      ? this.$__client.executeMutation(createRequest(mutation, variables || {}, context.extensions), opts)
      : this.$__client.mutation(mutation, variables || {}, opts)
    return this.formatResponse(await this.$__settle(source, signal))
  }

  subscribe (request, closure) {
    if (this.cipherLink && !this.$__allowPlaintextSubscriptions) {
      throw new CodeException('Subscriptions are not encrypted; refused while encryption is on (set allowPlaintextSubscriptions to allow)')
    }

    const { query, variables, operationName } = request

    // F-22 fix: wonka v3 — `subscribe` is a function applied via pipe, not a
    // method on the result. The pipe-with-subscribe expression returns the
    // subscription object directly (already shaped as `{ unsubscribe }`).
    const subscription = pipe(
      this.$__client.subscription(query, variables),
      map(result => {
        closure(this.formatResponse(result))
      }),
      subscribe(() => {})
    )

    // Streams may share an operation name, or have none: each is kept under a key of its own
    const key = Symbol(operationName)
    this.$__subscriptionManager.set(key, { operationName, subscription })

    return {
      unsubscribe: () => this.$__stopSubscription(key)
    }
  }

  $__stopSubscription (key) {
    const entry = this.$__subscriptionManager.get(key)
    if (entry) {
      this.$__subscriptionManager.delete(key)
      entry.subscription.unsubscribe()
    }
  }

  formatResponse (result) {
    // Match old Apollo response format
    return {
      data: result.data,
      errors: result.error ? [result.error] : undefined
    }
  }

  socketDisconnect () {
    if (this.soketi) {
      // Unsubscribe from all active subscriptions
      this.unsubscribeAll()
    }
  }

  /**
   * Stops every subscription started with this operation name
   *
   * @param {string} operationName
   */
  unsubscribe (operationName) {
    this.$__subscriptionManager.forEach((entry, key) => {
      if (entry.operationName === operationName) {
        this.$__stopSubscription(key)
      }
    })
  }

  unsubscribeAll () {
    this.$__subscriptionManager.forEach((entry, key) => this.$__stopSubscription(key))
  }

  unsubscribeFromChannel (operationName) {
    this.unsubscribe(operationName)
  }

  setEncryption (encrypt = false) {
    this.cipherLink = encrypt
    this.$__client = this.createUrqlClient({
      serverUri: this.serverUri,
      socket: this.soketi,
      encrypt
    })
  }

  getAuthToken () { return this.$__authToken }
  getPubKey () { return this.$__pubkey }
  getWallet () { return this.$__wallet }
  getServerUri () { return this.serverUri }
  getSocketUri () { return this.soketi ? this.soketi.socketUri : null }
  getUri () { return this.serverUri }

  setUri (uri) {
    this.serverUri = uri
    this.$__client = this.createUrqlClient({
      serverUri: uri,
      socket: this.soketi,
      encrypt: !!this.cipherLink
    })
  }

  setSocketUri ({ socketUri, appKey }) {
    this.soketi = { socketUri, appKey }
    this.$__client = this.createUrqlClient({
      serverUri: this.serverUri,
      socket: this.soketi,
      encrypt: !!this.cipherLink
    })
  }
}

export default UrqlClientWrapper

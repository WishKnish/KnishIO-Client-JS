/*
                               (
                              (/(
                              (//(
                              (///(
                             (/////(
                             (//////(                          )
                            (////////(                        (/)
                            (////////(                       (///)
                           (//////////(                      (////)
                           (//////////(                     (//////)
                          (////////////(                    (///////)
                         (/////////////(                   (/////////)
                        (//////////////(                  (///////////)
                        (///////////////(                (/////////////)
                       (////////////////(               (//////////////)
                      (((((((((((((((((((              (((((((((((((((
                     (((((((((((((((((((              ((((((((((((((
                     (((((((((((((((((((            ((((((((((((((
                    ((((((((((((((((((((           (((((((((((((
                    ((((((((((((((((((((          ((((((((((((
                    (((((((((((((((((((         ((((((((((((
                    (((((((((((((((((((        ((((((((((
                    ((((((((((((((((((/      (((((((((
                    ((((((((((((((((((     ((((((((
                    (((((((((((((((((    (((((((
                   ((((((((((((((((((  (((((
                   #################  ##
                   ################  #
                  ################# ##
                 %################  ###
                 ###############(   ####
                ###############      ####
               ###############       ######
              %#############(        (#######
             %#############           #########
            ############(              ##########
           ###########                  #############
          #########                      ##############
        %######

        Powered by Knish.IO: Connecting a Decentralized World

Please visit https://github.com/WishKnish/KnishIO-Client-JS for information.

License: https://github.com/WishKnish/KnishIO-Client-JS/blob/master/LICENSE
 */
import Dot from './libraries/Dot.js'
import MemorySecretStorageProvider from './storage/MemorySecretStorageProvider.js'
import Decimal from './libraries/Decimal.js'
import {
  generateBatchId,
  generateBundleHash,
  keyNumber,
  generateSecret
} from './libraries/crypto.js'
import { base64ToHex } from './libraries/strings.js'
import JsSHA from 'jssha'
import Molecule from './Molecule.js'
import Wallet from './Wallet.js'
import NegativeAmountException from './exception/NegativeAmountException.js'
import AuthToken from './AuthToken.js'
import QueryContinuId from './query/QueryContinuId.js'
import QueryWalletBundle from './query/QueryWalletBundle.js'
import QueryWalletList from './query/QueryWalletList.js'
import QueryBalance from './query/QueryBalance.js'
import QueryMetaType from './query/QueryMetaType.js'
import QueryBatch from './query/QueryBatch.js'
import QueryBatchHistory from './query/QueryBatchHistory.js'
import MutationRequestAuthorization from './mutation/MutationRequestAuthorization.js'
import MutationCreateToken from './mutation/MutationCreateToken.js'
import MutationRequestTokens from './mutation/MutationRequestTokens.js'
import MutationTransferTokens from './mutation/MutationTransferTokens.js'
import MutationProposeMolecule from './mutation/MutationProposeMolecule.js'
import MutationCreateIdentifier from './mutation/MutationCreateIdentifier.js'
import MutationClaimShadowWallet from './mutation/MutationClaimShadowWallet.js'
import MutationCreateMeta from './mutation/MutationCreateMeta.js'
import MutationPeering from './mutation/MutationPeering.js'
import MutationAppendRequest from './mutation/MutationAppendRequest.js'
import MutationLinkIdentifier from './mutation/MutationLinkIdentifier.js'
import MutationCreateWallet from './mutation/MutationCreateWallet.js'
import MutationRequestAuthorizationGuest from './mutation/MutationRequestAuthorizationGuest.js'
import TransferBalanceException from './exception/TransferBalanceException.js'
import CodeException from './exception/CodeException.js'
import UnauthenticatedException from './exception/UnauthenticatedException.js'
import WalletShadowException from './exception/WalletShadowException.js'
import WalletCredentialException from './exception/WalletCredentialException.js'
import StackableUnitDecimalsException from './exception/StackableUnitDecimalsException.js'
import StackableUnitAmountException from './exception/StackableUnitAmountException.js'
import TokenUnit from './TokenUnit.js'
import CreateMoleculeSubscribe from './subscribe/CreateMoleculeSubscribe.js'
import WalletStatusSubscribe from './subscribe/WalletStatusSubscribe.js'
import ActiveWalletSubscribe from './subscribe/ActiveWalletSubscribe.js'
import ActiveSessionSubscribe from './subscribe/ActiveSessionSubscribe.js'
import MutationActiveSession from './mutation/MutationActiveSession.js'
import QueryActiveSession from './query/QueryActiveSession.js'
import QueryToken from './query/QueryToken.js'
import BatchIdException from './exception/BatchIdException.js'
import AuthorizationRejectedException from './exception/AuthorizationRejectedException.js'
import InvalidResponseException from './exception/InvalidResponseException.js'
import MolecularHashMissingException from './exception/MolecularHashMissingException.js'
import UnknownOutcomeException from './exception/UnknownOutcomeException.js'
import QueryAtom from './query/QueryAtom.js'
import QueryPolicy from './query/QueryPolicy.js'
import QueryMetaTypeViaAtom from './query/QueryMetaTypeViaAtom.js'
import QueryMetaTypeViaMolecule from './query/QueryMetaTypeViaMolecule.js'
import QueryEmbeddingStatus from './query/QueryEmbeddingStatus.js'
import MutationCreateRule from './mutation/MutationCreateRule.js'
import MutationDepositBufferToken from './mutation/MutationDepositBufferToken.js'
import MutationWithdrawBufferToken from './mutation/MutationWithdrawBufferToken.js'
import { Thumbmark } from '@thumbmarkjs/thumbmarkjs'
import UrqlClientWrapper from './libraries/urql/UrqlClientWrapper.js'
import { AbortGroup, followSignals, untilAborted } from './libraries/abort.js'
import { inIdentityLane, lostLogins, openMolecules, recordMolecule, signedMolecule } from './libraries/identityLane.js'
import { generateRecoverySecret, isProtectedEndpoint } from './libraries/recovery.js'

// Standard base64 with canonical padding; the validator's ML-KEM key is decoded strictly
const STRICT_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

// Wallet positions and addresses, and recovery secrets
const HEX_64 = /^[0-9a-f]{64}$/i

const NO_SESSION = { token: '', pubkey: null, wallet: null }

/**
 * Whether two endpoints, http or ws, are on the same host and port
 */
function onSameHost (uri, other) {
  try {
    return new URL(uri).host === new URL(other).host
  } catch (e) {
    return false
  }
}

/**
 * Adds the handle of a signed molecule to the exception that kept it from being accepted. It is not
 * enumerable, so that printing the exception does not reveal the recovery secret.
 *
 * @param {Error|*} error
 * @param {object} handle
 * @param {AbortSignal|null} signal - its reason is the same object for everyone who follows it, so an
 *   exception of its own is made for it
 * @return {Error}
 */
function withHandle (error, handle, signal) {
  let own = error
  if (signal?.aborted && signal.reason === error) {
    own = new DOMException(String(error?.message ?? error), error?.name || 'AbortError')
    Object.defineProperty(own, 'cause', { value: error })
  }
  return Object.defineProperty(own, 'handle', { value: handle, configurable: true })
}

// Finishes a molecule the validator already admitted, if necessary, and reports its status. Needs
// no session: the recovery secret authorizes it.
const RECOVER_MOLECULE = `mutation( $molecularHash: String!, $recoverySecret: String! ) {
  RecoverMolecule( molecularHash: $molecularHash, recoverySecret: $recoverySecret ) { molecularHash status reason }
}`
const MOLECULE_STATUS = `query( $hash: String! ) {
  moleculeStatus( hash: $hash ) { molecularHash status reason }
}`

/**
 * Base client class providing a powerful but user-friendly wrapper
 * around complex Knish.IO ledger transactions.
 */
export default class KnishIOClient {
  /**
   * Class constructor
   *
   * @param {string} uri
   * @param {string|null} cellSlug
   * @param {object|null} socket
   * @param {UrqlClientWrapper|null} client
   * @param {number} serverSdkVersion
   * @param {boolean} logging
   * @param {number} mlKemParameterSet - 1024 (default) or 768
   * @param {number} otsVersion - OTS version of the keys this client creates: 2 (default) or 1
   * @param {string|null} validatorKeyFingerprint - lowercase hex SHA-256 of the validator's ML-KEM public key;
   *   when set, a sign-in whose validator key does not match it is refused
   * @param {boolean} allowPlaintextSubscriptions - allow (unencrypted) subscriptions while encryption is on
   * @param {number} requestTimeout - milliseconds after which an unanswered request is closed
   */
  constructor ({
    uri,
    cellSlug = null,
    client = null,
    socket = null,
    serverSdkVersion = 3,
    logging = false,
    defaultRequestPolicy = null,
    secretStorage = null,
    mlKemParameterSet = 1024,
    otsVersion = 2,
    validatorKeyFingerprint = null,
    allowPlaintextSubscriptions = false,
    requestTimeout = 60000
  }) {
    // Tells this client apart from others writing for the same identity
    this.$__writer = Symbol('KnishIOClient')

    this.initialize({
      uri,
      cellSlug,
      socket,
      client,
      serverSdkVersion,
      logging,
      defaultRequestPolicy,
      secretStorage,
      mlKemParameterSet,
      otsVersion,
      validatorKeyFingerprint,
      allowPlaintextSubscriptions,
      requestTimeout
    })
  }

  /**
   * Initializes a new Knish.IO client session
   *
   * @param {string|[]} uri
   * @param {string|null} cellSlug
   * @param {object|null} socket
   * @param {UrqlClientWrapper|null} client
   * @param {number} serverSdkVersion
   * @param {boolean} logging
   * @param {string|null} validatorKeyFingerprint
   * @param {boolean} allowPlaintextSubscriptions
   * @param {number} requestTimeout
   */
  initialize ({
    uri,
    cellSlug = null,
    socket = null,
    client = null,
    serverSdkVersion = 3,
    logging = false,
    defaultRequestPolicy = null,
    secretStorage = null,
    mlKemParameterSet = 1024,
    otsVersion = 2,
    validatorKeyFingerprint = null,
    allowPlaintextSubscriptions = false,
    requestTimeout = 60000
  }) {
    if (validatorKeyFingerprint != null && (typeof validatorKeyFingerprint !== 'string' || !/^[0-9a-fA-F]{64}$/.test(validatorKeyFingerprint))) {
      throw new CodeException('validatorKeyFingerprint must be 64 hex characters')
    }

    this.reset()

    this.$__secretStorage = secretStorage
    this.$__logging = logging
    // Client-level urql request policy applied to reads that omit a per-call
    // policy. A long-lived server/sync client set to 'network-only' never serves
    // a stale cache-first read; browser/SPA consumers leave this null (cache-first).
    this.$__defaultRequestPolicy = defaultRequestPolicy
    this.setMlKemParameterSet(mlKemParameterSet)
    this.setOtsVersion(otsVersion)
    this.$__validatorKeyFingerprint = validatorKeyFingerprint != null ? validatorKeyFingerprint.toLowerCase() : null
    this.abortControllers = new Map()

    this.setUri(uri)

    if (cellSlug) {
      this.setCellSlug(cellSlug)
    }

    for (const uriKey in this.$__uris) {
      const url = this.$__uris[uriKey]
      this.$__authTokenObjects[url] = null
    }

    this.log('info', `KnishIOClient::initialize() - Initializing new Knish.IO client session for SDK version ${ serverSdkVersion }...`)

    this.$__client = client || new UrqlClientWrapper({
      socket: {
        ...{
          socketUri: null,
          appKey: 'knishio'
        },
        ...socket || {}
      },
      serverUri: this.getRandomUri(),
      allowPlaintextSubscriptions,
      requestTimeout
    })
    this.$__client.onTokenRefused = (refusedUri, token) => this.$__forgetToken(refusedUri, token)

    this.$__serverSdkVersion = serverSdkVersion
  }

  /**
   * Get active ML-KEM parameter set (1024 default or 768 step-back)
   *
   * @return {number}
   */
  getMlKemParameterSet () {
    return this.$__mlKemParameterSet || 1024
  }

  /**
   * Set active ML-KEM parameter set (1024 default or 768 step-back)
   *
   * @param {number|string} parameterSet
   * @return {KnishIOClient}
   */
  setMlKemParameterSet (parameterSet) {
    const paramNum = Number(parameterSet)
    if (![1024, 768].includes(paramNum)) {
      throw new Error(`KnishIO: unsupported ML-KEM parameter set ${parameterSet}; expected 1024 or 768.`)
    }
    this.$__mlKemParameterSet = paramNum
    return this
  }

  /**
   * OTS version of the keys this client creates from its secret (2 default, or 1)
   *
   * @return {number}
   */
  getOtsVersion () {
    return this.$__otsVersion || 2
  }

  /**
   * Sets the OTS version of the keys this client creates from its secret. Wallets the ledger
   * returns keep the version their address was derived at.
   *
   * @param {number|string} otsVersion - 1 or 2
   * @return {KnishIOClient}
   */
  setOtsVersion (otsVersion) {
    this.$__otsVersion = Wallet.checkedOtsVersion(otsVersion)
    return this
  }

  /**
   * Sets the OTS version of one of this client's own wallets returned by the ledger, from the
   * address it was derived at; the client's version when the wallet has no position or address.
   *
   * @param {Wallet} wallet
   * @return {Wallet}
   */
  bindOwnWalletOtsVersion (wallet) {
    if (!wallet.position || !wallet.address) {
      return wallet.setOtsVersion(this.getOtsVersion())
    }
    const otsVersion = Wallet.detectOtsVersion({
      secret: this.getSecret(),
      token: wallet.token,
      position: wallet.position,
      address: wallet.address,
      preferred: this.getOtsVersion()
    })
    if (otsVersion === null) {
      throw new WalletCredentialException(`KnishIO: wallet ${ wallet.address } is not derived from this secret at position ${ wallet.position } under OTS version 1 or 2.`)
    }
    return wallet.setOtsVersion(otsVersion)
  }

  /**
   * Get random uri from specified this.$__uris
   *
   * @return {string}
   */
  getRandomUri () {
    const rand = Math.floor(Math.random() * (this.$__uris.length))
    return this.$__uris[rand]
  }

  /**
   *
   * @param encrypt
   * @return {boolean}
   */
  switchEncryption (encrypt) {
    if (this.$__encrypt === encrypt) {
      return false
    }
    this.log('info', `KnishIOClient::switchEncryption() - Forcing encryption ${ encrypt ? 'on' : 'off' } to match node...`)

    // Set encryption
    this.$__encrypt = encrypt
    this.$__client.setEncryption(encrypt)
    return true
  }

  /**
   * De-initializes the Knish.IO client session so that a new session can replace it
   */
  deinitialize () {
    this.log('info', 'KnishIOClient::deinitialize() - Clearing the Knish.IO client session...')
    this.reset()
  }

  /**
   * Subscribes the client to the node's broadcast socket
   *
   * @return {UrqlClientWrapper}
   */
  subscribe () {
    const socketUri = this.$__client.getSocketUri()
    if (!socketUri) {
      throw new CodeException('KnishIOClient::subscribe() - Socket client not initialized!')
    }
    // The socket authenticates with the token of the endpoint the client is on, so with several of
    // them it has to be the one on the socket's node
    const uri = this.$__uris.find(candidate => onSameHost(candidate, socketUri))
    return uri && uri !== this.getUri() ? this.$__connectTo(uri) : this.client()
  }

  /**
   * Gets the client's SDK version
   *
   * @return {number}
   */
  getServerSdkVersion () {
    return this.$__serverSdkVersion
  }

  /**
   * Returns the client-level default urql request policy (or null)
   *
   * @return {string|null}
   */
  getDefaultRequestPolicy () {
    return this.$__defaultRequestPolicy || null
  }

  /**
   * Sets the client-level default urql request policy applied to reads that
   * omit a per-call policy (e.g. 'network-only' for a long-lived server client)
   *
   * @param {string|null} policy - 'cache-first'|'cache-only'|'network-only'|'cache-and-network'|null
   */
  setDefaultRequestPolicy (policy) {
    this.$__defaultRequestPolicy = policy
  }

  /**
   * Reset common properties
   */
  reset () {
    this.$__secret = ''
    this.$__bundle = ''
    this.$__secretStorage = null
    this.remainderWallet = null
    this.lastMoleculeQuery = null
    this.$__authTokenObjects = {}
    this.$__authToken = undefined
    this.$__login = null
    this.$__capabilityCache = {}
    this.$__defaultRequestPolicy = null
    this.$__client?.setAuthData(NO_SESSION)
  }

  /**
   * Returns the currently defined Cell identifier for this session
   *
   * @return {string|null}
   */
  getCellSlug () {
    return this.$__cellSlug || null
  }

  /**
   * Sets the Cell identifier for this session
   *
   * @param {string} cellSlug
   */
  setCellSlug (cellSlug) {
    this.$__cellSlug = cellSlug
  }

  /**
   * Sets the endpoint URI for this session.
   *
   * Moving to another node also stops the subscriptions and drops the socket endpoint, so that the
   * old node does not get the new one's token. Call setSocketUri() to subscribe on the new node. A
   * socket on the host and port of a new endpoint is kept.
   *
   * @param {string|object} uri
   */
  setUri (uri) {
    const previous = this.$__uris || []
    this.$__uris = typeof uri === 'object' ? uri : [uri]

    // If client exists, update its URI with a random one from the new array
    if (this.$__client) {
      const socketUri = this.$__client.getSocketUri()
      const moved = this.$__uris.some(newUri => !previous.includes(newUri)) ||
        previous.some(oldUri => onSameHost(oldUri, socketUri))
      if (socketUri && moved && !this.$__uris.some(newUri => onSameHost(newUri, socketUri))) {
        this.$__client.unsubscribeAll()
        this.setSocketUri(null)
      }
      const randomUri = this.getRandomUri()
      this.$__client.setUri(randomUri)
      // A token is only ever sent to the endpoint that issued it
      this.$__applyAuthData(this.$__authTokenObjects[randomUri]?.getAuthData() || NO_SESSION)
    }
  }

  /**
   * Sets the WebSocket (subscription) endpoint for this session.
   *
   * `setUri()` only updates the HTTP endpoint, and drops the socket of a node the client has left.
   * This lets a caller re-point the socket when the endpoint changes (F-8a, E2E gauntlet
   * 2026-06-02).
   *
   * @param {string|null} socketUri
   */
  setSocketUri (socketUri) {
    if (this.$__client && typeof this.$__client.setSocketUri === 'function') {
      this.$__client.setSocketUri({ socketUri, appKey: 'knishio' })
    }
  }

  /**
   * Retrieves the endpoint URI for this session
   *
   * @return {string}
   */
  getUri () {
    return this.$__client.getUri()
  }

  /**
   * Whether a login of this client is running
   *
   * @return {boolean}
   */
  get $__authInProcess () {
    return !!this.$__login
  }

  /**
   * Returns the GraphQL client class session
   *
   * Without a session for the chosen endpoint this starts a login. executeQuery() waits for it.
   *
   * @return {UrqlClientWrapper}
   */
  client () {
    // A session keeps the endpoint it began with
    if (this.$__isSession || this.$__login?.bundle === this.$__bundle) {
      return this.$__client
    }

    return this.$__connectTo(this.getRandomUri())
  }

  /**
   * Points the GraphQL client at an endpoint, with the login the client has there or a new one
   *
   * @param {string} uri
   * @return {UrqlClientWrapper}
   */
  $__connectTo (uri) {
    this.$__client.setUri(uri)
    const authTokenObject = this.$__authTokenObjects[uri]
    this.$__applyAuthData(authTokenObject?.getAuthData() || NO_SESSION)

    // Not authorized - try to do it
    if (!authTokenObject && this.$__serverSdkVersion >= 3) {
      this.$__renewSession().catch(err => {
        this.log('warn', `KnishIOClient::client() - Background authorization failed: ${ err.message }`)
      })
    }
    return this.$__client
  }

  /**
   * Opens a private view of this client for one unit of work: it keeps the identity, cell, endpoint
   * and login this client has now, so the work is not affected when the client is switched to
   * another identity or endpoint while it waits or runs.
   *
   * @return {KnishIOClient}
   */
  $__openSession () {
    const session = Object.create(this)
    session.$__isSession = true
    session.$__origin = this
    session.$__secret = this.$__secret
    session.$__bundle = this.$__bundle
    session.$__secretStorage = this.$__secretStorage
    session.$__cellSlug = this.$__cellSlug
    session.$__encrypt = this.$__encrypt
    session.$__authTokenObjects = this.$__authTokenObjects
    session.$__useCipher = this.$__client.cipherLink
    session.$__signal = null
    // Not enumerable: it holds a recovery secret, which printing the session must not show
    Object.defineProperty(session, '$__lastSigned', { value: null, writable: true })
    return session
  }

  /**
   * Whether the client this session was opened from still serves the same identity
   *
   * @return {boolean}
   */
  $__isCurrent () {
    return this.$__origin.$__bundle === this.$__bundle &&
      this.$__origin.$__authTokenObjects === this.$__authTokenObjects
  }

  /**
   * Gives the session its own transport, and the state the work before it left behind
   *
   * @param {string} uri
   * @param {boolean} continued - whether this client was also the last to write for the identity
   */
  $__beginSession (uri, continued = false) {
    const origin = this.$__origin
    const current = this.$__isCurrent()
    if (current) {
      this.$__encrypt = origin.$__encrypt
      this.$__useCipher = origin.$__client.cipherLink
    }
    this.lastMoleculeQuery = current && continued ? origin.lastMoleculeQuery : null
    this.remainderWallet = current ? origin.remainderWallet : null
    this.$__client = this.$__transportTo(uri, this.$__liveToken(uri))
    this.$__client.onTokenRefused = (refusedUri, token) => this.$__forgetToken(refusedUri, token)
  }

  /**
   * Hands the state the next molecule continues from back to the client
   */
  $__endSession () {
    if (this.$__isCurrent()) {
      this.$__origin.lastMoleculeQuery = this.lastMoleculeQuery
      this.$__origin.remainderWallet = this.remainderWallet
    }
  }

  /**
   * A transport of its own to an endpoint, authorized with the given token if there is one
   *
   * @param {string} uri
   * @param {AuthToken|null} authToken
   * @param {boolean} encrypt
   * @return {UrqlClientWrapper}
   */
  $__transportTo (uri, authToken, encrypt = this.$__isSession ? this.$__useCipher : this.$__client.cipherLink) {
    return this.$__client.fork({ serverUri: uri, authData: authToken?.getAuthData(), encrypt })
  }

  /**
   * Returns the stored auth token of an endpoint unless it is expired
   *
   * @param {string} uri
   * @return {AuthToken|null}
   */
  $__liveToken (uri) {
    const authToken = this.$__authTokenObjects[uri]
    return authToken && !authToken.isExpired() ? authToken : null
  }

  /**
   * Drops a token the validator no longer recognizes, whatever its expiry says, so that the next
   * operation logs in again. The refused request itself is not repeated.
   *
   * @param {string} uri
   * @param {string} token
   */
  $__forgetToken (uri, token) {
    if (this.$__authTokenObjects[uri]?.getToken() === token) {
      delete this.$__authTokenObjects[uri]
    }
    const client = this.$__origin || this
    if (client.$__authToken?.getToken() === token) {
      client.$__authToken = undefined
    }
  }

  /**
   * Runs several operations as the only signer of this client's identity.
   *
   * Every method of this client that signs a molecule already runs this way on its own. Use this
   * to build, sign and send custom molecules: `work` receives a view of this client on which each
   * operation must be awaited before the next one starts. Calling a signing method of the original
   * client from inside `work` and waiting for it never finishes.
   *
   * @param {function(KnishIOClient): Promise} work
   * @param {object} options
   * @param {AbortSignal|null} options.signal - aborting it before a molecule is signed cancels the work
   * @return {Promise<*>} what `work` returns
   */
  async runExclusive (work, { signal = null } = {}) {
    return this.$__isSession ? work(this) : this.$__own(work, { signal, isCustom: true })
  }

  /**
   * Opens a session, waits until it is the only one signing for its identity and runs the work
   *
   * @param {function(KnishIOClient): Promise} work
   * @param {string|null} bundle - the signing identity, when it is not this client's
   * @param {AbortSignal|null} signal
   * @param {boolean} isLogin - stay on the current endpoint instead of choosing one
   * @param {string|null} uri - use this endpoint
   * @param {boolean} isCustom - the work sends molecules this client did not build. The next write
   *   then reads the ContinuID head instead of relying on them.
   * @return {Promise<*>}
   */
  async $__own (work, { bundle = null, signal = null, isLogin = false, uri = null, isCustom = false } = {}) {
    const session = this.$__openSession()
    session.$__isCustom = isCustom
    const cancelled = new AbortController()
    const operation = Symbol('operation')
    const followed = followSignals([signal, cancelled.signal])
    session.$__signal = followed.signal
    this.abortControllers.set(operation, cancelled)

    try {
      return await inIdentityLane(bundle || this.getBundle(), this.$__writer, followed.signal, async continued => {
        session.$__beginSession(uri || (isLogin ? this.$__client.getUri() : this.getRandomUri()), continued)
        try {
          return await work(session)
        } catch (error) {
          // Whatever failed between signing and sending: the caller needs the signed molecule
          const { outcome, handle } = session.$__lastSigned || {}
          throw outcome === 'unsent' && handle && !error?.handle ? withHandle(error, handle, session.$__signal) : error
        } finally {
          session.$__endSession()
        }
      })
    } finally {
      this.abortControllers.delete(operation)
      followed.release()
    }
  }

  /**
   * While the outcome of a login is unknown, the client does not log in by itself: the two would
   * compete for the same identity
   *
   * @throws {UnknownOutcomeException} of that login
   */
  $__requireNoLostLogin () {
    const [lost] = lostLogins(this.$__bundle).values()
    if (lost) {
      throw new UnknownOutcomeException(lost.handle, lost.cause)
    }
  }

  /**
   * Logs in again when the session of the current endpoint is missing or expired
   *
   * @return {Promise<*>}
   */
  async $__renewSession () {
    this.$__requireNoLostLogin()
    return this.requestAuthToken({
      secret: this.$__secret || null,
      cellSlug: this.$__cellSlug,
      encrypt: this.$__encrypt,
      onlyIfNeeded: true
    })
  }

  /**
   * Waits until the current endpoint can be asked something: a running login is finished and an
   * expired one renewed. Signing needs a session; without one a read is still sent, and the
   * validator decides.
   */
  async $__ready () {
    if (this.$__serverSdkVersion < 3 || this.$__isLoggingIn) {
      return
    }

    if (this.$__isSession) {
      if (!this.$__liveToken(this.getUri())) {
        // Cancelling the work must not cut off its login halfway
        const signal = this.$__signal
        this.$__signal = null
        try {
          await this.$__renewSession()
        } finally {
          this.$__signal = signal
        }
      }
      return
    }

    while (this.$__login) {
      await this.$__login.promise.catch(() => {})
    }
    if (!this.$__liveToken(this.getUri())) {
      this.$__requireNoLostLogin()
    }
    if (this.$__authTokenObjects[this.getUri()]?.isExpired()) {
      this.log('info', 'KnishIOClient::executeQuery() - Access token is expired. Getting new one...')
      await this.$__renewSession()
    }
  }

  /**
   * Runs a login and lets client() and executeQuery() know about it while it lasts
   *
   * @param {function(): Promise} login
   * @return {Promise<*>}
   */
  $__trackLogin (login) {
    const client = this.$__origin || this
    const running = {}
    running.promise = (async () => {
      try {
        return await login()
      } finally {
        if (client.$__login === running) {
          client.$__login = null
        }
      }
    })()
    running.bundle = this.$__bundle
    client.$__login = running
    return running.promise
  }

  /**
   * Makes a bundle the identity of this client. Nothing of a previous identity is kept: neither its
   * login nor the wallet its next molecule would have continued from.
   *
   * @param {string} bundle
   */
  $__adoptBundle (bundle) {
    if (this.$__bundle === bundle) {
      return
    }
    if (this.$__bundle) {
      this.$__authTokenObjects = {}
      this.$__authToken = undefined
      this.$__client.setAuthData(NO_SESSION)
    }
    this.$__bundle = bundle
    this.lastMoleculeQuery = null
    this.remainderWallet = null
  }

  /**
   * Refuses to use the position a molecule was signed at for another one: a one-time key must not
   * sign two messages, whatever became of the first.
   *
   * @param {string} bundle
   * @param {string} position
   * @param {string|null} molecularHash - set when the molecule is already signed
   * @throws {UnknownOutcomeException} of the earlier molecule
   * @throws {InvalidResponseException} when the earlier molecule was accepted
   */
  $__requireFreePosition (bundle, position, molecularHash = null) {
    const earlier = position && signedMolecule(bundle, position)
    if (earlier && earlier.molecularHash !== molecularHash) {
      throw earlier.handle
        ? new UnknownOutcomeException(earlier.handle, earlier.cause, earlier.outcome)
        : new InvalidResponseException(`KnishIOClient - The signing position was already used by molecule ${ earlier.molecularHash }. The ContinuID head is outdated, try again!`)
    }
  }

  /**
   * Makes a molecule report to this client when it is signed, so that its position is reserved from
   * that moment, before anything else can go wrong. Molecule.sign() runs without interruption, so
   * nothing else can sign between the check and the reservation.
   *
   * @param {Molecule} molecule
   * @return {Molecule}
   */
  $__guardSigning (molecule) {
    // The key belongs to the number the secret stands for, whatever bundle the molecule names
    const signer = ({ secret }) => generateBundleHash(keyNumber(secret, 1024).toString(16))
    return Object.defineProperty(molecule, 'signingGuard', {
      configurable: true,
      value: {
        beforeSigning: (unsigned) => {
          const { bundle, atoms: [{ position }], molecularHash } = unsigned
          this.$__requireFreePosition(bundle, position, molecularHash)
          this.$__requireFreePosition(signer(unsigned), position, molecularHash)
        },
        afterSigning: (signed) => {
          const { bundle, atoms: [{ position }], molecularHash } = signed
          this.$__reserveSigned(signed)
          if (signer(signed) !== bundle) {
            recordMolecule(signer(signed), position, { molecularHash, outcome: 'unsent' })
          }
        }
      }
    })
  }

  /**
   * Reserves the position of a signed molecule, unless it is known already
   *
   * @param {Molecule|object} molecule
   * @return {{molecularHash: string, outcome: string, handle?: object}}
   */
  $__reserveSigned (molecule) {
    const { molecularHash, bundle, cellSlug, atoms: [{ position }] } = molecule
    if (!signedMolecule(bundle, position)) {
      recordMolecule(bundle, position, {
        molecularHash,
        outcome: 'unsent',
        handle: {
          molecularHash,
          recoverySecret: generateRecoverySecret(),
          uri: this.getUri(),
          cellSlug: cellSlug || null,
          molecule: JSON.parse(JSON.stringify(molecule))
        }
      })
    }
    if (this.$__isSession) {
      this.$__lastSigned = signedMolecule(bundle, position)
    }
    return signedMolecule(bundle, position)
  }

  /**
   * Called by MutationProposeMolecule before a signed molecule is sent. Sending the same molecule
   * again keeps its recovery secret.
   *
   * @param {MutationProposeMolecule} query
   */
  $__openAttempt (query) {
    const molecule = query.molecule()
    const { molecularHash, bundle, atoms } = molecule
    if (!molecularHash) {
      throw new MolecularHashMissingException()
    }
    this.$__requireFreePosition(bundle, atoms[0].position, molecularHash)
    if (!this.$__isSession || this.$__isCustom) {
      this.lastMoleculeQuery = null
    }

    const known = this.$__reserveSigned(molecule)
    query.$__isFirstSend = known.outcome === 'unsent'
    if (query.$__attempt?.molecularHash !== molecularHash) {
      query.$__attempt = known.handle || {
        molecularHash,
        recoverySecret: generateRecoverySecret(),
        cellSlug: molecule.cellSlug || null,
        molecule: JSON.parse(JSON.stringify(molecule))
      }
    }
    if (query.$__isFirstSend || !query.$__attempt.uri) {
      query.$__attempt = { ...query.$__attempt, uri: query.uri() }
    }
    if (query.$__isFirstSend) {
      // From here on it may be on its way
      this.$__record(query.$__attempt, 'unknown')
    }
  }

  /**
   * Records that a molecule was neither accepted nor rejected
   *
   * @param {MutationProposeMolecule} query
   * @param {string} outcome - 'unsent', 'refused' or 'unknown'
   * @param {Error} cause
   * @param {AbortSignal|null} signal - the one that may have caused it
   * @return {Error} what to throw: the cause itself, with a handle, unless the outcome is unknown
   */
  $__suspendAttempt (query, outcome, cause, signal) {
    const handle = query.$__attempt
    const { bundle, atoms: [{ position }] } = handle.molecule

    // An accepted molecule stays accepted, and one that failed to arrive now may have arrived before
    if (outcome === 'unknown'
      ? signedMolecule(bundle, position).outcome !== 'accepted'
      : query.$__isFirstSend) {
      this.$__record(handle, outcome, cause)
      this.$__noteLostLogin(handle, outcome, cause)
    }
    return outcome === 'unknown' ? new UnknownOutcomeException(handle, cause) : withHandle(cause, handle, signal)
  }

  /**
   * @param {{molecularHash: string, molecule: object}} handle
   * @param {string} outcome
   * @param {Error|null} cause
   */
  $__noteLostLogin (handle, outcome, cause) {
    const { molecularHash, molecule: { bundle, atoms: [{ isotope }] } } = handle
    if (isotope === 'U' && outcome === 'unknown') {
      lostLogins(bundle).set(molecularHash, { handle, cause })
    }
  }

  /**
   * Remembers the molecule of a handle, which may come from a store
   *
   * @param {{molecularHash: string, molecule: object}} handle
   */
  $__recallAttempt (handle) {
    const { bundle, atoms: [{ position }] } = handle.molecule
    if (!signedMolecule(bundle, position)) {
      this.$__record(handle, 'unknown')
      this.$__noteLostLogin(handle, 'unknown', null)
    }
  }

  /**
   * @param {{molecularHash: string, molecule: object}} handle
   * @param {string} outcome
   * @param {Error|null} cause
   */
  $__record (handle, outcome, cause = null) {
    const { molecularHash, molecule: { bundle, atoms: [{ position, token }] } } = handle
    // An AUTH wallet signs at a random position that no other molecule will be given, so nobody has
    // to wait for its molecule unless that may have arrived
    const isFinished = outcome === 'accepted' || (token === 'AUTH' && outcome !== 'unknown')
    recordMolecule(bundle, position, isFinished ? { molecularHash, outcome } : { molecularHash, outcome, handle, cause })
  }

  /**
   * Records the verdict on a molecule. A rejection uses up its key as well: the validator moves the
   * ContinuID head, and until it names another one nothing else is signed at this position.
   *
   * @param {{molecularHash: string, molecule: object}} handle
   * @param {string} status - 'accepted' or 'rejected'
   * @param {string|null} reason
   */
  $__settleAttempt (handle, status, reason) {
    const { molecularHash, molecule: { bundle, atoms: [{ position, token }] } } = handle
    lostLogins(bundle).delete(molecularHash)
    if (signedMolecule(bundle, position).molecularHash !== molecularHash) {
      // A stored handle, and another molecule was signed here since: that one stays on record
      return
    }
    this.$__record(handle, status, status === 'accepted' ? null : new Error(reason || 'no reason given'))

    if (status === 'accepted' && token === 'USER') {
      // The head has moved past these for good: their hashes are enough
      openMolecules(bundle).forEach(({ molecularHash, outcome, handle: { molecule } }) => {
        const [signer] = molecule.atoms
        if (outcome !== 'unknown' && signer.token === 'USER') {
          recordMolecule(bundle, signer.position, { molecularHash, outcome })
        }
      })
    }
  }

  /**
   * Finds out what became of a molecule whose outcome is unknown.
   *
   * Asks the validator it was sent to, with the recovery secret of the handle, to finish the
   * molecule and report its status. If that is not possible and this client has a session there, it
   * asks for the status alone. It never logs in, signs or sends the molecule. The secret is sent
   * only over https, to this machine or inside an encrypted session. No client in this process signs
   * another molecule at the same position, whatever the answer; writing goes on once the validator
   * names a new ContinuID head.
   *
   * @param {{molecularHash: string, recoverySecret: string, uri: string, cellSlug: string|null, molecule: object}} handle -
   *   the `handle` of an UnknownOutcomeException, possibly stored and loaded again
   * @param {object} options
   * @param {AbortSignal|null} options.signal
   * @return {Promise<{molecularHash: string, status: string, reason: string|null}>} `status` is 'accepted',
   *   'rejected', 'pending' (ask again later) or 'unknown' (no answer; this is not a rejection)
   */
  async resolveOutcome (handle, { signal = null } = {}) {
    this.$__checkHandle(handle)
    this.$__recallAttempt(handle)
    const { molecularHash, recoverySecret, uri } = handle
    const authToken = this.$__liveToken(uri)
    const context = { requestPolicy: 'network-only', fetchOptions: { signal } }

    const ask = async (field, request) => {
      let reply
      try {
        reply = await request()
      } catch (error) {
        signal?.throwIfAborted()
        return null
      }
      const record = reply.errors ? null : reply.data?.[field]
      return record?.molecularHash === molecularHash && ['accepted', 'rejected', 'pending'].includes(record.status)
        ? record
        : null
    }
    const recover = transport => ask('RecoverMolecule', () => transport.mutate({
      mutation: RECOVER_MOLECULE,
      variables: { molecularHash, recoverySecret },
      context
    }))

    let record = null
    if (authToken && this.$__client.cipherLink) {
      record = await recover(this.$__transportTo(uri, authToken, true))
    }
    if (!record && isProtectedEndpoint(uri)) {
      record = await recover(this.$__transportTo(uri, null, false))
    }
    if (!record && authToken) {
      const transport = this.$__transportTo(uri, authToken)
      record = await ask('moleculeStatus', () => transport.query({
        query: MOLECULE_STATUS,
        variables: { hash: molecularHash },
        context
      }))
    }

    if (record && record.status !== 'pending') {
      this.$__settleAttempt(handle, record.status, record.reason)
    }
    return { molecularHash, status: record?.status || 'unknown', reason: record?.reason || null }
  }

  /**
   * Sends an identical signed molecule once more, to the same validator: one whose outcome is
   * unknown, or one that was refused or could not be sent (an exception with a `handle`).
   *
   * Without a valid session there, this first signs in from a fresh AUTH wallet, because the wallet
   * at the ContinuID head may have signed the lost molecule already. That session serves only this
   * call; the next operation logs in as usual. If the sign-in fails, nothing is sent. The client
   * needs the secret of the molecule's identity, and the encryption the session had (see
   * switchEncryption). A lost login is sent again without a session.
   *
   * @param {{molecularHash: string, recoverySecret: string, uri: string, cellSlug: string|null, molecule: object}} handle
   * @param {object} options
   * @param {AbortSignal|null} options.signal
   * @return {Promise<ResponseProposeMolecule>}
   * @throws {UnknownOutcomeException} when there is still no verdict, also when the validator
   *   answers that it already has the molecule; or when the outcome of the sign-in is unknown, in
   *   which case `molecularHash` is that of the sign-in
   */
  async resubmit (handle, { signal = null } = {}) {
    this.$__checkHandle(handle)
    const { molecule, uri } = handle
    const isLogin = molecule.atoms[0].isotope === 'U'
    if (!isLogin && molecule.bundle !== this.getBundle()) {
      throw new CodeException('KnishIOClient::resubmit() - The molecule belongs to another identity!')
    }
    this.$__recallAttempt(handle)

    return this.$__own(async session => {
      if (isLogin) {
        session.$__client = session.$__transportTo(uri, null)
      } else if (!session.$__liveToken(uri) && session.$__serverSdkVersion >= 3) {
        await session.$__signInForResubmission()
      }
      const query = new MutationProposeMolecule(session.$__client, session, molecule)
      query.$__attempt = handle
      return session.executeQuery(query)
    }, { bundle: molecule.bundle, signal, uri, isCustom: true })
  }

  /**
   * Gives this session, and nothing else, a login signed from a fresh AUTH wallet
   */
  async $__signInForResubmission () {
    const secret = await this.retrieveSecret()
    if (!secret) {
      throw new UnauthenticatedException('KnishIOClient::resubmit() - Unable to find a stored secret! Have you set a secret?')
    }

    this.$__isLoggingIn = true
    try {
      const wallet = this.$__createAuthWallet(secret)
      const response = await this.$__authorize({ secret, wallet, encrypt: this.$__useCipher })
      if (!response.success()) {
        throw withHandle(new AuthorizationRejectedException(`KnishIOClient::resubmit() - Authorization attempt rejected by ledger. Reason: ${ response.reason() }`), response.handle())
      }
      this.$__applyAuthData(this.$__createAuthToken(response, wallet).getAuthData())
    } finally {
      this.$__isLoggingIn = false
    }
  }

  /**
   * @param {object} handle
   */
  $__checkHandle (handle) {
    if (!handle?.uri || !HEX_64.test(handle.recoverySecret) || !handle.molecularHash ||
      handle.molecule?.molecularHash !== handle.molecularHash || !handle.molecule.bundle ||
      !handle.molecule.atoms?.[0]?.position) {
      throw new CodeException('KnishIOClient - This is not the handle of an UnknownOutcomeException!')
    }
  }

  /**
   * Refuses a validator ML-KEM key that does not match the pinned fingerprint. Without a pinned
   * fingerprint every key is accepted.
   *
   * @param {string|null} pubkey - base64 validator ML-KEM public key from the AccessToken reply
   */
  $__checkValidatorKey (pubkey) {
    const pinned = this.$__validatorKeyFingerprint
    if (!pinned) {
      return
    }
    if (!pubkey) {
      throw new CodeException('Validator sent no ML-KEM key; a fingerprint is pinned')
    }
    let fingerprint = null
    if (typeof pubkey === 'string' && STRICT_BASE64.test(pubkey)) {
      const sha = new JsSHA('SHA-256', 'HEX')
      sha.update(base64ToHex(pubkey))
      fingerprint = sha.getHash('HEX')
    }
    if (fingerprint !== pinned) {
      throw new CodeException('Validator ML-KEM key does not match the pinned fingerprint')
    }
  }

  /**
   * Hands auth data to the GraphQL client once its validator key passes the pin check
   *
   * @param {{token: string, pubkey: string|null, wallet: Wallet}} authData
   */
  $__applyAuthData (authData) {
    this.$__checkValidatorKey(authData.pubkey)
    this.$__client.setAuthData(authData)
  }

  /**
   * Returns whether a secret is being stored for this session
   *
   * @return {boolean}
   */
  hasSecret () {
    return (!!this.$__secret && this.$__secret.length > 0) || (!!this.$__secretStorage && !!this.$__bundle && this.$__bundle.length > 0)
  }

  /**
   * Set the client's secret
   *
   * @param secret
   */
  setSecret (secret) {
    this.$__secret = secret
    this.$__adoptBundle(this.hashSecret(secret, 'setSecret'))
    if (!this.$__secretStorage) {
      const memStorage = new MemorySecretStorageProvider()
      memStorage.storeSecret(this.$__bundle, secret)
      this.$__secretStorage = memStorage
    } else {
      this.$__secretStorage.storeSecret(this.$__bundle, secret)
    }
  }

  /**
   * Hashes the user secret to produce a bundle hash
   * @param {string} secret
   * @param {string|null} source
   * @returns {string}
   */
  hashSecret (secret, source = null) {
    this.log('info', `KnishIOClient::hashSecret(${ source ? `source: ${ source }` : '' }) - Computing wallet bundle from secret...`)
    return generateBundleHash(secret)
  }

  /**
   * Retrieves the stored secret for this session
   *
   * @return {string}
   */
  getSecret () {
    if (!this.hasSecret()) {
      throw new UnauthenticatedException('KnishIOClient::getSecret() - Unable to find a stored secret! Have you set a secret?')
    }
    return this.$__secret
  }

  /**
   * Sets the secret storage provider and optionally sets the bundle hash
   *
   * @param {object} storage
   * @param {string|null} [bundleHash]
   */
  setSecretStorage (storage, bundleHash = null) {
    this.$__secretStorage = storage
    if (bundleHash) {
      this.$__adoptBundle(bundleHash)
    }
  }

  /**
   * Returns current secret storage provider
   *
   * @returns {object|null}
   */
  getSecretStorage () {
    return this.$__secretStorage
  }

  /**
   * Asynchronously retrieves the secret from storage or returns in-memory secret
   *
   * @param {object} [options]
   * @returns {Promise<string|null>}
   */
  async retrieveSecret (options = {}) {
    if (this.$__secret && this.$__secret.length > 0) {
      return this.$__secret
    }
    if (this.$__secretStorage && this.$__bundle && this.$__bundle.length > 0) {
      return await this.$__secretStorage.retrieveSecret(this.$__bundle, options)
    }
    return null
  }

  /**
   * Returns whether a bundle hash is being stored for this session
   *
   * @return {boolean}
   */
  hasBundle () {
    return !!this.$__bundle
  }

  /**
   * Returns the bundle hash for this session
   *
   * @return {string}
   */
  getBundle () {
    if (!this.hasBundle()) {
      throw new UnauthenticatedException('KnishIOClient::getBundle() - Unable to find a stored bundle! Have you set a secret?')
    }
    return this.$__bundle
  }

  /**
   * Retrieves the device fingerprint.
   *
   * @returns {Promise<string>} A promise that resolves to the device fingerprint as a string.
   */
  async getFingerprint () {
    const { thumbmark } = await new Thumbmark().get()
    return thumbmark
  }

  async getFingerprintData () {
    const { components } = await new Thumbmark().get()
    return components
  }

  /**
   * Reads the USER wallet at this identity's ContinuID head: where its next molecule is signed.
   * Only an explicit null from the validator means that there is none yet. Any other answer than a
   * usable wallet throws, so that nothing is signed on a failed read.
   *
   * @return {Promise<Wallet|null>}
   */
  async $__readHead () {
    const bundle = this.getBundle()
    const head = (await this.queryContinuId({ bundle, token: 'USER' })).payload()

    if (head !== null && !(
      head.token === 'USER' &&
      head.bundle === bundle &&
      HEX_64.test(head.position) &&
      HEX_64.test(head.address)
    )) {
      throw new InvalidResponseException('KnishIOClient - The validator returned an unusable ContinuID wallet!')
    }
    return head
  }

  /**
   * Takes the USER wallet that the last accepted molecule registered as the ContinuID head, if that
   * is known. It can be used once.
   *
   * @return {Wallet|null}
   */
  $__takeCarriedHead () {
    const last = this.lastMoleculeQuery
    this.lastMoleculeQuery = null

    if (!last?.response()?.success()) {
      return null
    }
    const { remainderWallet, atoms } = last.molecule()
    const isHead = remainderWallet?.token === 'USER' &&
      remainderWallet.bundle === this.getBundle() &&
      atoms.some(({ isotope, position }) => isotope === 'I' && position === remainderWallet.position)
    return isHead ? remainderWallet : null
  }

  /**
   * Retrieves this session's wallet used for signing the next Molecule
   *
   * @return {Promise<*|Wallet|null>}
   */
  async getSourceWallet () {
    let sourceWallet = await this.$__readHead()

    if (!sourceWallet) {
      sourceWallet = new Wallet({
        secret: this.getSecret(),
        mlKemParameterSet: this.getMlKemParameterSet(),
        otsVersion: this.getOtsVersion()
      })
    } else {
      this.bindOwnWalletOtsVersion(sourceWallet)
      sourceWallet.key = Wallet.generateKey({
        secret: this.getSecret(),
        token: sourceWallet.token,
        position: sourceWallet.position,
        otsVersion: sourceWallet.otsVersion
      })
    }

    return sourceWallet
  }

  /**
   * Retrieves this session's remainder wallet
   *
   * @return {null}
   */
  getRemainderWallet () {
    return this.remainderWallet
  }

  /**
   * Instantiates a new Molecule and prepares this client session to operate on it. To sign and send
   * it yourself while other writes may run, do so inside runExclusive().
   *
   * @param secret
   * @param bundle
   * @param sourceWallet
   * @param remainderWallet
   * @return {Promise<Molecule>}
   * @throws {UnknownOutcomeException} when the wallet to sign with already signed a molecule whose
   *   outcome is unknown
   */
  async createMolecule ({
    secret = null,
    bundle = null,
    sourceWallet = null,
    remainderWallet = null
  } = {}) {
    if (!this.$__isSession) {
      return this.$__own(session => session.createMolecule({ secret, bundle, sourceWallet, remainderWallet }), { bundle })
    }

    this.log('info', 'KnishIOClient::createMolecule() - Creating a new molecule...')
    if (!secret) {
      if (this.$__secret && this.$__secret.length > 0) {
        secret = this.getSecret()
      } else if (this.$__secretStorage && this.$__bundle && this.$__bundle.length > 0) {
        secret = await this.$__secretStorage.retrieveSecret(this.$__bundle)
      }
    }

    secret = secret || this.getSecret()
    bundle = bundle || this.getBundle()

    // Renewing the login moves the ContinuID head, so it comes before choosing what to sign with
    if (this.lastMoleculeQuery?.response()) {
      await this.$__ready()
    }

    // For non-USER source wallets (V/B isotopes), capture the current USER
    // ContinuID position BEFORE overwriting the client's remainder wallet.
    // This position is needed by addContinuIdAtom() for previousPosition metadata.
    let continuIdPosition = null
    if (sourceWallet && sourceWallet.token !== 'USER') {
      // Only the position is needed here, so the head wallet is not re-keyed; a bundle without a
      // ContinuID gets a fresh position
      const head = this.$__takeCarriedHead() || await this.$__readHead()
      continuIdPosition = head ? head.position : Wallet.generatePosition()
    }

    // Without a source wallet, sign at the ContinuID head
    if (!sourceWallet) {
      sourceWallet = this.$__takeCarriedHead() || await this.getSourceWallet()
    }
    this.$__signal?.throwIfAborted()
    this.$__requireFreePosition(bundle, sourceWallet.position)

    // Set the remainder wallet for the next transaction: never below the client's OTS version, so
    // a client set to v2 moves the identity's ContinuID head to v2
    this.remainderWallet = remainderWallet || Wallet.create({
      secret,
      bundle,
      token: 'USER',
      batchId: sourceWallet.batchId,
      characters: sourceWallet.characters,
      mlKemParameterSet: this.getMlKemParameterSet(),
      otsVersion: Math.max(sourceWallet.otsVersion, this.getOtsVersion())
    })

    return this.$__guardSigning(new Molecule({
      secret,
      bundle,
      sourceWallet,
      remainderWallet: this.getRemainderWallet(),
      cellSlug: this.getCellSlug(),
      version: this.getServerSdkVersion(),
      continuIdPosition,
      mlKemParameterSet: this.getMlKemParameterSet(),
      minOtsVersion: this.getOtsVersion()
    }))
  }

  /**
   * Builds a new instance of the provided Query class
   *
   * @param QueryClass
   * @return {*}
   */
  createQuery (QueryClass) {
    return new QueryClass(this.client(), this)
  }

  /**
   * Builds a new instance of the provided Subscription class
   *
   * @param SubscribeClass
   * @return {*}
   */
  createSubscribe (SubscribeClass) {
    return new SubscribeClass(this.subscribe())
  }

  /**
   * Uses the supplied Mutation class to build a new tailored Molecule
   *
   * @param mutationClass
   * @param molecule
   */
  async createMoleculeMutation ({
    mutationClass: MutationClass,
    molecule = null
  }) {
    this.log('info', `KnishIOClient::createMoleculeQuery() - Creating a new ${ MutationClass.name } query...`)

    // If you don't supply the molecule, we'll generate one for you
    const _molecule = molecule || await this.createMolecule({})

    this.$__signal?.throwIfAborted()
    this.$__requireFreePosition(
      _molecule.bundle || this.$__bundle,
      _molecule.atoms[0]?.position || _molecule.sourceWallet?.position,
      _molecule.molecularHash
    )
    const mutation = new MutationClass(this.client(), this, _molecule)

    if (!(mutation instanceof MutationProposeMolecule)) {
      throw new CodeException(`${ this.constructor.name }::createMoleculeMutation() - This method only accepts MutationProposeMolecule!`)
    }

    return mutation
  }

  /**
   * Sends a query or mutation. A signed molecule waits for its turn among the writes of its
   * identity and is sent as it is, once.
   *
   * @param query
   * @param variables
   * @param {object} context - `requestPolicy`, and `fetchOptions.signal` to cancel the request
   * @returns {Promise<*>}
   * @throws {UnknownOutcomeException} when a signed molecule may have been sent but no verdict on
   *   it was received
   */
  async executeQuery (query, variables = null, context = {}) {
    const isProposal = query instanceof MutationProposeMolecule
    const callerSignal = context.fetchOptions?.signal

    if (isProposal && query.molecule().molecularHash) {
      this.$__reserveSigned(query.molecule())
    }
    if (isProposal && !this.$__isSession) {
      return this.$__own(session => session.executeQuery(query, variables, context), {
        bundle: query.molecule().bundle,
        signal: callerSignal,
        isCustom: true
      })
    }

    // Create a new AbortController for this query
    const abortController = new AbortController()
    const queryKey = this.$__queryKey(query, variables)
    const group = this.abortControllers.get(queryKey) || new AbortGroup()
    group.controllers.add(abortController)
    this.abortControllers.set(queryKey, group)
    const { signal, release } = followSignals([abortController.signal, this.$__signal, callerSignal])

    try {
      if (isProposal) {
        // Renewing the login now would leave the molecule behind the ContinuID head
        this.lastMoleculeQuery = this.$__isCustom ? null : query
      } else if (this.$__isSession) {
        await this.$__ready()
      } else {
        await untilAborted(this.$__ready(), signal)
      }
      signal.throwIfAborted()
      // Apply the client-level default request policy when neither the caller
      // nor the query's own createQueryContext specifies one, so a long-lived
      // server/sync client (defaultRequestPolicy:'network-only') never serves a
      // stale cache-first read. Precedence: a query's own createQueryContext
      // (e.g. ContinuId's network-only, applied in Query.execute's merge) >
      // per-call context.requestPolicy > this client default > urql default.
      const requestContext = { ...context, fetchOptions: { ...context.fetchOptions, signal } }
      if (this.$__defaultRequestPolicy && !requestContext.requestPolicy) {
        requestContext.requestPolicy = this.$__defaultRequestPolicy
      }

      return await query.execute({ variables, context: requestContext })
    } finally {
      release()
      group.controllers.delete(abortController)
      if (group.controllers.size === 0 && this.abortControllers.get(queryKey) === group) {
        this.abortControllers.delete(queryKey)
      }
    }
  }

  /**
   * @param query
   * @param {object|null} variables
   * @return {string}
   */
  $__queryKey (query, variables) {
    return JSON.stringify({
      query: query.$__query,
      variables,
      // Every proposal has the same query text
      molecularHash: query instanceof MutationProposeMolecule ? query.molecule().molecularHash : undefined
    })
  }

  /**
   * Cancels a running query: it rejects with an AbortError and its connection is closed. A signed
   * molecule that was already sent rejects with an UnknownOutcomeException instead.
   *
   * @param query
   * @param {object|null} variables
   */
  cancelQuery (query, variables = null) {
    const queryKey = this.$__queryKey(query, variables)
    const controller = this.abortControllers.get(queryKey)
    if (controller) {
      controller.abort()
      this.abortControllers.delete(queryKey)
    }
  }

  /**
   * Cancels every running query and every write, as cancelQuery() does. Writes still waiting for
   * their turn are neither signed nor sent.
   */
  cancelAllQueries () {
    for (const controller of this.abortControllers.values()) {
      controller.abort()
    }
    this.abortControllers.clear()
  }

  /**
   * Retrieves the balance wallet for a specified Knish.IO identity and token slug
   *
   * @param {string} token
   * @param {string|null} bundle
   * @param {string} type
   * @returns {Promise<*>}
   */
  async queryBalance ({
    token,
    bundle = null,
    type = 'regular'
  }) {
    /**
     * @type {QueryBalance}
     */
    const query = this.createQuery(QueryBalance)

    // Execute query with either the provided bundle hash or the active client's bundle
    return this.executeQuery(query, {
      bundleHash: bundle || this.getBundle(),
      token,
      type
    })
  }

  /**
   *
   * @param {string} token
   * @param {number} amount
   * @param {string} type
   * @returns {Promise<{address}|{position}|*>}
   */
  async querySourceWallet ({
    token,
    amount,
    type = 'regular'
  }) {
    const sourceWallet = (await this.queryBalance({
      token,
      type
    })).payload()

    // Do you have enough tokens?
    if (sourceWallet === null || Decimal.cmp(sourceWallet.balance, amount) < 0) {
      throw new TransferBalanceException()
    }

    // Check shadow wallet
    if (!sourceWallet.position || !sourceWallet.address) {
      throw new TransferBalanceException('Source wallet can not be a shadow wallet.')
    }

    return this.bindOwnWalletOtsVersion(sourceWallet)
  }

  /**
   * @param {string|null} bundle
   * @param {function} closure
   * @return {Promise<string>}
   */
  async subscribeCreateMolecule ({
    bundle,
    closure
  }) {
    const subscribe = this.createSubscribe(CreateMoleculeSubscribe)

    return await subscribe.execute({
      variables: {
        bundle: bundle || this.getBundle()
      },
      closure
    })
  }

  /**
   * Creates a subscription for updating Wallet status
   *
   * @param {string|null} bundle
   * @param {string} token
   * @param {function} closure
   * @return {string}
   */
  subscribeWalletStatus ({
    bundle,
    token,
    closure
  }) {
    if (!token) {
      throw new CodeException(`${ this.constructor.name }::subscribeWalletStatus() - Token parameter is required!`)
    }

    const subscribe = this.createSubscribe(WalletStatusSubscribe)

    return subscribe.execute({
      variables: {
        bundle: bundle || this.getBundle(),
        token
      },
      closure
    })
  }

  /**
   *  Creates a subscription for updating active Wallet
   *
   * @param {string|null} bundle
   * @param {function} closure
   * @return {string}
   */
  subscribeActiveWallet ({
    bundle,
    closure
  }) {
    const subscribe = this.createSubscribe(ActiveWalletSubscribe)

    return subscribe.execute({
      variables: {
        bundle: bundle || this.getBundle()
      },
      closure
    })
  }

  /**
   * Creates a subscription for updating list of active sessions for a given MetaType
   *
   * @param {string} metaType
   * @param {string} metaId
   * @param {function} closure
   * @return {*}
   */
  subscribeActiveSession ({
    metaType,
    metaId,
    closure
  }) {
    const subscribe = this.createSubscribe(ActiveSessionSubscribe)

    return subscribe.execute({
      variables: {
        metaType,
        metaId
      },
      closure
    })
  }

  /**
   * Unsubscribes from a given subscription name
   *
   * @param {string} operationName
   */
  unsubscribe (operationName) {
    this.subscribe().unsubscribe(operationName)
  }

  unsubscribeAll () {
    this.subscribe().unsubscribeAll()
  }

  /**
   * Retrieves metadata for the given metaType and provided parameters
   *
   * @param {string|array|null} metaType
   * @param {string|array|null} metaId
   * @param {string|array|null} key
   * @param {string|array|null} value
   * @param {boolean|null} latest
   * @param {object|null} fields
   * @param {object|null} filter
   * @param {object|null} queryArgs
   * @param {string|null} count
   * @param {string|null} countBy
   * @param {boolean} throughAtom
   * @param {boolean} throughMolecule
   * @param {array|null} values
   * @param {array|null} keys
   * @param {array|null} atomValues
   * @return {Promise<ResponseMetaType|ResponseMetaTypeViaAtom|ResponseMetaTypeViaMolecule>}
   */
  queryMeta ({
    metaType,
    metaId = null,
    key = null,
    value = null,
    latest = true,
    fields = null,
    filter = null,
    queryArgs = null,
    count = null,
    countBy = null,
    throughAtom = true,
    throughMolecule = false,
    values = null,
    keys = null,
    atomValues = null,
    requestPolicy = null
  }) {
    this.log('info', `KnishIOClient::queryMeta() - Querying metaType: ${ metaType }, metaId: ${ metaId }...`)

    let query
    let variables

    if (throughMolecule) {
      /**
       * @type {QueryMetaTypeViaMolecule}
       */
      query = this.createQuery(QueryMetaTypeViaMolecule)
      variables = QueryMetaTypeViaMolecule.createVariables({
        metaType,
        metaId,
        key,
        value,
        latest,
        filter,
        queryArgs,
        countBy,
        values,
        keys,
        atomValues,
        cellSlug: this.getCellSlug()
      })
    } else if (throughAtom) {
      /**
       * @type {QueryMetaTypeViaAtom}
       */
      query = this.createQuery(QueryMetaTypeViaAtom)
      variables = QueryMetaTypeViaAtom.createVariables({
        metaType,
        metaId,
        key,
        value,
        latest,
        filter,
        queryArgs,
        countBy,
        values,
        keys,
        atomValues,
        cellSlug: this.getCellSlug()
      })
    } else {
      /**
       * @type {QueryMetaType}
       */
      query = this.createQuery(QueryMetaType)
      variables = QueryMetaType.createVariables({
        metaType,
        metaId,
        key,
        value,
        latest,
        filter,
        queryArgs,
        count,
        countBy,
        cellSlug: this.getCellSlug()
      })
    }

    return this.executeQuery(query, variables, requestPolicy ? { requestPolicy } : {})
  }

  /**
   * Queries meta assets and verifies cryptographic integrity of associated molecules.
   * Returns the same response as queryMeta(), with an additional `integrity` field on the payload
   * containing verification results for each molecule.
   *
   * @param {object} params - Same parameters as queryMeta()
   * @return {Promise<ResponseMetaType|ResponseMetaTypeViaAtom|ResponseMetaTypeViaMolecule>}
   */
  async queryMetaVerified (params) {
    const response = await this.queryMeta(params)
    const payload = response.payload()
    if (payload) {
      payload.integrity = response.verifyIntegrity()
    }
    return response
  }

  /**
   * Probes the connected server to check whether it supports a named root query field.
   * Result is cached per URI so the network round-trip happens at most once per URI.
   *
   * Uses GraphQL introspection which is universally supported by spec-compliant servers.
   *
   * @param {string} fieldName - The root Query field name to check (e.g. 'embeddingStatus')
   * @return {Promise<boolean>}
   */
  async hasQueryField (fieldName) {
    const uri = this.getUri()
    const cacheKey = `${ uri }::${ fieldName }`

    if (typeof this.$__capabilityCache[cacheKey] === 'boolean') {
      return this.$__capabilityCache[cacheKey]
    }

    try {
      const result = await this.$__client.query({
        query: '{ __schema { queryType { fields { name } } } }',
        variables: {}
      })

      const fields = result?.data?.__schema?.queryType?.fields || []
      const supported = fields.some(f => f.name === fieldName)
      this.$__capabilityCache[cacheKey] = supported
      return supported
    } catch (err) {
      this.log('warn', `KnishIOClient::hasQueryField() - Capability probe for '${ fieldName }' failed: ${ err.message }`)
      this.$__capabilityCache[cacheKey] = false
      return false
    }
  }

  /**
   * Queries embedding status for one or more meta instances (DataBraid observability).
   *
   * If the connected server does not support the embeddingStatus query,
   * returns null without throwing an error (graceful degradation).
   *
   * Single mode: queryEmbeddingStatus({ metaType: 'product', metaId: 'SKU-001' })
   * Bulk mode:   queryEmbeddingStatus({ instances: [{ metaType: 'product', metaId: 'SKU-001' }, ...] })
   *
   * @param {string|null} metaType - Metadata type (single-instance mode)
   * @param {string|null} metaId - Instance identifier (single-instance mode)
   * @param {Array<{metaType: string, metaId: string}>|null} instances - Bulk mode input
   * @return {Promise<ResponseEmbeddingStatus|null>} Response with payload(), or null if unsupported
   */
  async queryEmbeddingStatus ({
    metaType = null,
    metaId = null,
    instances = null
  }) {
    this.log('info', `KnishIOClient::queryEmbeddingStatus() - Checking embedding status for metaType: ${ metaType || '(bulk)' }...`)

    const supported = await this.hasQueryField('embeddingStatus')

    if (!supported) {
      this.log('warn', 'KnishIOClient::queryEmbeddingStatus() - Server does not support embeddingStatus query. Returning null.')
      return null
    }

    const query = this.createQuery(QueryEmbeddingStatus)
    const variables = QueryEmbeddingStatus.createVariables({ metaType, metaId, instances })

    return this.executeQuery(query, variables)
  }

  /**
   * Query batch to get cascading meta instances by batchID
   *
   * @param batchId
   * @return {Promise<*>}
   */
  async queryBatch ({
    batchId
  }) {
    this.log('info', `KnishIOClient::queryBatch() - Querying cascading meta instances for batchId: ${ batchId }...`)
    const query = this.createQuery(QueryBatch)
    return await this.executeQuery(query, {
      batchId
    })
  }

  /**
   * Query batch history to get cascading meta instances by batchID
   *
   * @param batchId
   * @return {Promise<*>}
   */
  async queryBatchHistory ({
    batchId
  }) {
    this.log('info', `KnishIOClient::queryBatchHistory() - Querying cascading meta instances for batchId: ${ batchId }...`)

    const query = this.createQuery(QueryBatchHistory)

    return await this.executeQuery(query, {
      batchId
    })
  }

  /**
   * Queries atom instances based on the provided parameters.
   *
   * @param {string[]} molecularHashes - Array of multiple molecular hashes.
   * @param {string} molecularHash - Single molecular hash.
   * @param {string[]} bundleHashes - Array of multiple bundle hashes.
   * @param {string} bundleHash - Single bundle hash.
   * @param {number[]} positions - Array of multiple positions.
   * @param {number} position - Single position.
   * @param {string[]} walletAddresses - Array of multiple wallet addresses.
   * @param {string} walletAddress - Single wallet address.
   * @param {string[]} isotopes - Array of multiple isotopes.
   * @param {string} isotope - Single isotope.
   * @param {string[]} tokenSlugs - Array of multiple token slugs.
   * @param {string} tokenSlug - Single token slug.
   * @param {string[]} cellSlugs - Array of multiple cell slugs.
   * @param {string} cellSlug - Single cell slug.
   * @param {string[]} batchIds - Array of multiple batch IDs.
   * @param {string} batchId - Single batch ID.
   * @param {any[]} values - Array of multiple values.
   * @param {any} value - Single value.
   * @param {string[]} metaTypes - Array of multiple meta types.
   * @param {string} metaType - Single meta type.
   * @param {string[]} metaIds - Array of multiple meta IDs.
   * @param {string} metaId - Single meta ID.
   * @param {string[]} indexes - Array of multiple atom indices.
   * @param {string} index - Single atom index.
   * @param {object} filter - The filter object.
   * @param {boolean} latest - The latest flag.
   * @param {object} [queryArgs] - The query arguments (limit, offset).
   * @param {number} [queryArgs.limit=15] - The limit.
   * @param {number} [queryArgs.offset=1] - The offset.
   *
   * @returns {Promise<ResponseAtom>} - A promise that resolves with the queried atom instances.
   */
  async queryAtom ({
    molecularHashes,
    molecularHash,
    bundleHashes,
    bundleHash,
    positions,
    position,
    walletAddresses,
    walletAddress,
    isotopes,
    isotope,
    tokenSlugs,
    tokenSlug,
    cellSlugs,
    cellSlug,
    batchIds,
    batchId,
    values,
    value,
    metaTypes,
    metaType,
    metaIds,
    metaId,
    indexes,
    index,
    filter,
    latest,
    queryArgs = {
      limit: 15,
      offset: 1
    }
  }) {
    this.log('info', 'KnishIOClient::queryAtom() - Querying atom instances')

    /** @type QueryAtom */
    const query = this.createQuery(QueryAtom)

    return await this.executeQuery(query, QueryAtom.createVariables({
      molecularHashes,
      molecularHash,
      bundleHashes,
      bundleHash,
      positions,
      position,
      walletAddresses,
      walletAddress,
      isotopes,
      isotope,
      tokenSlugs,
      tokenSlug,
      cellSlugs,
      cellSlug,
      batchIds,
      batchId,
      values,
      value,
      metaTypes,
      metaType,
      metaIds,
      metaId,
      indexes,
      index,
      filter,
      latest,
      queryArgs
    }))
  }

  /**
   * Builds and executes a molecule to issue a new Wallet on the ledger
   *
   * @param {string} token - The token slug for the new wallet
   * @returns {Promise<ResponseCreateWallet>} - A Promise that resolves with the result of the execution.
   */
  async createWallet ({
    token
  }) {
    const newWallet = new Wallet({
      secret: this.getSecret(),
      token,
      mlKemParameterSet: this.getMlKemParameterSet(),
      otsVersion: this.getOtsVersion()
    })

    /**
     * @type {MutationCreateWallet}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationCreateWallet
    })

    query.fillMolecule(newWallet)

    return await this.executeQuery(query)
  }

  /**
   * Queries the ledger to retrieve a list of active sessions for the given MetaType
   *
   * @param {string} bundleHash - The hash of the session bundle.
   * @param {string} metaType - The type of metadata associated with the session.
   * @param {string} metaId - The ID of the metadata associated with the session.
   * @returns {Promise<ResponseQueryActiveSession>} - Returns a promise containing the result of the query.
   */
  async queryActiveSession ({
    bundleHash,
    metaType,
    metaId
  }) {
    const query = this.createQuery(QueryActiveSession)

    return await this.executeQuery(query, {
      bundleHash,
      metaType,
      metaId
    })
  }

  /**
   * Builds and executes a molecule to declare an active session for the given MetaType
   *
   * @param {Object} options - The options for activating a session.
   * @param {string} options.bundle - The bundle hash.
   * @param {string} options.metaType - The meta type.
   * @param {string} options.metaId - The meta ID.
   * @param {string} options.ipAddress - The client's IP address.
   * @param {string} options.browser - The client's browser.
   * @param {string} options.osCpu - The client's operating system and CPU.
   * @param {string} options.resolution - The client's screen resolution.
   * @param {string} options.timeZone - The client's time zone.
   * @param {Object} [options.json={}] - Additional JSON data.
   * @returns {Promise<ResponseActiveSession>} A promise that resolves with the result of the activation.
   */
  async activeSession ({
    bundle,
    metaType,
    metaId,
    ipAddress,
    browser,
    osCpu,
    resolution,
    timeZone,
    json = {}
  }) {
    const query = this.createQuery(MutationActiveSession)

    return await this.executeQuery(query, {
      bundleHash: bundle,
      metaType,
      metaId,
      ipAddress,
      browser,
      osCpu,
      resolution,
      timeZone,
      json: JSON.stringify(json)
    })
  }

  /**
   * Creates a new token with the given parameters.
   *
   * @param {object} options - The options for creating the token.
   * @param {string} options.token - The token identifier.
   * @param {number} [options.amount] - The amount of tokens to create.
   * @param {object} [options.meta] - Additional metadata for the token.
   * @param {string} [options.batchId] - The batch identifier for stackable tokens.
   * @param {Array<string|Array|TokenUnit>} [options.units] - The token units: a bare id (sent as [id, id, {}]),
   *   an [id, name, metas] triple or a TokenUnit.
   *
   * @throws {StackableUnitDecimalsException} If a stackable token has decimals.
   * @throws {StackableUnitAmountException} If stackable units are provided with an amount.
   *
   * @returns {Promise<ResponseCreateToken>} A Promise that resolves to the result of creating the token.
   */
  async createToken ({
    token,
    amount = null,
    meta = null,
    batchId = null,
    units = []
  }) {
    // What is the fungibility mode for this token?
    const fungibility = Dot.get(meta || {}, 'fungibility')

    // For stackable token - create a batch ID
    if (fungibility === 'stackable') {
      meta.batchId = batchId || generateBatchId({})
    }

    // Special logic for token unit initialization (nonfungible || stackable)
    if (['nonfungible', 'stackable'].includes(fungibility) && units.length > 0) {
      // Stackable tokens with Unit IDs must not use decimals
      if (Dot.get(meta || {}, 'decimals') > 0) {
        throw new StackableUnitDecimalsException()
      }

      // Can't create stackable units AND provide amount
      if (amount > 0) {
        throw new StackableUnitAmountException()
      }

      // Calculating amount based on Unit IDs
      amount = units.length
      meta.splittable = 1
      meta.decimals = 0
      meta.tokenUnits = JSON.stringify(units.map(u => typeof u === 'string'
        ? new TokenUnit(u, u, {}).toData()
        : Array.isArray(u)
          ? new TokenUnit(u[0], u[1] ?? u[0], u[2] || {}).toData()
          : u.toData()))
    }

    // Creating the wallet that will receive the new tokens
    const recipientWallet = new Wallet({
      secret: this.getSecret(),
      bundle: this.getBundle(),
      token,
      batchId,
      mlKemParameterSet: this.getMlKemParameterSet(),
      otsVersion: this.getOtsVersion()
    })

    /**
     * @type {MutationCreateToken}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationCreateToken
    })

    query.fillMolecule({
      recipientWallet,
      amount,
      meta: meta || {}
    })

    return await this.executeQuery(query)
  }

  /**
   * Creates a new rule with the specified parameters.
   *
   * @param {string} metaType - The type of the metadata associated with the rule.
   * @param {string} metaId - The ID of the metadata associated with the rule.
   * @param {object} rule - The rule object.
   * @param {object} [policy={}] - The policy object. (optional)
   * @returns {Promise<ResponseCreateRule>} - A promise that resolves to the created rule.
   */
  async createRule ({
    metaType,
    metaId,
    rule,
    policy = {}
  }) {
    /**
     * @type {MutationCreateRule}
     */
    const query = await this.createMoleculeMutation({
        mutationClass: MutationCreateRule,
        molecule: await this.createMolecule({
          secret: this.getSecret()
        })
      }
    )

    query.fillMolecule({
      metaType,
      metaId,
      rule,
      policy
    })

    return await this.executeQuery(query)
  }

  /**
   * Builds and executes a molecule to convey new metadata to the ledger
   *
   * @param {string} metaType - The type of the metadata entry.
   * @param {string} metaId - The ID of the metadata entry.
   * @param {object|array} meta - The metadata object.
   * @param {object} [policy={}] - The policy object.
   * @returns {Promise<ResponseCreateMeta>} - A Promise that resolves with the created metadata entry.
   */
  async createMeta ({
    metaType,
    metaId,
    meta = null,
    policy = {}
  }) {
    /**
     * @type {MutationCreateMeta}
     */
    const query = await this.createMoleculeMutation({
        mutationClass: MutationCreateMeta,
        molecule: await this.createMolecule({
          secret: this.getSecret()
        })
      }
    )

    const metas = meta || {}

    query.fillMolecule({
      metaType,
      metaId,
      meta: metas,
      policy
    })

    return await this.executeQuery(query)
  }

  /**
   * Builds and executes a molecule to register a peer node via P-isotope
   *
   * @param {string} host - The peer host URL to register
   * @returns {Promise<ResponsePeering>} - A Promise that resolves with the peering response.
   */
  async registerPeer ({
    host
  }) {
    /**
     * @type {MutationPeering}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationPeering,
      molecule: await this.createMolecule({
        secret: this.getSecret()
      })
    })

    query.fillMolecule({
      host
    })

    return await this.executeQuery(query)
  }

  /**
   * Builds and executes a molecule to submit an append request via A-isotope
   *
   * @param {string} metaType - The target MetaType to append to
   * @param {string} metaId - The target MetaId to append to
   * @param {string} action - The action to perform
   * @param {object} [meta={}] - Additional metadata
   * @returns {Promise<ResponseAppendRequest>} - A Promise that resolves with the append request response.
   */
  async appendRequest ({
    metaType,
    metaId,
    action,
    meta = {}
  }) {
    /**
     * @type {MutationAppendRequest}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationAppendRequest,
      molecule: await this.createMolecule({
        secret: this.getSecret()
      })
    })

    query.fillMolecule({
      metaType,
      metaId,
      action,
      meta
    })

    return await this.executeQuery(query)
  }

  /**
   * Builds and executes a molecule to create a new identifier on the ledger
   *
   * @param {string} type - The type of the identifier.
   * @param {string} contact - The contact associated with the identifier.
   * @param {string} code - The code for the identifier.
   * @returns {Promise<ResponseCreateIdentifier>} - A promise that resolves to the created identifier.
   */
  async createIdentifier ({
    type,
    contact,
    code
  }) {
    /**
     * @type {MutationCreateIdentifier}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationCreateIdentifier
    })

    query.fillMolecule({
      type,
      contact,
      code
    })

    return await this.executeQuery(query)
  }

  /**
   * Links an identifier to the current wallet bundle
   *
   * @param {string} type - The type of the identifier.
   * @param {string} contact - The contact associated with the identifier.
   * @returns {Promise<ResponseLinkIdentifier>} - A promise that resolves to the link result.
   */
  async linkIdentifier ({
    type,
    contact
  }) {
    const query = this.createQuery(MutationLinkIdentifier)
    return await this.executeQuery(query, {
      bundle: this.getBundle(),
      type,
      content: contact
    })
  }

  /**
   * Creates a policy for a given metaType and metaId.
   *
   * @param {Object} options - The options for creating the policy.
   * @param {string} options.metaType - The type of the meta.
   * @param {string} options.metaId - The ID of the meta.
   * @param {Object} [options.policy={}] - The policy object.
   * @returns {Promise<*>} - A promise that resolves with the result of the execution.
   */
  async createPolicy ({
    metaType,
    metaId,
    policy = {}
  }) {
    // Create a molecule. F-3 (E2E gauntlet 2026-06-02): the ContinuID-rejection bug
    // here was NOT this construction — it was molecule.addPolicyAtom() signing the
    // R-isotope atom from a fresh random wallet (now fixed in Molecule.addPolicyAtom
    // to use this.sourceWallet). A policy is a policy-only R-atom (no rules), so this
    // path is kept as-is: routing through createRule with an empty rule list would
    // fail the SDK's own `Check::isotopeR() - No rules!` validation.
    const molecule = await this.createMolecule({})
    molecule.addPolicyAtom({
      metaType,
      metaId,
      meta: {},
      policy
    })
    molecule.addContinuIdAtom()
    molecule.signChecked({
      bundle: this.getBundle()
    })

    // Create & execute a mutation
    const query = await this.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule
    })
    return await this.executeQuery(query)
  }

  /**
   * Queries the policy based on the provided metaType and metaId.
   *
   * @param {string} metaType - The type of the meta.
   * @param {string} metaId - The ID of the meta.
   * @returns {Promise<ResponsePolicy>} - A Promise that resolves to the query result.
   */
  async queryPolicy ({
    metaType,
    metaId
  }) {
    const query = this.createQuery(QueryPolicy)
    return await this.executeQuery(query, {
      metaType,
      metaId
    })
  }

  /**
   * Queries wallets based on the provided parameters.
   *
   * @param {object} options - The options for querying wallets.
   * @param {string|null} options.bundle - The bundle to query wallets for.
   * @param {string|null} options.token - The token to query wallets for.
   * @param {boolean} [options.unspent=true] - Whether to include unspent wallets or not.
   *
   * @returns {Promise<ResponseWalletList>} - A promise that resolves to the response payload of the query.
   */
  queryWallets ({
    bundle = null,
    token = null,
    unspent = true
  }) {
    this.log('info', `KnishIOClient::queryWallets() - Querying wallets${ bundle ? ` for ${ bundle }` : '' }...`)

    /**
     * @type {QueryWalletList}
     */
    const walletQuery = this.createQuery(QueryWalletList)

    return this.executeQuery(walletQuery, {
      bundleHash: bundle || this.getBundle(),
      token,
      unspent
    })
      .then((response) => {
        return response.payload()
      })
  }

  /**
   * Queries wallet bundle metadata.
   *
   * @param {Object} options - The options for the query.
   * @param {string|null} options.bundle - The bundle to query. Default is null.
   * @param {string|null} options.fields - The fields to retrieve. Default is null.
   * @param {boolean} options.raw - Whether to return the raw response or the payload. Default is false.
   * @returns {Promise<ResponseWalletBundle|{}|null>} - A promise that resolves to the response or payload.
   */
  queryBundle ({
    bundle = null,
    fields = null,
    raw = false
  }) {
    this.log('info', `KnishIOClient::queryBundle() - Querying wallet bundle metadata${ bundle ? ` for ${ bundle }` : '' }...`)

    // Bundle default init & to array convertion
    if (!bundle) {
      bundle = this.getBundle()
    }
    if (typeof bundle === 'string') {
      bundle = [bundle]
    }

    /**
     * @type {QueryWalletBundle}
     */
    const query = this.createQuery(QueryWalletBundle)
    return this.executeQuery(query, { bundleHashes: bundle })
      .then((/** ResponseWalletBundle */ response) => {
        return raw ? response : response.payload()
      })
  }

  /**
   * Queries the ledger for the next ContinuId wallet
   *
   * @param {String} bundle - The bundle hash used in the query.
   * @param {String|null} [token=null] - Only return a wallet of this token (e.g. 'USER'). Without
   *   it the validator falls back to the bundle's newest wallet of any token when the bundle has
   *   no ContinuID pointer yet.
   * @returns {Promise<ResponseContinuId>} - A promise that resolves to the result of the query.
   */
  async queryContinuId ({
    bundle,
    token = null
  }) {
    /**
     * @type {QueryContinuId}
     */
    const query = this.createQuery(QueryContinuId)

    return this.executeQuery(query, token ? { bundle, token } : { bundle })
  }

  /**
   * Requests tokens for a specific recipient or for the current wallet bundle.
   *
   * @param {Object} options - The options for the token request.
   * @param {string} options.token - The token slug.
   * @param {string|Wallet} [options.to] - The recipient of the tokens. If not provided, tokens will be requested for the current wallet bundle.
   * @param {number|null} [options.amount=null] - The amount of tokens to request. If not provided and `options.units` are provided, the amount will be calculated based on the number of
   * units.
   * @param {Array} [options.units=[]] - The array of unit IDs. If provided, the amount will be calculated based on the length of `options.units`.
   * @param {Object|null} [options.meta=null] - Additional metadata for the token request.
   * @param {string|null} [options.batchId=null] - The batch ID for the token request. If not provided and the token is stackable, a new batch ID will be generated.
   *
   * @returns {Promise<ResponseRequestTokens>} - A promise that resolves with the response from the token request.
   *
   * @throws {BatchIdException} - When a non-stackable token is used and `options.batchId` is not null.
   * @throws {StackableUnitAmountException} - When both `options.units` and `options.amount` are provided for stackable tokens.
   */
  async requestTokens ({
    token,
    to,
    amount = null,
    units = [],
    meta = null,
    batchId = null
  }) {
    let metaType,
      metaId

    meta = meta || {}

    // Get a token & init is Stackable flag for batch ID initialization
    const queryToken = this.createQuery(QueryToken)
    const tokenResponse = await this.executeQuery(queryToken, {
      slug: token
    })
    const isStackable = Dot.get(tokenResponse.data(), '0.fungibility') === 'stackable'

    // NON-stackable tokens & batch ID is NOT NULL - error
    if (!isStackable && batchId !== null) {
      throw new BatchIdException('Expected Batch ID = null for non-stackable tokens.')
    }
    // Stackable tokens & batch ID is NULL - generate new one
    if (isStackable && batchId === null) {
      batchId = generateBatchId({})
    }

    // Calculate amount & set meta key
    if (units.length > 0) {
      // Can't move stackable units AND provide amount
      if (amount > 0) {
        throw new StackableUnitAmountException()
      }

      // Calculating amount based on Unit IDs
      amount = units.length
      meta.tokenUnits = JSON.stringify(units)
    }

    // Are we specifying a specific recipient?
    if (to) {
      // If the recipient is provided as an object, try to figure out the actual recipient
      if (Object.prototype.toString.call(to) === '[object String]') {
        if (Wallet.isBundleHash(to)) {
          metaType = 'walletBundle'
          metaId = to
        } else {
          to = Wallet.create({
            secret: to,
            token,
            mlKemParameterSet: this.getMlKemParameterSet(),
            otsVersion: this.getOtsVersion()
          })
        }
      }

      // If recipient is a Wallet, we need to help the node triangulate
      // the transfer by providing position and bundle hash
      if (to instanceof Wallet) {
        metaType = 'wallet'
        meta.position = to.position
        meta.bundle = to.bundle
        metaId = to.address
      }
    } else {
      // No recipient, so request tokens for ourselves
      metaType = 'walletBundle'
      metaId = this.getBundle()
    }

    /**
     * @type {MutationRequestTokens}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationRequestTokens
    })

    query.fillMolecule({
      token,
      amount,
      metaType,
      metaId,
      meta,
      batchId
    })

    return await this.executeQuery(query)
  }

  /**
   * Claims a shadow wallet for a given token.
   *
   * @param {string} token - The token for which to claim the shadow wallet.
   * @param {string|null} batchId - The batch ID of the shadow wallet. When omitted, the first shadow wallet
   *   `queryWallets({ token })` returns is claimed; the validator rejects a claim without a batch ID.
   * @param {string|null} molecule - The molecule associated with the shadow wallet (optional).
   *
   * @returns {Promise<ResponseClaimShadowWallet>} - A promise that resolves to the result of the claim operation.
   * @throws {WalletShadowException} - If no batch ID is given and the token has no shadow wallet.
   */
  async claimShadowWallet ({
    token,
    batchId = null,
    molecule = null
  }) {
    if (!batchId) {
      const shadowWallets = ((await this.queryWallets({ token })) || []).filter(wallet => wallet.isShadow())
      if (!shadowWallets.length) {
        throw new WalletShadowException(`KnishIOClient::claimShadowWallet() - No shadow wallets found for token ${ token }`)
      }
      batchId = shadowWallets[0].batchId
    }

    /**
     * @type {MutationClaimShadowWallet}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationClaimShadowWallet,
      molecule
    })

    query.fillMolecule({
      token,
      batchId,
      otsVersion: this.getOtsVersion()
    })

    return await this.executeQuery(query)
  }

  /**
   * Claims all shadow wallets for a given token.
   *
   * @param {Object} options - The options for claiming shadow wallets.
   * @param {string} options.token - The token to claim shadow wallets for.
   * @returns {Promise<*>} - A promise that resolves to an array of responses from claiming shadow wallets.
   * @throws {WalletShadowException} - If the shadow wallet list is invalid or if a non-shadow wallet is found.
   */
  async claimShadowWallets ({
    token
  }) {
    // --- Get & check a shadow wallet list
    const shadowWallets = await this.queryWallets({ token })
    if (!shadowWallets || !Array.isArray(shadowWallets)) {
      throw new WalletShadowException()
    }

    shadowWallets.forEach(shadowWallet => {
      if (!shadowWallet.isShadow()) {
        throw new WalletShadowException()
      }
    })
    // ----

    const responses = []
    for (const shadowWallet of shadowWallets) {
      responses.push(await this.claimShadowWallet({
        token,
        batchId: shadowWallet.batchId
      }))
    }
    return responses
  }

  /**
   * Transfers tokens from one wallet to another.
   *
   * @param {Object} options - The transfer options.
   * @param {string} options.bundleHash - The bundle hash of the source wallet.
   * @param {string} options.token - The token to transfer.
   * @param {number} [options.amount=null] - The amount of tokens to transfer. Not required if units are provided.
   * @param {Array} [options.units=[]] - An array of units to transfer. Overrides the amount if provided.
   * @param {string} [options.batchId=null] - The batch ID for the recipient wallet.
   * @param {Object} [options.sourceWallet=null] - The source wallet object. If not provided, it will be queried.
   *
   * @returns {Promise} - A Promise that resolves to the transaction result.
   *
   * @throws {StackableUnitAmountException} - If both amount and units are provided.
   * @throws {TransferBalanceException} - If the source wallet does not have enough balance.
   */
  async transferToken ({
    bundleHash,
    token,
    amount = null,
    units = [],
    batchId = null,
    sourceWallet = null
  }) {
    // Calculate amount & set meta key
    if (units.length > 0) {
      // Can't move stackable units AND provide amount
      if (amount > 0) {
        throw new StackableUnitAmountException()
      }

      amount = units.length
    }

    // Get a source wallet
    if (sourceWallet === null) {
      sourceWallet = await this.querySourceWallet({
        token,
        amount
      })
    }

    // Do you have enough tokens?
    if (sourceWallet === null || Decimal.cmp(sourceWallet.balance, amount) < 0) {
      throw new TransferBalanceException()
    }

    // Attempt to get the recipient's wallet, if not provided
    const recipientWallet = Wallet.create({
      bundle: bundleHash,
      token,
      mlKemParameterSet: this.getMlKemParameterSet()
    })

    // Compute the batch ID for the recipient
    // (typically used by stackable tokens)
    if (batchId !== null) {
      recipientWallet.batchId = batchId
    } else {
      recipientWallet.initBatchId({
        sourceWallet
      })
    }

    // Create a remainder from the source wallet
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // --- Token units splitting
    sourceWallet.splitUnits(
      units,
      remainderWallet,
      recipientWallet
    )
    // ---

    // Build the molecule itself
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    /**
     * @type {MutationTransferTokens}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationTransferTokens,
      molecule
    })

    query.fillMolecule({
      recipientWallet,
      amount
    })

    return await this.executeQuery(query)
  }

  /**
   * Transfers tokens from one source wallet to MULTIPLE recipients in a single molecule.
   *
   * One molecule funds N recipients (WP line 544: "utilizing the sender's Wallet to fund multiple
   * recipients with one transaction"). Each recipient receives its own amount and, for stackable
   * tokens, its own subset of token units. The source is fully drained and the unsent change
   * returns via the remainder atom (UTXO), so the V-atoms conserve. Single-recipient transfers
   * should keep using transferToken(); this is its N-recipient generalization.
   *
   * @param {Object} options - The transfer options.
   * @param {string} options.token - The token to transfer.
   * @param {Array} options.recipients - [{ bundleHash, amount?, units?, batchId? }] per recipient.
   * @param {Object} [options.sourceWallet=null] - The source wallet; queried if not provided.
   *
   * @returns {Promise} - A Promise that resolves to the transaction result.
   *
   * @throws {StackableUnitAmountException} - If a recipient provides both amount and units.
   * @throws {TransferBalanceException} - If the source wallet does not have enough balance.
   */
  async transferTokens ({
    token,
    recipients,
    sourceWallet = null
  }) {
    // Per-recipient amount: units.length for stackable, else the explicit amount
    const amounts = recipients.map(recipient => {
      const units = recipient.units || []
      if (units.length > 0) {
        // Can't move stackable units AND provide amount
        if (recipient.amount > 0) {
          throw new StackableUnitAmountException()
        }
        return units.length
      }
      return recipient.amount || 0
    })
    const total = amounts.reduce((sum, value) => sum + value, 0)

    // Get a source wallet (loads its token units)
    if (sourceWallet === null) {
      sourceWallet = await this.querySourceWallet({
        token,
        amount: total
      })
    }

    // Do you have enough tokens?
    if (sourceWallet === null || Decimal.cmp(sourceWallet.balance, total) < 0) {
      throw new TransferBalanceException()
    }

    // Build a shadow recipient wallet per recipient, each with its own batch ID
    const recipientWallets = recipients.map(recipient => {
      const recipientWallet = Wallet.create({
        bundle: recipient.bundleHash,
        token,
        mlKemParameterSet: this.getMlKemParameterSet()
      })

      // Compute the batch ID for the recipient (typically used by stackable tokens)
      if (recipient.batchId !== undefined && recipient.batchId !== null) {
        recipientWallet.batchId = recipient.batchId
      } else {
        recipientWallet.initBatchId({
          sourceWallet
        })
      }

      return recipientWallet
    })

    // Create a remainder from the source wallet
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // --- Token units splitting (N-way): source keeps the union, each recipient its subset,
    //     remainder the kept units
    sourceWallet.splitUnitsMulti(
      recipients.map(recipient => recipient.units || []),
      recipientWallets,
      remainderWallet
    )
    // ---

    // Build the molecule itself
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    /**
     * @type {MutationTransferTokens}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationTransferTokens,
      molecule
    })

    query.fillMoleculeMulti({
      recipientWallets,
      amounts
    })

    return await this.executeQuery(query)
  }

  /**
   * Deposits buffer token into the source wallet.
   *
   * @param {Object} options - The options for depositing buffer token.
   * @param {string} options.tokenSlug - The slug of the token to deposit.
   * @param {number} options.amount - The amount of token to deposit.
   * @param {Object} options.tradeRates - The trade rates for the deposit.
   * @param {Wallet|null} options.sourceWallet - The source wallet for the deposit. If not provided, a source wallet will be queried.
   *
   * @returns {Promise<*>} - A promise that resolves with the result of the deposit.
   */
  async depositBufferToken ({
    tokenSlug,
    amount,
    tradeRates,
    sourceWallet = null
  }) {
    // Get a source wallet
    if (sourceWallet === null) {
      sourceWallet = await this.querySourceWallet({
        token: tokenSlug,
        amount
      })
    }

    // Remainder wallet
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // Build the molecule itself
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    /**
     * @type {MutationDepositBufferToken}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationDepositBufferToken,
      molecule
    })
    query.fillMolecule({
      amount,
      tradeRates
    })
    return await this.executeQuery(query)
  }

  /**
   * Withdraws buffer tokens back to this identity (contract 9.6): the source is the
   * identity's buffer wallet, and the change goes to a fresh remainder position.
   *
   * @param {Object} options - The options for withdrawing buffer tokens.
   * @param {string} options.tokenSlug - The token slug.
   * @param {number} options.amount - The amount of tokens to withdraw.
   * @param {Object} [options.sourceWallet=null] - The buffer wallet to withdraw from. If not provided, the identity's buffer balance wallet is queried.
   * @returns {Promise<Object>} A promise that resolves to the result of the withdrawal transaction.
   */
  async withdrawBufferToken ({
    tokenSlug,
    amount,
    sourceWallet = null
  }) {
    // Get the buffer wallet
    if (sourceWallet === null) {
      sourceWallet = await this.querySourceWallet({
        token: tokenSlug,
        amount,
        type: 'buffer'
      })
    }

    // The remainder takes a fresh position: the source position is consumed by signing
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // Build the molecule itself
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    /**
     * @type {MutationWithdrawBufferToken}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationWithdrawBufferToken,
      molecule
    })
    const recipients = {}
    recipients[this.getBundle()] = amount
    query.fillMolecule({
      recipients
    })
    return await this.executeQuery(query)
  }

  /**
   * Builds and executes a molecule to destroy the specified Token units
   *
   * @param {string} token
   * @param {number|null} amount
   * @param {array|null} units
   * @param {Wallet|null} sourceWallet
   * @return {Promise<unknown>}
   */
  async burnTokens ({
    token,
    amount = null,
    units = [],
    sourceWallet = null
  }) {
    // Get a source wallet
    if (sourceWallet === null) {
      sourceWallet = await this.querySourceWallet({
        token,
        amount
      })
    }

    // Remainder wallet
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // Calculate amount & set meta key
    if (units.length > 0) {
      // Can't burn stackable units AND provide amount
      if (amount > 0) {
        throw new StackableUnitAmountException()
      }

      // Calculating amount based on Unit IDs
      amount = units.length

      // --- Token units splitting
      sourceWallet.splitUnits(
        units,
        remainderWallet
      )
      // ---
    }

    // Create a molecule
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    molecule.burnToken({ amount })
    molecule.signChecked({
      bundle: this.getBundle(),
      senderWallet: sourceWallet
    })

    // Create & execute a mutation
    const query = await this.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule
    })
    return this.executeQuery(query)
  }

  /**
   * Mints more supply of an existing token this identity created (contract 9.1). The
   * supply is credited to the identity's existing wallet for the token, or to a new one.
   *
   * @param {string} token
   * @param {number|null} amount - the fungible amount; with units, null or the unit count
   * @param {array} units - new token units as [id, name, metas] triples (stackable tokens)
   * @param {Wallet|null} sourceWallet - the wallet to credit; queried when not given
   * @return {Promise<unknown>}
   */
  async replenishToken ({
    token,
    amount = null,
    units = [],
    sourceWallet = null
  }) {
    if (units.length === 0) {
      if (!(Number(amount) > 0)) {
        throw new NegativeAmountException('KnishIOClient::replenishToken() - Amount to replenish must be positive!')
      }

      // A stackable token is replenished with new units, never with a bare amount
      const tokenResponse = await this.executeQuery(this.createQuery(QueryToken), {
        slug: token
      })
      if (Dot.get(tokenResponse.data(), '0.fungibility') === 'stackable') {
        throw new StackableUnitAmountException('KnishIOClient::replenishToken() - Replenishing a stackable token requires token units!')
      }
    }

    // The credited wallet: the identity's existing wallet for the token, or a new one
    let creditedWallet = sourceWallet
    if (creditedWallet === null) {
      creditedWallet = (await this.queryBalance({ token })).payload()
      if (creditedWallet) {
        this.bindOwnWalletOtsVersion(creditedWallet)
      }
    }
    if (!creditedWallet) {
      creditedWallet = Wallet.create({
        secret: this.getSecret(),
        token,
        mlKemParameterSet: this.getMlKemParameterSet(),
        otsVersion: this.getOtsVersion()
      })
    }

    // Signed by the identity's USER wallet, like createToken
    const molecule = await this.createMolecule({})
    molecule.replenishToken({
      creditedWallet,
      amount,
      units
    })
    molecule.signChecked({
      bundle: this.getBundle()
    })

    // Create & execute a mutation
    const query = await this.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule
    })
    return this.executeQuery(query)
  }

  /**
   * Fuses stackable token units of this identity into one new unit (contract 9.2).
   *
   * @param {string} bundleHash - the bundle receiving the new unit
   * @param {string} tokenSlug - the stackable token
   * @param {TokenUnit|string} newTokenUnit - the new unit (a string is used as id and name)
   * @param {string[]} fusedTokenUnitIds - the unit ids to fuse (at least two)
   * @param {Wallet|null} sourceWallet - the wallet holding the units; queried when not given
   * @returns {Promise<*>}
   */
  async fuseToken ({
    bundleHash,
    tokenSlug,
    newTokenUnit,
    fusedTokenUnitIds,
    sourceWallet = null
  }) {
    if (sourceWallet === null) {
      sourceWallet = (await this.queryBalance({ token: tokenSlug })).payload()
      if (sourceWallet) {
        this.bindOwnWalletOtsVersion(sourceWallet)
      }
    }
    if (!sourceWallet) {
      throw new TransferBalanceException('Source wallet is missing or invalid.')
    }

    // The new unit goes to a fresh own wallet, or to the recipient bundle
    const recipientWallet = bundleHash === this.getBundle()
      ? Wallet.create({
        secret: this.getSecret(),
        token: tokenSlug,
        mlKemParameterSet: this.getMlKemParameterSet(),
        otsVersion: this.getOtsVersion()
      })
      : Wallet.create({
        bundle: bundleHash,
        token: tokenSlug,
        mlKemParameterSet: this.getMlKemParameterSet()
      })
    recipientWallet.initBatchId({ sourceWallet })

    // Remainder wallet
    const remainderWallet = sourceWallet.createRemainder(this.getSecret(), this.getOtsVersion())

    // Create a molecule
    const molecule = await this.createMolecule({
      sourceWallet,
      remainderWallet
    })
    molecule.fuseToken({
      fusedTokenUnitIds,
      newTokenUnit,
      recipientWallet
    })
    molecule.signChecked({
      bundle: this.getBundle(),
      senderWallet: sourceWallet
    })

    // Create & execute a mutation
    const query = await this.createMoleculeMutation({
      mutationClass: MutationProposeMolecule,
      molecule
    })
    return this.executeQuery(query)
  }

  /**
   * Requests a guest authentication token using the fingerprint of the user.
   * @param {Object} options - The options for the guest authentication token request.
   * @param {string} options.cellSlug - The slug of the cell to request the token for.
   * @param {boolean} options.encrypt - Indicates whether the session should be encrypted.
   * @returns {Promise<ResponseRequestAuthorizationGuest>} - A promise that resolves to the response of the guest authentication token request.
   */
  async requestGuestAuthToken ({
    cellSlug,
    encrypt
  }) {
    this.setCellSlug(cellSlug)
    return this.$__trackLogin(() => this.$__guestLogin({ cellSlug, encrypt }))
  }

  /**
   * @param {string|null} cellSlug
   * @param {boolean} encrypt
   * @param {boolean} switchEncryption - also encrypt the client's requests as requested here
   * @returns {Promise<ResponseRequestAuthorizationGuest>}
   */
  async $__guestLogin ({ cellSlug, encrypt, switchEncryption = false }) {
    // A guest signs nothing, so it does not wait for any writes
    if (!this.$__isSession) {
      const session = this.$__openSession()
      session.$__beginSession(this.$__client.getUri())
      return session.$__guestLogin({ cellSlug, encrypt, switchEncryption })
    }

    this.$__isLoggingIn = true
    try {
      // Create a wallet for encryption
      const wallet = new Wallet({
        secret: generateSecret(await this.getFingerprint()),
        token: 'AUTH',
        mlKemParameterSet: this.getMlKemParameterSet(),
        otsVersion: this.getOtsVersion()
      })

      /**
       * @type {MutationRequestAuthorizationGuest}
       */
      const query = await this.createQuery(MutationRequestAuthorizationGuest)

      const variables = {
        cellSlug,
        pubkey: wallet.pubkey,
        encrypt
      }

      /**
       * @type {ResponseRequestAuthorizationGuest}
       */
      const response = await this.executeQuery(query, variables)

      // Did the authorization molecule get accepted?
      if (response.success()) {
        // Create & set an auth token from the response data
        // Map server payload field names to AuthToken constructor names (expiresAt/pubkey)
        const authToken = AuthToken.create({
          token: response.token(),
          expiresAt: response.expiresAt(),
          pubkey: response.pubKey(),
          // The mutation does not select `encrypt`; without it in the reply, the requested mode applies
          encrypt: String(response.encrypt() ?? encrypt) === 'true'
        }, wallet)
        this.setAuthToken(authToken)
      } else {
        throw new AuthorizationRejectedException(`KnishIOClient::requestGuestAuthToken() - Authorization attempt rejected by ledger. Reason: ${ response.reason() }`)
      }

      if (switchEncryption) {
        this.$__switchSessionEncryption(encrypt)
      }
      return response
    } finally {
      this.$__isLoggingIn = false
    }
  }

  /**
   * Request a profile auth token
   *
   * A returning identity signs from the USER wallet registered at its ContinuID pointer: validator
   * 0.5.0 marks only such a token proven, and only a proven token reads and subscribes to
   * permissioned and private cells. A first login (no pointer) signs from a fresh AUTH wallet, and
   * so does a single fallback when the ledger rejects the pointer-signed attempt. In no other case
   * does a login use an AUTH wallet.
   *
   * @param secret
   * @param encrypt
   * @returns {Promise<ResponseRequestAuthorization>}
   * @throws {WalletCredentialException} when the secret does not derive the pointer wallet under
   *   either OTS version. Nothing is signed or sent.
   * @throws {UnknownOutcomeException} when a login may have been sent but no verdict on it was
   *   received. Resolve it before logging in again.
   */
  async requestProfileAuthToken ({
    secret,
    encrypt
  }) {
    return this.$__trackLogin(() => this.$__profileLogin({ secret, encrypt }))
  }

  /**
   * @param {string} secret
   * @return {Wallet} an AUTH wallet at a random position
   */
  $__createAuthWallet (secret) {
    return new Wallet({
      secret,
      token: 'AUTH',
      mlKemParameterSet: this.getMlKemParameterSet(),
      otsVersion: this.getOtsVersion()
    })
  }

  /**
   * Signs an authorization molecule from the given wallet and sends it
   *
   * @param {string} secret
   * @param {Wallet} wallet
   * @param {boolean} encrypt
   * @return {Promise<ResponseRequestAuthorization>}
   */
  async $__authorize ({ secret, wallet, encrypt }) {
    const molecule = await this.createMolecule({
      secret,
      sourceWallet: wallet
    })

    /**
     * @type {MutationRequestAuthorization}
     */
    const query = await this.createMoleculeMutation({
      mutationClass: MutationRequestAuthorization,
      molecule
    })

    // PQ-transport Phase E (cycle 163): convey the source wallet's ML-KEM public key as a
    // SIGNED `walletPubkey` meta on the U-atom (fillMolecule → initAuthorization → sign), so the
    // validator can encrypt CipherHash responses back to THIS wallet (the one that decrypts them).
    // Signed → tamper-proof. Only when present (PQ-capable wallet).
    const authMeta = { encrypt: (encrypt ? 'true' : 'false') }
    if (wallet.pubkey) {
      authMeta.walletPubkey = wallet.pubkey
    }
    query.fillMolecule({ meta: authMeta })

    return this.executeQuery(query)
  }

  /**
   * Creates an auth token from the reply to an accepted authorization. Maps the server payload field
   * names (time/key) to AuthToken constructor names (expiresAt/pubkey).
   *
   * @param {ResponseRequestAuthorization} response
   * @param {Wallet} wallet - the wallet that signed it
   * @return {AuthToken}
   */
  $__createAuthToken (response, wallet) {
    return AuthToken.create({
      token: response.token(),
      expiresAt: response.expiresAt(),
      pubkey: response.pubKey(),
      encrypt: response.encrypt()
    }, wallet)
  }

  /**
   * @param {string} secret
   * @param {boolean} encrypt
   * @param {boolean} switchEncryption - also encrypt the client's requests as requested here
   * @param {boolean} onlyIfNeeded - do nothing if another login got a valid token in the meantime
   * @returns {Promise<ResponseRequestAuthorization|null>}
   */
  async $__profileLogin ({ secret, encrypt, switchEncryption = false, onlyIfNeeded = false }) {
    if (!this.$__isSession) {
      this.setSecret(secret)
      return this.$__own(
        session => session.$__profileLogin({ secret, encrypt, switchEncryption, onlyIfNeeded }),
        { isLogin: true }
      )
    }

    if (onlyIfNeeded && this.$__liveToken(this.getUri())) {
      return null
    }

    this.$__isLoggingIn = true
    try {
      this.$__secret = secret

      const authorize = async (wallet) => {
        const response = await this.$__authorize({ secret, wallet, encrypt })

        if (response.success()) {
          this.setAuthToken(this.$__createAuthToken(response, wallet))
          this.lastMoleculeQuery = null
          if (switchEncryption) {
            this.$__switchSessionEncryption(encrypt)
          }
        }

        return response
      }

      const continuId = await this.$__readHead()

      if (continuId) {
        // Throws unless the secret derives the pointer wallet at OTS version 1 or 2
        const { otsVersion } = this.bindOwnWalletOtsVersion(continuId)
        const response = await authorize(new Wallet({
          secret,
          token: 'USER',
          position: continuId.position,
          mlKemParameterSet: this.getMlKemParameterSet(),
          otsVersion
        }))

        if (response.success()) {
          this.log('info', `KnishIOClient::requestProfileAuthToken() - Authorization signed from the ContinuID pointer ${ continuId.position }.`)
          return response
        }

        this.log('warn', `KnishIOClient::requestProfileAuthToken() - Authorization signed from the ContinuID pointer was rejected (${ response.reason() }); retrying once from an AUTH wallet...`)
      }

      const response = await authorize(this.$__createAuthWallet(secret))

      if (!response.success()) {
        throw withHandle(new AuthorizationRejectedException(`KnishIOClient::requestProfileAuthToken() - Authorization attempt rejected by ledger. Reason: ${ response.reason() }`), response.handle())
      }

      this.log('info', 'KnishIOClient::requestProfileAuthToken() - Authorization signed from a fresh AUTH wallet.')

      return response
    } finally {
      this.$__isLoggingIn = false
    }
  }

  /**
   * Switches the encryption of this session, and of its client unless that has moved on to another
   * identity
   *
   * @param {boolean} encrypt
   */
  $__switchSessionEncryption (encrypt) {
    this.switchEncryption(encrypt)
    if (this.$__isCurrent()) {
      this.$__origin.switchEncryption(encrypt)
    }
  }

  /**
   * Request an auth token (guest or profile)
   *
   * @param secret
   * @param seed
   * @param cellSlug
   * @param encrypt
   * @param {boolean} onlyIfNeeded - do nothing, and return null, if a login that was still running
   *   got a valid token for this identity
   * @returns {Promise<ResponseRequestAuthorizationGuest|ResponseRequestAuthorization|null>}
   * @throws {UnknownOutcomeException} see requestProfileAuthToken()
   */
  async requestAuthToken ({
    secret = null,
    seed = null,
    cellSlug = null,
    encrypt = false,
    onlyIfNeeded = false
  }) {
    // SDK versions 2 and below do not utilize an authorization token
    if (this.$__serverSdkVersion < 3) {
      this.log('warn', 'KnishIOClient::authorize() - Server SDK version does not require an authorization...')
      return null
    }

    return this.$__trackLogin(async () => {
      // Generate a secret from the seed if it has been passed
      if (secret === null && seed) {
        secret = generateSecret(seed)
      }

      // Set cell slug if it has been passed
      if (cellSlug) {
        this.setCellSlug(cellSlug)
      }

      // Retrieve secret from storage provider if available
      if (secret === null && this.$__secretStorage && this.$__bundle) {
        secret = await this.$__secretStorage.retrieveSecret(this.$__bundle)
      }

      // Authorized user or guest
      const response = secret
        ? await this.$__profileLogin({ secret, encrypt, switchEncryption: true, onlyIfNeeded })
        : await this.$__guestLogin({ cellSlug, encrypt, switchEncryption: true })

      this.log('info', 'KnishIOClient::authorize() - Successfully retrieved auth token.')

      // Return full response
      return response
    })
  }

  /**
   * Sets the auth token
   *
   * @param {AuthToken} authToken
   */
  setAuthToken (authToken) {
    // An empty auth token
    if (!authToken) {
      this.log('info', 'KnishIOClient::setAuthToken() - authToken object is empty.')
      return
    }

    // Refuse a validator key that does not match the pinned fingerprint before the token is stored
    const authData = authToken.getAuthData()
    this.$__checkValidatorKey(authData.pubkey)

    const uri = this.getUri()
    if (this.$__isSession && !this.$__isCurrent()) {
      // The client serves another identity by now: the token stays in this session
      this.$__authTokenObjects = { ...this.$__authTokenObjects }
    }

    // Save auth token object to global list
    this.$__authTokenObjects[uri] = authToken

    // Set auth data to GraphQL client
    this.$__client.setAuthData(authData)

    // Save a full auth token object with expireAt key
    this.$__authToken = authToken

    if (this.$__isSession && this.$__isCurrent()) {
      const origin = this.$__origin
      origin.$__client.setUri(uri)
      origin.$__client.setAuthData(authData)
      origin.$__authToken = authToken
    }
  }

  /**
   * Returns the current authorization token
   *
   * @return {AuthToken}
   */
  getAuthToken () {
    return this.$__authToken
  }

  /**
   * Writes the specified message to the console.
   * @param {string} level
   * @param {string} message
   */
  log (level, message) {
    if (this.$__logging) {
      switch (level) {
        case 'info':
          console.info(message)
          break
        case 'warn':
          console.warn(message)
          break
        case 'error':
          console.error(message)
          break
        default:
          console.log(message)
      }
    }
  }
}

// These read the ledger, sign a molecule and send it. Each call runs as a whole while no other one
// signs for the same identity, and takes a `signal` besides its own options: aborting it before the
// molecule is signed cancels the call without signing or sending anything.
const SIGNING_OPERATIONS = [
  'createWallet',
  'createToken',
  'createRule',
  'createMeta',
  'registerPeer',
  'appendRequest',
  'createIdentifier',
  'createPolicy',
  'requestTokens',
  'claimShadowWallet',
  'claimShadowWallets',
  'transferToken',
  'transferTokens',
  'depositBufferToken',
  'withdrawBufferToken',
  'burnTokens',
  'replenishToken',
  'fuseToken'
]

for (const name of SIGNING_OPERATIONS) {
  const operation = KnishIOClient.prototype[name]
  Object.defineProperty(KnishIOClient.prototype, name, {
    configurable: true,
    writable: true,
    value: async function (options) {
      return this.$__isSession
        ? operation.call(this, options)
        : this.$__own(session => operation.call(session, options), { signal: options?.signal })
    }
  })
}

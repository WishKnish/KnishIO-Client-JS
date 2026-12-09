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

// Standard base64 with canonical padding; the validator's ML-KEM key is decoded strictly
const STRICT_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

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
    allowPlaintextSubscriptions = false
  }) {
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
      allowPlaintextSubscriptions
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
    allowPlaintextSubscriptions = false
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
    this.$__authTokenObjects = {}
    this.$__authInProcess = false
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
      allowPlaintextSubscriptions
    })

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
    if (!this.client().getSocketUri()) {
      throw new CodeException('KnishIOClient::subscribe() - Socket client not initialized!')
    }
    return this.client()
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
    this.$__capabilityCache = {}
    this.$__defaultRequestPolicy = null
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
   * Sets the endpoint URI for this session
   *
   * @param {string|object} uri
   */
  setUri (uri) {
    this.$__uris = typeof uri === 'object' ? uri : [uri]

    // If client exists, update its URI with a random one from the new array
    if (this.$__client) {
      const randomUri = this.getRandomUri()
      this.$__client.setUri(randomUri)
    }
  }

  /**
   * Sets the WebSocket (subscription) endpoint for this session.
   *
   * `setUri()` only updates the HTTP endpoint; the subscription socket is built once
   * at construction from the `socket.socketUri` passed in. This lets a caller re-point
   * the socket when the endpoint changes (F-8a, E2E gauntlet 2026-06-02).
   *
   * @param {string} socketUri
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
   * Returns the GraphQL client class session
   *
   * @return {UrqlClientWrapper}
   */
  client () {
    if (!this.$__authInProcess) {
      const randomUri = this.getRandomUri()
      this.$__client.setUri(randomUri)

      // Try to get stored auth token object
      const authTokenObject = this.$__authTokenObjects[randomUri]

      // Not authorized - try to do it
      if (!authTokenObject) {
        this.requestAuthToken({
          secret: this.$__secret,
          cellSlug: this.$__cellSlug,
          encrypt: this.$__encrypt
        }).catch(err => {
          this.log('warn', `KnishIOClient::client() - Background authorization failed: ${ err.message }`)
        })
      } else {
        // Use stored authorization data
        this.$__applyAuthData(authTokenObject.getAuthData())
      }
    }
    return this.$__client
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
    this.$__bundle = this.hashSecret(secret, 'setSecret')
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
      this.$__bundle = bundleHash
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
   * Retrieves this session's wallet used for signing the next Molecule
   *
   * @return {Promise<*|Wallet|null>}
   */
  async getSourceWallet () {
    let sourceWallet = (await this.queryContinuId({
      bundle: this.getBundle()
    })).payload()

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
   * Instantiates a new Molecule and prepares this client session to operate on it
   *
   * @param secret
   * @param bundle
   * @param sourceWallet
   * @param remainderWallet
   * @return {Promise<Molecule>}
   */
  async createMolecule ({
    secret = null,
    bundle = null,
    sourceWallet = null,
    remainderWallet = null
  }) {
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
    // For non-USER source wallets (V/B isotopes), capture the current USER
    // ContinuID position BEFORE overwriting the client's remainder wallet.
    // This position is needed by addContinuIdAtom() for previousPosition metadata.
    let continuIdPosition = null
    if (sourceWallet && sourceWallet.token !== 'USER') {
      if (this.lastMoleculeQuery &&
        this.getRemainderWallet() &&
        this.getRemainderWallet().token === 'USER' &&
        this.lastMoleculeQuery.response() &&
        this.lastMoleculeQuery.response().success()
      ) {
        // Carry-forward: use last successful USER remainder wallet position
        continuIdPosition = this.getRemainderWallet().position
      } else {
        // Query server for current ContinuID position (only the position is needed here, so the
        // head wallet is not re-keyed); a bundle without a ContinuID gets a fresh position
        const continuId = (await this.queryContinuId({
          bundle: this.getBundle()
        })).payload()
        continuIdPosition = continuId ? continuId.position : Wallet.generatePosition()
      }
    }

    // Sets the source wallet as the last remainder wallet (to maintain ContinuID)
    if (!sourceWallet &&
      this.lastMoleculeQuery &&
      this.getRemainderWallet().token === 'USER' &&
      this.lastMoleculeQuery.response() &&
      this.lastMoleculeQuery.response().success()
    ) {
      sourceWallet = this.getRemainderWallet()
    }

    // Unable to use last remainder wallet; Figure out what wallet to use:
    if (sourceWallet === null) {
      sourceWallet = await this.getSourceWallet()
    }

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

    return new Molecule({
      secret,
      bundle,
      sourceWallet,
      remainderWallet: this.getRemainderWallet(),
      cellSlug: this.getCellSlug(),
      version: this.getServerSdkVersion(),
      continuIdPosition,
      mlKemParameterSet: this.getMlKemParameterSet(),
      minOtsVersion: this.getOtsVersion()
    })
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

    const mutation = new MutationClass(this.client(), this, _molecule)

    if (!(mutation instanceof MutationProposeMolecule)) {
      throw new CodeException(`${ this.constructor.name }::createMoleculeMutation() - This method only accepts MutationProposeMolecule!`)
    }

    this.lastMoleculeQuery = mutation

    return mutation
  }

  /**
   *
   * @param query
   * @param variables
   * @returns {Promise<*>}
   */
  async executeQuery (query, variables = null, context = {}) {
    // Check and refresh authorization token if needed
    // Guard with $__authInProcess to prevent concurrent auth requests
    if (this.$__authToken && this.$__authToken.isExpired() && !this.$__authInProcess) {
      this.log('info', 'KnishIOClient::executeQuery() - Access token is expired. Getting new one...')
      const authSecret = this.$__secret || (await this.retrieveSecret()) || ''
      await this.requestAuthToken({
        secret: authSecret,
        cellSlug: this.$__cellSlug,
        encrypt: this.$__encrypt
      })
    }

    // Create a new AbortController for this query
    const abortController = new AbortController()
    const queryKey = JSON.stringify({
      query: query.$__query,
      variables
    })
    this.abortControllers.set(queryKey, abortController)

    try {
      // Apply the client-level default request policy when neither the caller
      // nor the query's own createQueryContext specifies one, so a long-lived
      // server/sync client (defaultRequestPolicy:'network-only') never serves a
      // stale cache-first read. Precedence: a query's own createQueryContext
      // (e.g. ContinuId's network-only, applied in Query.execute's merge) >
      // per-call context.requestPolicy > this client default > urql default.
      const requestContext = { ...context }
      if (this.$__defaultRequestPolicy && !requestContext.requestPolicy) {
        requestContext.requestPolicy = this.$__defaultRequestPolicy
      }

      // Use the existing query execution method, but add the abort signal
      const result = await query.execute({
        variables,
        context: {
          fetchOptions: {
            signal: abortController.signal
          },
          ...requestContext
        }
      })

      // Remove the AbortController after the query is complete
      this.abortControllers.delete(queryKey)

      return result
    } catch (error) {
      if (error.name === 'AbortError') {
        this.log('warn', 'Query was cancelled')
      } else {
        throw error
      }
    }
  }

  cancelQuery (query, variables = null) {
    const queryKey = JSON.stringify({
      query: query.$__query,
      variables
    })
    const controller = this.abortControllers.get(queryKey)
    if (controller) {
      controller.abort()
      this.abortControllers.delete(queryKey)
    }
  }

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
    molecule.sign({
      bundle: this.getBundle()
    })
    molecule.check()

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
    molecule.sign({
      bundle: this.getBundle()
    })
    molecule.check(sourceWallet)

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
    molecule.sign({
      bundle: this.getBundle()
    })
    molecule.check()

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
    molecule.sign({
      bundle: this.getBundle()
    })
    molecule.check(sourceWallet)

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
    // Mark the login in progress so client() does not start a second one. Restore the previous
    // value afterwards: when requestAuthToken is the caller, it clears the flag itself.
    const previous = this.$__authInProcess
    this.$__authInProcess = true

    try {
      this.setCellSlug(cellSlug)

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
      const response = await query.execute({ variables })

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

      return response
    } finally {
      this.$__authInProcess = previous
    }
  }

  /**
   * Request a profile auth token
   *
   * A returning identity signs from the USER wallet registered at its ContinuID pointer: validator
   * 0.5.0 marks only such a token proven, and only a proven token reads and subscribes to
   * permissioned and private cells. A first login (no pointer) signs from a fresh AUTH wallet, and
   * so does a single fallback when the ledger rejects the pointer-signed attempt.
   *
   * @param secret
   * @param encrypt
   * @returns {Promise<ResponseRequestAuthorization>}
   */
  async requestProfileAuthToken ({
    secret,
    encrypt
  }) {
    // Mark the login in progress so client() does not start a second one. Restore the previous
    // value afterwards: when requestAuthToken is the caller, it clears the flag itself.
    const previous = this.$__authInProcess
    this.$__authInProcess = true

    try {
      this.setSecret(secret)

      const authorize = async (wallet) => {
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

        /**
         * @type {ResponseRequestAuthorization}
         */
        const response = await query.execute({})

        if (response.success()) {
          // Create & set an auth token from the response data
          // Map server payload field names (time/key) to AuthToken constructor names (expiresAt/pubkey)
          const authToken = AuthToken.create({
            token: response.token(),
            expiresAt: response.expiresAt(),
            pubkey: response.pubKey(),
            encrypt: response.encrypt()
          }, wallet)
          this.setAuthToken(authToken)
          this.lastMoleculeQuery = null
        }

        return response
      }

      // The token filter matters: without it a bundle with no pointer yet falls back to its newest
      // wallet of any token.
      const continuId = (await this.queryContinuId({
        bundle: this.getBundle(),
        token: 'USER'
      })).payload()

      if (continuId && continuId.token === 'USER' && continuId.position) {
        // The pointer wallet's OTS version is the one its ledger address was derived at
        const pointerOtsVersion = continuId.address
          ? Wallet.detectOtsVersion({
            secret,
            token: 'USER',
            position: continuId.position,
            address: continuId.address,
            preferred: this.getOtsVersion()
          })
          : this.getOtsVersion()

        if (pointerOtsVersion === null) {
          this.log('warn', `KnishIOClient::requestProfileAuthToken() - ContinuID wallet ${ continuId.address } is not derived from this secret at position ${ continuId.position }; signing from an AUTH wallet...`)
        } else {
          const pointerWallet = new Wallet({
            secret,
            token: 'USER',
            position: continuId.position,
            mlKemParameterSet: this.getMlKemParameterSet(),
            otsVersion: pointerOtsVersion
          })
          const response = await authorize(pointerWallet)

          if (response.success()) {
            this.log('info', `KnishIOClient::requestProfileAuthToken() - Authorization signed from the ContinuID pointer ${ continuId.position }.`)
            return response
          }

          this.log('warn', `KnishIOClient::requestProfileAuthToken() - Authorization signed from the ContinuID pointer was rejected (${ response.reason() }); retrying once from an AUTH wallet...`)
        }
      }

      const response = await authorize(new Wallet({
        secret,
        token: 'AUTH',
        mlKemParameterSet: this.getMlKemParameterSet(),
        otsVersion: this.getOtsVersion()
      }))

      if (!response.success()) {
        throw new AuthorizationRejectedException(`KnishIOClient::requestProfileAuthToken() - Authorization attempt rejected by ledger. Reason: ${ response.reason() }`)
      }

      this.log('info', 'KnishIOClient::requestProfileAuthToken() - Authorization signed from a fresh AUTH wallet.')

      return response
    } finally {
      this.$__authInProcess = previous
    }
  }

  /**
   * Request an auth token (guest or profile)
   *
   * @param secret
   * @param seed
   * @param cellSlug
   * @param encrypt
   * @returns {Promise<ResponseRequestAuthorizationGuest|ResponseRequestAuthorization|null>}
   */
  async requestAuthToken ({
    secret = null,
    seed = null,
    cellSlug = null,
    encrypt = false
  }) {
    // SDK versions 2 and below do not utilize an authorization token
    if (this.$__serverSdkVersion < 3) {
      this.log('warn', 'KnishIOClient::authorize() - Server SDK version does not require an authorization...')
      return null
    }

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

    // Auth in process...
    this.$__authInProcess = true

    try {
      // Auth token response
      let response

      // Authorized user
      if (secret) {
        response = await this.requestProfileAuthToken({
          secret,
          encrypt
        })
      } else {
        // Guest
        response = await this.requestGuestAuthToken({
          cellSlug,
          encrypt
        })
      }

      // Set auth token
      this.log('info', `KnishIOClient::authorize() - Successfully retrieved auth token ${ this.$__authToken.getToken() }...`)

      // Switch encryption mode if it has been changed
      this.switchEncryption(encrypt)

      // Return full response
      return response
    } finally {
      // Auth process is stopped, whether the login succeeded or not
      this.$__authInProcess = false
    }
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

    // Save auth token object to global list
    this.$__authTokenObjects[this.getUri()] = authToken

    // Set auth data to GraphQL client
    this.client().setAuthData(authData)

    // Save a full auth token object with expireAt key
    this.$__authToken = authToken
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

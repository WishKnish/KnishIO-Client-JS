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
import Atom from './Atom.js'
import AtomMeta from './AtomMeta.js'
import Wallet from './Wallet.js'
import JsSHA from 'jssha'
import * as kcore from './libraries/kcore.js'
import {
  chunkSubstr,
  hexToBase64
} from './libraries/strings.js'
import CheckMolecule from './libraries/CheckMolecule.js'
import {
  generateBatchId,
  generateBundleHash
} from './libraries/crypto.js'
import Rule from './instance/Rules/Rule.js'
import AtomsMissingException from './exception/AtomsMissingException.js'
import BalanceInsufficientException from './exception/BalanceInsufficientException.js'
import NegativeAmountException from './exception/NegativeAmountException.js'
import SignatureMalformedException from './exception/SignatureMalformedException.js'
import StackableUnitAmountException from './exception/StackableUnitAmountException.js'
import TransferBalanceException from './exception/TransferBalanceException.js'
import TokenUnit from './TokenUnit.js'
import versions from './versions/index.js'

// Bundle of the burn (token destruction) wallet
const BURN_BUNDLE = '0000000000000000000000000000000000000000000000000000000000000000'

/**
 * Molecule class used for committing changes to the ledger
 */
export default class Molecule {
  /**
   * Class constructor
   *
   * @param {string|null} secret
   * @param {string|null} bundle
   * @param {Wallet|null} sourceWallet
   * @param {Wallet|null} remainderWallet
   * @param {string|null} cellSlug
   * @param {string|number|null} version
   * @param {number} minOtsVersion - lowest OTS version for the wallets this molecule creates for
   *   its signer (1 or 2); see successorOtsVersion()
   */
  constructor ({
    secret = null,
    bundle = null,
    sourceWallet = null,
    remainderWallet = null,
    cellSlug = null,
    version = null,
    continuIdPosition = null,
    mlKemParameterSet = null,
    minOtsVersion = 1
  }) {
    this.mlKemParameterSet = mlKemParameterSet || (sourceWallet && sourceWallet.mlKemParameterSet) || 1024
    this.minOtsVersion = Wallet.checkedOtsVersion(minOtsVersion)
    this.status = null
    this.molecularHash = null
    this.createdAt = String(+new Date())
    this.cellSlugOrigin = this.cellSlug = cellSlug
    this.secret = secret
    this.bundle = bundle
    this.sourceWallet = sourceWallet
    this.continuIdPosition = continuIdPosition
    this.atoms = []
    this.parentHashes = []
    if (version !== null && Object.prototype.hasOwnProperty.call(versions, version)) {
      this.version = String(version)
    }

    // Set the remainder wallet for this transaction
    if (remainderWallet || sourceWallet) {
      this.remainderWallet = remainderWallet || Wallet.create({
        secret,
        bundle,
        token: sourceWallet.token,
        batchId: sourceWallet.batchId,
        characters: sourceWallet.characters,
        mlKemParameterSet: this.mlKemParameterSet,
        otsVersion: this.successorOtsVersion()
      })
    }
  }

  /**
   * Sets parent molecular hashes for DAG linkage
   *
   * @param {string[]} hashes - Array of parent molecular hash strings
   * @return {Molecule} this instance for chaining
   */
  withParentHashes (hashes) {
    this.parentHashes = Array.isArray(hashes) ? [...hashes] : []
    return this
  }

  /**
   * OTS version this molecule signs with: its source wallet's (docs/OTS_V2_SPECIFICATION.md),
   * or 1 without a source wallet.
   *
   * @return {number}
   */
  signingOtsVersion () {
    return (this.sourceWallet && this.sourceWallet.otsVersion) || 1
  }

  /**
   * OTS version of the wallets this molecule creates for its signer (remainder, ContinuID,
   * buffer): the higher of the signing version and minOtsVersion.
   *
   * @return {number}
   */
  successorOtsVersion () {
    return Math.max(this.signingOtsVersion(), this.minOtsVersion)
  }

  /**
   * Returns the cell slug delimiter
   *
   * @return {string}
   */
  get cellSlugDelimiter () {
    return '.'
  }

  /**
   * Filters the atoms array by the supplied isotope list
   *
   * @param {string|array} isotopes
   * @param {array} atoms
   * @returns {*[]}
   */
  static isotopeFilter (isotopes, atoms) {
    if (!Array.isArray(isotopes)) {
      isotopes = [isotopes]
    }
    return atoms.filter(atom => isotopes.includes(atom.isotope))
  }

  /**
   * Generates the next atomic index
   *
   * @param {array} atoms
   * @return {number}
   */
  static generateNextAtomIndex (atoms) {
    return atoms.length
  }

  /**
   * Converts a JSON object into a Molecule Structure instance
   *
   * @param {string} json
   * @return {object}
   * @throws {AtomsMissingException}
   */
  static jsonToObject (json) {
    const target = Object.assign(new Molecule({}), JSON.parse(json))
    const properties = Object.keys(new Molecule({}))

    if (!Array.isArray(target.atoms)) {
      throw new AtomsMissingException()
    }

    for (const index in Object.keys(target.atoms)) {
      target.atoms[index] = Atom.jsonToObject(JSON.stringify(target.atoms[index]))

      for (const property of ['position', 'walletAddress', 'isotope']) {
        if (target.atoms[index].isotope.toLowerCase() !== 'r' && (typeof target.atoms[index][property] === 'undefined' || target.atoms[index][property] === null)) {
          throw new AtomsMissingException('MolecularStructure::jsonToObject() - Required Atom properties are missing!')
        }
      }
    }

    for (const property in target) {
      if (Object.prototype.hasOwnProperty.call(target, property) && !properties.includes(property)) {
        delete target[property]
      }
    }

    target.atoms = Atom.sortAtoms(target.atoms)

    return target
  }

  /**
   * Accept a string of letters and numbers, and outputs a collection of decimals representing each
   * character according to a pre-defined dictionary. Input string would typically be 64-character
   * hexadecimal string featuring numbers from 0 to 9 and characters from a to f - a total of 15
   * unique symbols. To ensure that string has an even number of symbols, convert it to Base 17
   * (adding G as a possible symbol). Map each symbol to integer values as follows:
   *  0   1   2   3   4   5   6   7  8  9  a   b   c   d   e   f   g
   * -8  -7  -6  -5  -4  -3  -2  -1  0  1  2   3   4   5   6   7   8
   *
   * @param {string} hash
   * @return {array}
   */
  static enumerate (hash) {
    const mapped = {
      0: -8,
      1: -7,
      2: -6,
      3: -5,
      4: -4,
      5: -3,
      6: -2,
      7: -1,
      8: 0,
      9: 1,
      a: 2,
      b: 3,
      c: 4,
      d: 5,
      e: 6,
      f: 7,
      g: 8
    }
    const target = []
    const hashList = hash.toLowerCase().split('')

    for (let index = 0, len = hashList.length; index < len; ++index) {
      const symbol = hashList[index]

      if (typeof mapped[symbol] !== 'undefined') {
        target[index] = mapped[symbol]
      }
    }

    return target
  }

  /**
   * Normalize enumerated string to ensure that the total sum of all symbols is exactly zero. This
   * ensures that exactly 50% of the WOTS+ key is leaked with each usage, ensuring predictable key
   * safety:
   * The sum of each symbol within Hm shall be presented by m
   *  While m0 iterate across that set’s integers as Im:
   *    If m0 and Im>-8 , let Im=Im-1
   *    If m<0 and Im<8 , let Im=Im+1
   *    If m=0, stop the iteration
   *
   * @param {array} mappedHashArray
   * @return {array}
   */
  static normalize (mappedHashArray) {
    let total = mappedHashArray.reduce((total, num) => total + num)

    const totalCondition = total < 0

    while (total < 0 || total > 0) {
      for (const index of Object.keys(mappedHashArray)) {
        const condition = totalCondition ? mappedHashArray[index] < 8 : mappedHashArray[index] > -8

        if (condition) {
          if (totalCondition) {
            ++mappedHashArray[index]
            ++total
          } else {
            --mappedHashArray[index]
            --total
          }

          if (total === 0) {
            break
          }
        }
      }
    }

    return mappedHashArray
  }

  /**
   *
   * @param isotopes
   * @returns {*[]}
   */
  getIsotopes (isotopes) {
    return Molecule.isotopeFilter(isotopes, this.atoms)
  }

  /**
   * Generates the next atomic index
   *
   * @return {number}
   */
  generateIndex () {
    return Molecule.generateNextAtomIndex(this.atoms)
  }

  /**
   * Fills a Molecule's properties with the provided object
   *
   * @param {Molecule} molecule
   */
  fill (molecule) {
    for (const key of Object.keys(molecule)) {
      this[key] = molecule[key]
    }
  }

  /**
   *
   * @param {Atom} atom
   * @returns {Molecule}
   */
  addAtom (atom) {
    // Reset the molecular hash
    this.molecularHash = null

    // Set atom's index
    atom.index = this.generateIndex()
    atom.version = this.version

    // Add atom
    this.atoms.push(atom)

    // Sort atoms
    this.atoms = Atom.sortAtoms(this.atoms)

    return this
  }

  /**
   * Add user remainder atom for ContinuID
   *
   * @return {Molecule}
   */
  addContinuIdAtom () {
    // If remainder wallet is not USER token, create a new USER remainder wallet
    if (!this.remainderWallet || this.remainderWallet.token !== 'USER') {
      this.remainderWallet = Wallet.create({
        secret: this.secret,
        bundle: this.bundle,
        mlKemParameterSet: this.mlKemParameterSet,
        otsVersion: this.successorOtsVersion()
      })
    }

    // ContinuID metadata for chain integrity validation (matching Rust SDK GAP-07-002).
    // These are atom meta fields (not core fields), so they don't affect molecular hash.
    const continuIdMeta = {}

    // previousPosition: the current USER ContinuID position being consumed.
    // For non-USER source wallets (V/B isotopes), use the explicitly passed
    // continuIdPosition from createMolecule() instead of the TOKEN wallet position.
    if (this.continuIdPosition) {
      continuIdMeta.previousPosition = this.continuIdPosition
    } else if (this.sourceWallet && this.sourceWallet.position) {
      continuIdMeta.previousPosition = this.sourceWallet.position
    }

    // pubkey: ML-KEM public key for encrypted communication
    if (this.remainderWallet.pubkey) {
      continuIdMeta.pubkey = this.remainderWallet.pubkey
    }

    // characters: encoding format for the wallet
    if (this.remainderWallet.characters) {
      continuIdMeta.characters = this.remainderWallet.characters
    }

    this.addAtom(Atom.create({
      isotope: 'I',
      wallet: this.remainderWallet,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle,
      meta: new AtomMeta(continuIdMeta)
    }))
    return this
  }

  /**
   *
   * @param {string} metaType
   * @param {string} metaId
   * @param {object} meta
   * @param {object} policy
   *
   * @return {Molecule}
   */
  addPolicyAtom ({
    metaType,
    metaId,
    meta = {},
    policy = {}
  }) {
    // AtomMeta object initialization
    const atomMeta = new AtomMeta(meta)
    atomMeta.addPolicy(policy)

    // F-3 (E2E gauntlet 2026-06-02): sign the policy (R-isotope) atom from the
    // established ContinuID source wallet, NOT a freshly-derived Wallet.create() at a
    // random position. As the signing (first) atom in createPolicy(), a fresh-wallet
    // position is unknown to the validator → "ContinuID chain validation failed:
    // signing position … not found as wallet" (a different position each retry). This
    // mirrors createRule(), which adds its R-atom at this.sourceWallet.
    this.addAtom(Atom.create({
      wallet: this.sourceWallet,
      isotope: 'R',
      metaType,
      metaId,
      meta: atomMeta
    }))
    return this
  }

  /**
   * Fuses M >= 2 units of a stackable token held by the source wallet into ONE new unit
   * delivered to the recipient wallet (contract 9.2). Atoms, in order:
   *  0 V  source,     -B      tokenUnits = the fused units in source order (the SENT set)
   *  1 V  burn wallet, +(M-1) tokenUnits = the fused units except the last, caller order
   *  2 F  recipient,   +1     tokenUnits = [N], N.metas.fusedTokenUnits = all fused triples
   *  3 V  remainder,   +(B-M) tokenUnits = the source units minus the fused ones
   * No ContinuID atom: the source token wallet signs at its own position.
   *
   * @param {string[]} fusedTokenUnitIds - the unit ids to fuse, caller order
   * @param {TokenUnit|string} newTokenUnit - the new unit (a string is used as id and name)
   * @param {Wallet} recipientWallet - the wallet receiving the new unit
   * @returns {Molecule}
   */
  fuseToken ({
    fusedTokenUnitIds,
    newTokenUnit,
    recipientWallet
  }) {
    if (fusedTokenUnitIds.length < 2) {
      throw new TransferBalanceException('Token fusion requires at least two token units')
    }

    const sourceUnits = this.sourceWallet.tokenUnits
    const sourceUnitIds = sourceUnits.map(tokenUnit => tokenUnit.id)
    for (const tokenUnitId of fusedTokenUnitIds) {
      if (!sourceUnitIds.includes(tokenUnitId)) {
        throw new TransferBalanceException(`Fused token unit ID = ${ tokenUnitId } does not found in the source wallet.`)
      }
    }

    const newUnit = typeof newTokenUnit === 'string'
      ? new TokenUnit(newTokenUnit, newTokenUnit, {})
      : newTokenUnit
    if (sourceUnitIds.includes(newUnit.id)) {
      throw new TransferBalanceException('Token fusion unit id already exists in the source wallet')
    }

    const balance = Number(this.sourceWallet.balance)
    const fusedCount = fusedTokenUnitIds.length
    if (balance < fusedCount) {
      throw new BalanceInsufficientException()
    }

    // Fused units in caller order; SENT (source) and KEPT (remainder) sets in source order
    const fusedUnits = fusedTokenUnitIds.map(tokenUnitId => sourceUnits.find(tokenUnit => tokenUnit.id === tokenUnitId))
    this.sourceWallet.tokenUnits = sourceUnits.filter(tokenUnit => fusedTokenUnitIds.includes(tokenUnit.id))
    this.remainderWallet.tokenUnits = sourceUnits.filter(tokenUnit => !fusedTokenUnitIds.includes(tokenUnit.id))

    // Burn recipient built as burnToken() builds it; it takes all fused units but the last
    const burnWallet = new Wallet({
      bundle: BURN_BUNDLE,
      token: this.sourceWallet.token,
      mlKemParameterSet: this.mlKemParameterSet
    })
    burnWallet.initBatchId({ sourceWallet: this.sourceWallet })
    burnWallet.tokenUnits = fusedUnits.slice(0, -1)

    // The new unit records every fused unit; the last one is absorbed by the F atom
    recipientWallet.tokenUnits = [
      new TokenUnit(newUnit.id, newUnit.name, {
        ...newUnit.metas,
        fusedTokenUnits: fusedUnits.map(tokenUnit => tokenUnit.toData())
      })
    ]

    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.sourceWallet,
      value: -balance
    }))

    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: burnWallet,
      value: fusedCount - 1,
      metaType: 'walletBundle',
      metaId: BURN_BUNDLE
    }))

    this.addAtom(Atom.create({
      isotope: 'F',
      wallet: recipientWallet,
      value: 1,
      metaType: 'walletBundle',
      metaId: recipientWallet.bundle
    }))

    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.remainderWallet,
      value: balance - fusedCount,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle
    }))

    return this
  }

  /**
   * Burns some amount of tokens from a wallet
   *
   * @param {number} amount
   * @param {string|null} walletBundle
   * @return {Molecule}
   */
  burnToken ({
    amount,
    walletBundle = null
  }) {
    if (amount < 0.0) {
      throw new NegativeAmountException('Molecule::burnToken() - Amount to burn must be positive!')
    }

    if ((this.sourceWallet.balance - amount) < 0) {
      throw new BalanceInsufficientException()
    }

    // Create burn address wallet (null bundle = token destruction)
    const burnWallet = new Wallet({
      bundle: BURN_BUNDLE,
      token: this.sourceWallet.token,
      mlKemParameterSet: this.mlKemParameterSet
    })

    // V-atom 1: Debit full balance from source
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.sourceWallet,
      value: -this.sourceWallet.balance
    }))

    // V-atom 2: Credit burn amount to burn address
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: burnWallet,
      value: amount,
      metaType: 'walletBundle',
      metaId: burnWallet.bundle
    }))

    // V-atom 3: Remainder back to source identity
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.remainderWallet,
      value: this.sourceWallet.balance - amount,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle
    }))

    return this
  }

  /**
   * Mints more supply of an existing token (contract 9.1): a C atom signed by the source
   * (USER) wallet like the createToken C atom, then the ContinuID atom. Metas, in order:
   * action = add; address, position, pubkey of the credited wallet; batchId only when the
   * credited wallet has one; tokenUnits only when units are given.
   *
   * @param {Wallet} creditedWallet - the identity's wallet for the token that receives the supply
   * @param {number|null} amount - the fungible amount; with units, null or the unit count
   * @param {array} units - new token units as [id, name, metas] triples (stackable)
   * @return {Molecule}
   */
  replenishToken ({
    creditedWallet,
    amount = null,
    units = []
  }) {
    const tokenUnits = Wallet.getTokenUnits(units)
    if (tokenUnits.length > 0) {
      if (amount !== null && Number(amount) !== tokenUnits.length) {
        throw new StackableUnitAmountException()
      }
      amount = tokenUnits.length
    }

    if (!(Number(amount) > 0)) {
      throw new NegativeAmountException('Molecule::replenishToken() - Amount to replenish must be positive!')
    }

    const meta = {
      action: 'add',
      address: creditedWallet.address,
      position: creditedWallet.position,
      pubkey: creditedWallet.pubkey
    }
    if (creditedWallet.batchId) {
      meta.batchId = creditedWallet.batchId
    }
    if (tokenUnits.length > 0) {
      meta.tokenUnits = JSON.stringify(tokenUnits.map(tokenUnit => tokenUnit.toData()))
    }

    this.addAtom(Atom.create({
      isotope: 'C',
      wallet: this.sourceWallet,
      value: amount,
      metaType: 'token',
      metaId: creditedWallet.token,
      meta: new AtomMeta(meta),
      batchId: creditedWallet.batchId
    }))

    this.addContinuIdAtom()

    return this
  }

  /**
   * Initialize a V-type molecule to transfer value from one wallet to another, with a third,
   * regenerated wallet receiving the remainder
   *
   * @param {Wallet} recipientWallet
   * @param {number} amount
   * @return {Molecule}
   */
  initValue ({
    recipientWallet,
    amount
  }) {
    // Canonical token transfer (incl. stackable): a UTXO-style FULL-balance debit + remainder.
    // The source wallet is fully drained (-balance) and the change returns via the remainder atom,
    // so the 3 V-atoms conserve (sum == 0) and the validator's stackable full-drain guard accepts.
    // Per-unit (stackable) movement is layered by calling Wallet.splitUnits(units, remainder,
    // recipient) BEFORE this — there is no separate partial-debit transfer mode.
    if (this.sourceWallet.balance - amount < 0) {
      throw new BalanceInsufficientException()
    }

    // Initializing a new Atom to remove tokens from source (debit full balance)
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.sourceWallet,
      value: -this.sourceWallet.balance
    }))
    // Initializing a new Atom to add tokens to recipient
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: recipientWallet,
      value: amount,
      metaType: 'walletBundle',
      metaId: recipientWallet.bundle
    }))
    // Initializing a remainder atom
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.remainderWallet,
      value: this.sourceWallet.balance - amount,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle
    }))

    return this
  }

  /**
   * Multi-recipient value transfer (WP line 544: one molecule funds N recipients).
   *
   * Builds 1 source atom (full-balance debit, carrying the SENT union of all units) + one atom
   * per recipient (its amount + its own units, walletBundle-bonded) + 1 remainder atom (the KEPT
   * change). Conservation: -balance + Σ amounts + (balance - Σ amounts) == 0.
   *
   * Per-unit (stackable) routing is layered by calling Wallet.splitUnitsMulti(...) BEFORE this —
   * it sets the source's tokenUnits to the union, each recipient's to its subset, and the
   * remainder's to the kept units. The single-recipient initValue() is the N=1 special case.
   *
   * @param {Wallet[]} recipientWallets
   * @param {number[]} amounts - parallel to recipientWallets
   * @return {Molecule}
   */
  initValues ({
    recipientWallets,
    amounts
  }) {
    const total = amounts.reduce((sum, value) => sum + Number(value), 0)

    if (this.sourceWallet.balance - total < 0) {
      throw new BalanceInsufficientException()
    }

    // Source atom: debit the full balance (UTXO); carries the SENT union of all units
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.sourceWallet,
      value: -this.sourceWallet.balance
    }))

    // One atom per recipient: its amount + its own units, bonded to the recipient bundle
    recipientWallets.forEach((recipientWallet, index) => {
      this.addAtom(Atom.create({
        isotope: 'V',
        wallet: recipientWallet,
        value: amounts[index],
        metaType: 'walletBundle',
        metaId: recipientWallet.bundle
      }))
    })

    // Remainder atom: the change back to the sender; carries the KEPT units
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.remainderWallet,
      value: this.sourceWallet.balance - total,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle
    }))

    return this
  }

  /**
   *
   * @param amount
   * @param tradeRates
   */
  initDepositBuffer ({
    amount,
    tradeRates
  }) {
    if (this.sourceWallet.balance - amount < 0) {
      throw new BalanceInsufficientException()
    }

    // Create a buffer wallet
    const bufferWallet = Wallet.create({
      secret: this.secret,
      bundle: this.bundle,
      token: this.sourceWallet.token,
      batchId: this.sourceWallet.batchId,
      mlKemParameterSet: this.mlKemParameterSet,
      otsVersion: this.successorOtsVersion()
    })
    bufferWallet.tradeRates = tradeRates

    // Initializing a new Atom to remove tokens from source (debit full balance)
    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.sourceWallet,
      value: -this.sourceWallet.balance
    }))

    // Initializing a new Atom to add tokens to recipient
    this.addAtom(Atom.create({
      isotope: 'B',
      wallet: bufferWallet,
      value: amount,
      metaType: 'walletBundle',
      metaId: this.sourceWallet.bundle
    }))

    this.addAtom(Atom.create({
      isotope: 'V',
      wallet: this.remainderWallet,
      value: this.sourceWallet.balance - amount,
      metaType: 'walletBundle',
      metaId: this.sourceWallet.bundle
    }))

    return this
  }

  /**
   *
   * @param {{}} recipients
   * @returns {Molecule}
   */
  initWithdrawBuffer ({
    recipients
  }) {
    // Calculate final amount from all recipients
    let amount = 0
    for (const recipientAmount of Object.values(recipients || {})) {
      amount += recipientAmount
    }
    if (this.sourceWallet.balance - amount < 0) {
      throw new BalanceInsufficientException()
    }

    // Initializing a new Atom to remove tokens from source (debit full balance)
    this.addAtom(Atom.create({
      isotope: 'B',
      wallet: this.sourceWallet,
      value: -this.sourceWallet.balance,
      metaType: 'walletBundle',
      metaId: this.sourceWallet.bundle
    }))

    // Initializing a new Atom to add tokens to recipient
    for (const [recipientBundle, recipientAmount] of Object.entries(recipients || {})) {
      this.addAtom(new Atom({
        isotope: 'V',
        token: this.sourceWallet.token,
        value: recipientAmount,
        batchId: this.sourceWallet.batchId ? generateBatchId({}) : null,
        metaType: 'walletBundle',
        metaId: recipientBundle
      }))
    }

    this.addAtom(Atom.create({
      isotope: 'B',
      wallet: this.remainderWallet,
      value: this.sourceWallet.balance - amount,
      metaType: 'walletBundle',
      metaId: this.remainderWallet.bundle
    }))

    return this
  }

  /**
   * Initialize a C-type molecule to issue a new type of token
   *
   * @param {Wallet} recipientWallet - wallet receiving the tokens. Needs to be initialized for the new token beforehand.
   * @param {number} amount - how many of the token we are initially issuing (for fungible tokens only)
   * @param {array|object} meta - additional fields to configure the token
   * @return {Molecule}
   */
  initTokenCreation ({
    recipientWallet,
    amount,
    meta
  }) {
    const atomMeta = new AtomMeta(meta)
    atomMeta.setMetaWallet(recipientWallet)

    // The primary atom tells the ledger that a certain amount of the new token is being issued.
    this.addAtom(Atom.create({
      isotope: 'C',
      wallet: this.sourceWallet,
      value: amount,
      metaType: 'token',
      metaId: recipientWallet.token,
      meta: atomMeta,
      batchId: recipientWallet.batchId
    }))

    // User remainder atom
    this.addContinuIdAtom()

    return this
  }

  /**
   *
   * @param {string} metaType
   * @param {string} metaId
   * @param {object[]} rule,
   * @param {object} policy
   * @return {Molecule}
   */
  createRule ({
    metaType,
    metaId,
    rule,
    policy = {}
  }) {
    const $rules = []

    for (const $rule of rule) {
      $rules.push($rule instanceof Rule ? $rule : Rule.toObject($rule))
    }

    // Create atom meta with rules
    const atomMeta = new AtomMeta({
      rule: JSON.stringify($rules)
    })

    // Add policies to meta object
    atomMeta.addPolicy(policy)

    this.addAtom(Atom.create({
      isotope: 'R',
      wallet: this.sourceWallet,
      metaType,
      metaId,
      meta: atomMeta
    }))

    // User continuID atom
    this.addContinuIdAtom()

    return this
  }

  /**
   * Builds Atoms to define a new wallet on the ledger
   *
   * @param {Wallet} wallet
   * @param {AtomMeta|null} atomMeta
   * @return {Molecule}
   */
  initWalletCreation (wallet, atomMeta = null) {
    if (!atomMeta) {
      atomMeta = new AtomMeta()
    }
    atomMeta.setMetaWallet(wallet)
    const creationAtom = Atom.create({
      isotope: 'C',
      wallet: this.sourceWallet,
      metaType: 'wallet',
      metaId: wallet.address,
      meta: atomMeta,
      batchId: wallet.batchId
    })
    this.addAtom(creationAtom)
    this.addContinuIdAtom()

    return this
  }

  /**
   * Init shadow wallet claim
   *
   * @param wallet
   */
  initShadowWalletClaim (wallet) {
    const atomMeta = (new AtomMeta()).setShadowWalletClaim(true)
    return this.initWalletCreation(wallet, atomMeta)
  }

  /**
   * Builds Atoms to define a new identifier on the ledger
   *
   * @param {string} type - phone or email
   * @param {string} contact - phone number or email string
   * @param {string} code -
   *
   * @return {Molecule}
   */
  initIdentifierCreation ({
    type,
    contact,
    code
  }) {
    const meta = {
      code,
      hash: generateBundleHash(contact.trim(), 'Molecule::initIdentifierCreation')
    }

    this.addAtom(Atom.create({
      isotope: 'C',
      wallet: this.sourceWallet,
      metaType: 'identifier',
      metaId: type,
      meta: new AtomMeta(meta)
    }))

    this.addContinuIdAtom()

    return this
  }

  /**
   * Initialize an M-type molecule with the given data
   *
   * @param {array|object} meta
   * @param {string} metaType
   * @param {string} metaId
   * @param {object} policy
   * @return {Molecule}
   */
  initMeta ({
    meta,
    metaType,
    metaId,
    policy
  }) {
    // Initializing a new Atom to hold our metadata
    this.addAtom(Atom.create({
      isotope: 'M',
      wallet: this.sourceWallet,
      metaType,
      metaId,
      meta: new AtomMeta(meta)
    }))

    // Only add policy atom if policy is provided and not empty
    if (policy && Object.keys(policy).length > 0) {
      this.addPolicyAtom({
        metaType,
        metaId,
        meta,
        policy
      })
    }

    // User remainder atom
    this.addContinuIdAtom()

    return this
  }

  /**
   * Initialize a P-type molecule for peer registration
   *
   * @param {string} host - The peer host URL to register
   * @return {Molecule}
   */
  initPeering ({
    host
  }) {
    this.addAtom(Atom.create({
      isotope: 'P',
      wallet: this.sourceWallet,
      metaType: 'walletBundle',
      metaId: this.bundle,
      meta: new AtomMeta({ peerHost: host })
    }))

    this.addContinuIdAtom()

    return this
  }

  /**
   * Initialize an A-type molecule for an append request
   *
   * @param {string} metaType - The target MetaType to append to
   * @param {string} metaId - The target MetaId to append to
   * @param {string} action - The action to perform
   * @param {object} meta - Additional metadata
   * @return {Molecule}
   */
  initAppendRequest ({
    metaType,
    metaId,
    action,
    meta = {}
  }) {
    this.addAtom(Atom.create({
      isotope: 'A',
      wallet: this.sourceWallet,
      metaType,
      metaId,
      meta: new AtomMeta({ action, ...meta })
    }))

    this.addContinuIdAtom()

    return this
  }

  /**
   * Arranges atoms to request tokens from the node itself
   *
   * @param {string} token
   * @param {Number} amount
   * @param {string} metaType
   * @param {string} metaId
   * @param {array|object} meta
   * @param {string|null} batchId
   *
   * @return {Molecule}
   */
  initTokenRequest ({
    token,
    amount,
    metaType,
    metaId,
    meta = {},
    batchId = null
  }) {
    meta.token = token
    meta.amount = String(amount)

    this.addAtom(Atom.create({
      isotope: 'T',
      wallet: this.sourceWallet,
      value: amount,
      metaType,
      metaId,
      meta: new AtomMeta(meta),
      batchId
    }))

    // User remainder atom
    this.addContinuIdAtom()

    return this
  }

  /**
   * Arranges atoms to request an authorization token from the node
   *
   * @param {object} meta
   *
   * @return {Molecule}
   */
  initAuthorization ({ meta }) {
    this.addAtom(Atom.create({
      isotope: 'U',
      wallet: this.sourceWallet,
      meta: new AtomMeta(meta)
    }))

    // User remainder atom
    this.addContinuIdAtom()

    return this
  }

  /**
   * Creates a one-time signature for a molecule and breaks it up across multiple atoms within that
   * molecule. The signature is 1024 bytes (2048 hex, OTS v1) or 4096 bytes (8192 hex, OTS v2),
   * then compressed to base64.
   *
   * @param {string|null} bundle
   * @param {boolean} anonymous
   * @param {boolean} compressed
   * @return {string|null}
   * @throws {AtomsMissingException}
   * @throws {UnknownOutcomeException} when a client created this molecule and its key has already
   *   signed another one
   */
  sign ({
    bundle = null,
    anonymous = false,
    compressed = true
  } = {}) {
    // Do we have atoms?
    if (this.atoms.length === 0 || this.atoms.filter(atom => !(atom instanceof Atom)).length !== 0) {
      throw new AtomsMissingException()
    }

    // Derive the user's bundle
    if (!anonymous && !this.bundle) {
      this.bundle = bundle || generateBundleHash(this.secret, 'Molecule::sign')
    }

    // Hash atoms to get molecular hash
    this.molecularHash = Atom.hashAtoms({
      atoms: this.atoms
    })
    if (typeof this.molecularHash !== 'string' || !/^[0-9a-g]{64}$/.test(this.molecularHash)) {
      throw new SignatureMalformedException('Molecular hash must be 64 characters of [0-9a-g]')
    }

    // Signing atom
    const signingAtom = this.atoms[0]

    // Signing position is required
    if (!signingAtom.position) {
      throw new SignatureMalformedException('Signing wallet must have a position!')
    }
    // Set by a KnishIOClient on the molecules it creates or fills
    this.signingGuard?.beforeSigning(this)

    // Generate the private signing key for this molecule
    const key = Wallet.generateKey({
      secret: this.secret,
      token: signingAtom.token,
      position: signingAtom.position,
      otsVersion: this.signingOtsVersion()
    })
    // Subdivide Kk into segments of 128 hex characters: 16 (v1) or 64 (v2)
    const keyChunks = chunkSubstr(key, 128)
    // Convert Hm to numeric notation, and then normalize
    const normalizedHash = this.normalizedHash()

    // Building a one-time-signature: kcore advances every chain at once when it is available
    // and the inputs are eligible; otherwise the per-chunk SHAKE256 loop below does the same work.
    let signatureFragments = kcore.chainsHex(key, keyChunks.map((_, i) => 8 - normalizedHash[i]))

    if (signatureFragments === null) {
      signatureFragments = ''
      for (const index in keyChunks) {
        let workingChunk = keyChunks[index]

        for (let iterationCount = 0, condition = 8 - normalizedHash[index]; iterationCount < condition; iterationCount++) {
          workingChunk = (new JsSHA('SHAKE256', 'TEXT')).update(workingChunk).getHash('HEX', { outputLen: 512 })
        }
        signatureFragments += workingChunk
      }
    }

    // Compressing the OTS
    if (compressed) {
      signatureFragments = hexToBase64(signatureFragments)
    }

    // Chunking the signature across multiple atoms
    const chunkedSignature = chunkSubstr(signatureFragments, Math.ceil(signatureFragments.length / this.atoms.length))

    let lastPosition = null

    for (let chunkCount = 0, condition = chunkedSignature.length; chunkCount < condition; chunkCount++) {
      this.atoms[chunkCount].otsFragment = chunkedSignature[chunkCount]
      lastPosition = this.atoms[chunkCount].position
    }
    this.signingGuard?.afterSigning(this)

    return lastPosition
  }

  /**
   * Checks the contents, signs the molecule and checks the result. A key signs only once, so invalid
   * input has to be found before it is used.
   *
   * @param {object} options
   * @param {string|null} options.bundle
   * @param {Wallet|null} options.senderWallet - the wallet a transfer takes its value from
   */
  signChecked ({
    bundle = null,
    senderWallet = null
  } = {}) {
    new CheckMolecule(this, { isSigned: false }).verifyContents(senderWallet)
    this.sign({ bundle })
    this.check(senderWallet)
  }

  /**
   * Synchronous signing — identical to sign() since all operations are CPU-bound.
   * Provided for API parity with Rust SDK's sign_sync().
   *
   * @param {object} options
   * @param {string|null} options.bundle
   * @param {boolean} options.anonymous
   * @param {boolean} options.compressed
   * @return {string|null}
   */
  signSync (options = {}) {
    return this.sign(options)
  }

  /**
   * Returns the base cell slug portion
   *
   * @return {string}
   */
  cellSlugBase () {
    return (this.cellSlug || '').split(this.cellSlugDelimiter)[0]
  }

  /**
   * Returns JSON-ready object for cross-SDK compatibility (2025 JS best practices)
   *
   * Includes all necessary fields for cross-SDK validation while excluding sensitive data.
   * Follows 2025 JavaScript best practices with proper error handling and type safety.
   *
   * @param {Object} options - Serialization options
   * @param {boolean} options.includeValidationContext - Include sourceWallet/remainderWallet for validation (default: false)
   * @param {boolean} options.includeOtsFragments - Include OTS signature fragments (default: true)
   * @param {boolean} options.secureMode - Extra security checks (default: false)
   * @return {Object} JSON-serializable object
   * @throws {Error} If molecule is in invalid state for serialization
   */
  toJSON (options = {}) {
    const {
      includeValidationContext = false,
      includeOtsFragments = true
    } = options

    try {
      // Core molecule properties (server-compatible fields only)
      const serialized = {
        status: this.status,
        molecularHash: this.molecularHash,
        createdAt: this.createdAt,
        cellSlug: this.cellSlug,
        bundle: this.bundle,

        // Serialized atoms array with optional OTS fragments
        atoms: this.atoms.map(atom => atom.toJSON({
          includeOtsFragments
        }))
      }

      // Parent molecular hashes for DAG linkage (only include when non-empty
      // to maintain backward compatibility with servers that don't support it)
      if (this.parentHashes && this.parentHashes.length > 0) {
        serialized.parentHashes = this.parentHashes
      }

      // Extended context for Rust validator and local validation
      if (includeValidationContext) {
        serialized.cellSlugOrigin = this.cellSlugOrigin
        serialized.version = this.version

        if (this.sourceWallet) {
          serialized.sourceWallet = {
            address: this.sourceWallet.address,
            position: this.sourceWallet.position,
            token: this.sourceWallet.token,
            balance: this.sourceWallet.balance || '0',
            bundle: this.sourceWallet.bundle,
            batchId: this.sourceWallet.batchId || null,
            characters: this.sourceWallet.characters || 'BASE64',
            pubkey: this.sourceWallet.pubkey || null,
            tokenUnits: this.sourceWallet.tokenUnits || [],
            tradeRates: this.sourceWallet.tradeRates || {},
            molecules: this.sourceWallet.molecules || {}
          }
        }

        if (this.remainderWallet) {
          serialized.remainderWallet = {
            address: this.remainderWallet.address,
            position: this.remainderWallet.position,
            token: this.remainderWallet.token,
            balance: this.remainderWallet.balance || '0',
            bundle: this.remainderWallet.bundle,
            batchId: this.remainderWallet.batchId || null,
            characters: this.remainderWallet.characters || 'BASE64',
            pubkey: this.remainderWallet.pubkey || null,
            tokenUnits: this.remainderWallet.tokenUnits || [],
            tradeRates: this.remainderWallet.tradeRates || {},
            molecules: this.remainderWallet.molecules || {}
          }
        }
      }

      return serialized
    } catch (error) {
      throw new Error(`Molecule serialization failed: ${error.message}`)
    }
  }

  /**
   * Creates a Molecule instance from JSON data (2025 JS best practices)
   *
   * Handles cross-SDK deserialization with robust error handling and validation.
   * Essential for cross-platform molecule validation and compatibility testing.
   *
   * @param {string|Object} json - JSON string or object to deserialize
   * @param {Object} options - Deserialization options
   * @param {boolean} options.includeValidationContext - Reconstruct sourceWallet/remainderWallet (default: false)
   * @param {boolean} options.validateStructure - Validate required fields (default: true)
   * @return {Molecule} Reconstructed molecule instance
   * @throws {Error} If JSON is invalid or required fields are missing
   */
  static fromJSON (json, options = {}) {
    const {
      includeValidationContext = false,
      validateStructure = true
    } = options

    try {
      // Parse JSON safely
      const data = typeof json === 'string' ? JSON.parse(json) : json

      // Validate required fields in strict mode
      if (validateStructure) {
        if (!data.molecularHash || !Array.isArray(data.atoms)) {
          throw new Error('Invalid molecule data: missing molecularHash or atoms array')
        }
      }

      // Create minimal molecule instance (never include secret from JSON)
      const molecule = new Molecule({
        secret: null,
        bundle: data.bundle || null,
        cellSlug: data.cellSlug || null,
        version: data.version || null
      })

      // Populate core properties
      molecule.status = data.status
      molecule.molecularHash = data.molecularHash
      molecule.createdAt = data.createdAt || String(+new Date())
      molecule.cellSlugOrigin = data.cellSlugOrigin
      molecule.parentHashes = Array.isArray(data.parentHashes) ? [...data.parentHashes] : []

      // Reconstruct atoms array with proper Atom instances
      if (Array.isArray(data.atoms)) {
        molecule.atoms = data.atoms.map((atomData, index) => {
          try {
            return Atom.fromJSON(atomData)
          } catch (error) {
            throw new Error(`Failed to reconstruct atom ${index}: ${error.message}`)
          }
        })
      }

      // Reconstruct validation context if available and requested
      if (includeValidationContext) {
        if (data.sourceWallet) {
          // Create source wallet for validation (without secret for security)
          molecule.sourceWallet = new Wallet({
            secret: null,
            token: data.sourceWallet.token,
            position: data.sourceWallet.position,
            bundle: data.sourceWallet.bundle,
            batchId: data.sourceWallet.batchId,
            characters: data.sourceWallet.characters,
            mlKemParameterSet: molecule.mlKemParameterSet
          })

          // Set additional properties for validation context
          molecule.sourceWallet.balance = String(data.sourceWallet.balance != null ? data.sourceWallet.balance : 0)
          molecule.sourceWallet.address = data.sourceWallet.address
          if (data.sourceWallet.pubkey) {
            molecule.sourceWallet.pubkey = data.sourceWallet.pubkey
          }
          molecule.sourceWallet.tokenUnits = data.sourceWallet.tokenUnits || []
          molecule.sourceWallet.tradeRates = data.sourceWallet.tradeRates || {}
          molecule.sourceWallet.molecules = data.sourceWallet.molecules || {}
        }

        if (data.remainderWallet) {
          // Create remainder wallet for validation (without secret for security)
          molecule.remainderWallet = new Wallet({
            secret: null,
            token: data.remainderWallet.token,
            position: data.remainderWallet.position,
            bundle: data.remainderWallet.bundle,
            batchId: data.remainderWallet.batchId,
            characters: data.remainderWallet.characters,
            mlKemParameterSet: molecule.mlKemParameterSet
          })

          // Set additional properties for validation context
          molecule.remainderWallet.balance = String(data.remainderWallet.balance != null ? data.remainderWallet.balance : 0)
          molecule.remainderWallet.address = data.remainderWallet.address
          if (data.remainderWallet.pubkey) {
            molecule.remainderWallet.pubkey = data.remainderWallet.pubkey
          }
          molecule.remainderWallet.tokenUnits = data.remainderWallet.tokenUnits || []
          molecule.remainderWallet.tradeRates = data.remainderWallet.tradeRates || {}
          molecule.remainderWallet.molecules = data.remainderWallet.molecules || {}
        }
      }

      return molecule
    } catch (error) {
      throw new Error(`Molecule deserialization failed: ${error.message}`)
    }
  }

  /**
   * Validates the current molecular structure
   *
   * @param senderWallet
   */
  check (senderWallet = null) {
    return (new CheckMolecule(this)).verify(senderWallet)
  }

  /**
   * Convert Hm to numeric notation via EnumerateMolecule(Hm)
   *
   * @returns {Array}
   */
  normalizedHash () {
    return Molecule.normalize(Molecule.enumerate(this.molecularHash))
  }
}

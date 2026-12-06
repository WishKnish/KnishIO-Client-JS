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

/**
 * Optional kcore backend (KnishIO-Crypto-Core through @wishknish/knishio-kcore) for the WOTS+
 * hot paths, ML-KEM and ML-DSA-87.
 *
 * The package is an optionalDependency of this SDK, so npm installs it where it can and the SDK
 * still works where it cannot (or in browsers). Every function returns `null` when kcore is off,
 * missing, or the input is not one it is guaranteed to treat exactly like the pure-JS path, and
 * the caller then runs its existing code.
 *
 * Environment, read on first use:
 *   KNISHIO_KCORE         auto (default) | off | require. `require` turns a failed load into a
 *                         KcoreUnavailable thrown from every call.
 *   KNISHIO_KCORE_MODULE  module specifier or absolute directory to load instead of
 *                         '@wishknish/knishio-kcore'.
 *
 * Loading needs `process.getBuiltinModule` (Node >= 20.16 or 22.3); without it, as in browsers,
 * kcore is simply unavailable.
 */

const ABI_VERSION = 1
const DEFAULT_SPECIFIER = '@wishknish/knishio-kcore'
const HEX = /^[0-9a-f]+$/
const MLKEM_SIZES = {
  1024: { pk: 1568, sk: 3168, ct: 1568 },
  768: { pk: 1184, sk: 2400, ct: 1088 }
}
const SEED_BYTES = 64
const COINS_BYTES = 32
const MLDSA87_SIZES = { seed: 32, pk: 2592, sk: 4896, sig: 4627, rnd: 32 }
const MLDSA87_CONTEXT_MAX_BYTES = 255

export class KcoreUnavailable extends Error {
  constructor (message) {
    super(message)
    this.name = 'KcoreUnavailable'
  }
}

// Load result: state is null (not attempted), 'off', 'ok' or 'failed'.
let state = null
let lib = null
let reason = null
let mode = 'auto'

function readMode () {
  const value = String(globalThis.process?.env?.KNISHIO_KCORE ?? 'auto').toLowerCase()
  if (value !== 'auto' && value !== 'off' && value !== 'require') {
    throw new Error(`KNISHIO_KCORE must be auto, off or require, got '${value}'`)
  }
  return value
}

function load () {
  const gbm = globalThis.process?.getBuiltinModule
  if (typeof gbm !== 'function') {
    return 'process.getBuiltinModule unavailable (Node >= 20.16 or 22.3 required)'
  }
  const specifier = globalThis.process?.env?.KNISHIO_KCORE_MODULE || DEFAULT_SPECIFIER
  try {
    // The vite CJS/IIFE bundles replace `import.meta` with `{}`; CJS has `__filename` instead.
    const base = typeof __filename === 'string' ? __filename : import.meta.url
    const candidate = gbm('node:module').createRequire(base)(specifier)
    const abi = candidate.abiVersion()
    if (abi !== ABI_VERSION) {
      return `ABI version ${abi}, expected ${ABI_VERSION} (${specifier})`
    }
    lib = candidate
    return null
  } catch (e) {
    return `${e && e.message ? e.message : e} (${specifier})`
  }
}

/**
 * True when kcore is loaded. In `require` mode a failed load throws on every call.
 */
function ensure () {
  if (state === null) {
    mode = readMode()
    if (mode === 'off') {
      state = 'off'
    } else {
      reason = load()
      state = reason === null ? 'ok' : 'failed'
    }
  }
  if (state === 'failed' && mode === 'require') {
    throw new KcoreUnavailable(`kcore unavailable: ${reason}`)
  }
  return state === 'ok'
}

/**
 * Forget the load result so the next call re-reads the environment (tests only).
 */
export function _reset () {
  state = null
  lib = null
  reason = null
  mode = 'auto'
}

/**
 * @return {boolean}
 */
export function available () {
  return ensure()
}

/**
 * @return {'napi'|'wasm'|null}
 */
export function backend () {
  return ensure() ? lib.backend : null
}

function isHex (value, length) {
  return typeof value === 'string' && value.length === length && HEX.test(value)
}

function isBytes (value, length) {
  return value instanceof Uint8Array && value.length === length
}

/**
 * WOTS+ address of a 2048-hex private key (`Wallet.generateAddress`).
 *
 * @param {string} key
 * @return {string|null}
 */
export function wotsAddress (key) {
  if (!ensure() || !isHex(key, 2048)) {
    return null
  }
  try {
    return lib.wotsAddress(key)
  } catch {
    return null
  }
}

/**
 * WOTS+ address of an 8192-hex (OTS v2, 64-chain) private key (`Wallet.generateAddress`).
 * Null when kcore is unavailable, predates 0.2.0 (no `wotsAddressV2`) or refuses the key.
 *
 * @param {string} key
 * @return {string|null}
 */
export function wotsAddressV2 (key) {
  if (!ensure() || typeof lib.wotsAddressV2 !== 'function' || !isHex(key, 8192)) {
    return null
  }
  try {
    return lib.wotsAddressV2(key)
  } catch {
    return null
  }
}

/**
 * Advances `counts.length` WOTS+ chains of 128 lowercase hex characters each.
 * `CheckMolecule.ots()` passes peer-supplied text here, so anything outside lowercase hex and
 * integer counts 0..64 stays on the caller's own loop.
 *
 * @param {string} chunks
 * @param {number[]} counts
 * @return {string|null}
 */
export function chainsHex (chunks, counts) {
  if (!ensure()) {
    return null
  }
  const n = Array.isArray(counts) ? counts.length : 0
  if (n < 1 || n > 64 || !isHex(chunks, 128 * n)) {
    return null
  }
  if (!counts.every(c => Number.isInteger(c) && c >= 0 && c <= 64)) {
    return null
  }
  try {
    return lib.chainsHex(chunks, counts)
  } catch {
    return null
  }
}

/**
 * @param {number} set - 1024 or 768
 * @param {Uint8Array} seed - 64 bytes
 * @return {{publicKey: Uint8Array, secretKey: Uint8Array}|null}
 */
export function mlkemKeypair (set, seed) {
  if (!ensure() || !MLKEM_SIZES[set] || !isBytes(seed, SEED_BYTES)) {
    return null
  }
  try {
    return lib.mlkemKeypair(set, seed)
  } catch {
    return null
  }
}

/**
 * Encapsulates against `publicKey` with fresh coins on every call: repeating coins against one
 * key would repeat the ciphertext and the shared secret.
 *
 * @param {number} set - 1024 or 768
 * @param {Uint8Array} publicKey
 * @return {{cipherText: Uint8Array, sharedSecret: Uint8Array}|null}
 */
export function mlkemEncaps (set, publicKey) {
  if (!ensure()) {
    return null
  }
  const sizes = MLKEM_SIZES[set]
  if (!sizes || !isBytes(publicKey, sizes.pk)) {
    return null
  }
  const coins = globalThis.crypto.getRandomValues(new Uint8Array(COINS_BYTES))
  try {
    return lib.mlkemEncaps(set, publicKey, coins)
  } catch {
    return null
  } finally {
    coins.fill(0)
  }
}

/**
 * @param {number} set - 1024 or 768
 * @param {Uint8Array} cipherText
 * @param {Uint8Array} secretKey
 * @return {Uint8Array|null} the 32-byte shared secret
 */
export function mlkemDecaps (set, cipherText, secretKey) {
  if (!ensure()) {
    return null
  }
  const sizes = MLKEM_SIZES[set]
  if (!sizes || !isBytes(cipherText, sizes.ct) || !isBytes(secretKey, sizes.sk)) {
    return null
  }
  try {
    return lib.mlkemDecaps(set, cipherText, secretKey)
  } catch {
    return null
  }
}

/**
 * True when the loaded binding has ML-DSA-87 (kcore 0.3.0 or later).
 */
function hasMlDsa () {
  return ensure() && typeof lib.mldsa87Keypair === 'function'
}

/**
 * Null when kcore is unavailable, predates 0.3.0 (no `mldsa87Keypair`) or the seed is not 32 bytes.
 *
 * @param {Uint8Array} seed - 32 bytes
 * @return {{publicKey: Uint8Array, secretKey: Uint8Array}|null}
 */
export function mldsa87Keypair (seed) {
  if (!hasMlDsa() || !isBytes(seed, MLDSA87_SIZES.seed)) {
    return null
  }
  try {
    return lib.mldsa87Keypair(seed)
  } catch {
    return null
  }
}

/**
 * True for a context the FIPS 204 external interface accepts: a Uint8Array of at most 255 bytes.
 */
function isContext (context) {
  return context instanceof Uint8Array && context.length <= MLDSA87_CONTEXT_MAX_BYTES
}

/**
 * Pure ML-DSA-87 signature. `rnd` null draws 32 fresh random bytes (hedged signing, the SDK
 * default) and wipes them afterwards; 32 zero bytes give the FIPS 204 deterministic variant.
 * `context` null means the empty context.
 *
 * @param {Uint8Array} secretKey - 4896 bytes
 * @param {Uint8Array} message
 * @param {Uint8Array|null} rnd - 32 bytes or null
 * @param {Uint8Array|null} context - 0 to 255 bytes or null
 * @return {Uint8Array|null} the 4627-byte signature; null when kcore cannot answer (unavailable,
 *   no ML-DSA, wrong lengths, context over 255 bytes)
 */
export function mldsa87Sign (secretKey, message, rnd = null, context = null) {
  const ctx = context ?? new Uint8Array(0)
  if (!hasMlDsa() || !isBytes(secretKey, MLDSA87_SIZES.sk) || !(message instanceof Uint8Array) || !isContext(ctx)) {
    return null
  }
  if (rnd !== null && !isBytes(rnd, MLDSA87_SIZES.rnd)) {
    return null
  }
  const fresh = rnd === null ? globalThis.crypto.getRandomValues(new Uint8Array(MLDSA87_SIZES.rnd)) : null
  try {
    return lib.mldsa87Sign(secretKey, message, fresh ?? rnd, ctx)
  } catch {
    return null
  } finally {
    fresh?.fill(0)
  }
}

/**
 * @param {Uint8Array} publicKey - 2592 bytes
 * @param {Uint8Array} message
 * @param {Uint8Array} signature - 4627 bytes
 * @param {Uint8Array|null} context - 0 to 255 bytes or null (empty)
 * @return {boolean|null} null when kcore cannot answer (unavailable, no ML-DSA, wrong lengths,
 *   context over 255 bytes)
 */
export function mldsa87Verify (publicKey, message, signature, context = null) {
  const ctx = context ?? new Uint8Array(0)
  if (!hasMlDsa() || !isBytes(publicKey, MLDSA87_SIZES.pk) || !(message instanceof Uint8Array) ||
    !isBytes(signature, MLDSA87_SIZES.sig) || !isContext(ctx)) {
    return null
  }
  try {
    return lib.mldsa87Verify(publicKey, message, signature, ctx)
  } catch {
    return null
  }
}

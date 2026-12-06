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
 * ML-DSA-87 (FIPS 204, pure variant, external interface) primitives; see docs/ML_DSA_SPECIFICATION.md.
 *
 * The private key is the 32-byte key-generation seed. Every operation takes an optional context
 * string of 0 to 255 bytes (empty by default). `sign` is hedged (32 fresh random bytes per
 * signature); `signDeterministic` is the FIPS 204 deterministic variant. kcore (KnishIO-Crypto-Core
 * 0.3.0 or later through @wishknish/knishio-kcore) runs when it loads and has ML-DSA; otherwise
 * @noble/post-quantum does, with byte-identical keys and deterministic signatures.
 */
import { ml_dsa87 as MlDSA87 } from '@noble/post-quantum/ml-dsa.js'
import * as kcore from './kcore.js'

export const SEED_BYTES = 32
export const PUBLIC_KEY_BYTES = 2592
export const SIGNATURE_BYTES = 4627
export const CONTEXT_MAX_BYTES = 255

const EMPTY = new Uint8Array(0)
const ZERO_RND = new Uint8Array(32)

function checkSeed (seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== SEED_BYTES) {
    throw new TypeError(`ML-DSA-87 seed must be a Uint8Array of ${ SEED_BYTES } bytes`)
  }
}

function checkMessage (message) {
  if (!(message instanceof Uint8Array)) {
    throw new TypeError('ML-DSA-87 message must be a Uint8Array')
  }
}

function isContext (context) {
  return context instanceof Uint8Array && context.length <= CONTEXT_MAX_BYTES
}

function checkContext (context) {
  if (!isContext(context)) {
    throw new TypeError(`ML-DSA-87 context must be a Uint8Array of at most ${ CONTEXT_MAX_BYTES } bytes`)
  }
}

function keypair (seed) {
  return kcore.mldsa87Keypair(seed) ?? MlDSA87.keygen(seed)
}

/**
 * @param {Uint8Array} seed - 32 bytes
 * @return {Uint8Array} the 2592-byte public key
 */
export function publicKeyFromSeed (seed) {
  checkSeed(seed)
  const { publicKey, secretKey } = keypair(seed)
  secretKey.fill(0)
  return publicKey
}

function signWith (seed, message, context, deterministic) {
  checkSeed(seed)
  checkMessage(message)
  checkContext(context)
  const { secretKey } = keypair(seed)
  try {
    return kcore.mldsa87Sign(secretKey, message, deterministic ? ZERO_RND : null, context) ??
      MlDSA87.sign(message, secretKey, deterministic ? { extraEntropy: false, context } : { context })
  } finally {
    secretKey.fill(0)
  }
}

/**
 * Hedged ML-DSA-87 signature of `message` (32 fresh random bytes per call).
 *
 * @param {Uint8Array} seed - 32 bytes
 * @param {Uint8Array} message
 * @param {Uint8Array} [context] - 0 to 255 bytes, empty by default
 * @return {Uint8Array} the 4627-byte signature
 * @throws {TypeError} for a wrong-length seed or a context over 255 bytes
 */
export function sign (seed, message, context = EMPTY) {
  return signWith(seed, message, context, false)
}

/**
 * FIPS 204 deterministic ML-DSA-87 signature (`rnd` = 32 zero bytes): the same inputs always give
 * the same signature. FIPS 204 recommends the hedged variant (`sign`) where side-channel attacks
 * are a concern; use this one only when reproducible signatures are required.
 *
 * @param {Uint8Array} seed - 32 bytes
 * @param {Uint8Array} message
 * @param {Uint8Array} [context] - 0 to 255 bytes, empty by default
 * @return {Uint8Array} the 4627-byte signature
 * @throws {TypeError} for a wrong-length seed or a context over 255 bytes
 */
export function signDeterministic (seed, message, context = EMPTY) {
  return signWith(seed, message, context, true)
}

/**
 * @param {Uint8Array} publicKey - 2592 bytes
 * @param {Uint8Array} message
 * @param {Uint8Array} signature - 4627 bytes
 * @param {Uint8Array} [context] - 0 to 255 bytes, empty by default
 * @return {boolean} false for an invalid signature, a key or signature of the wrong length, or a
 *   context over 255 bytes
 */
export function verify (publicKey, message, signature, context = EMPTY) {
  if (!(publicKey instanceof Uint8Array) || publicKey.length !== PUBLIC_KEY_BYTES ||
    !(signature instanceof Uint8Array) || signature.length !== SIGNATURE_BYTES ||
    !(message instanceof Uint8Array) || !isContext(context)) {
    return false
  }
  const viaKcore = kcore.mldsa87Verify(publicKey, message, signature, context)
  if (viaKcore !== null) {
    return viaKcore
  }
  try {
    return MlDSA87.verify(signature, message, publicKey, { context })
  } catch {
    return false
  }
}

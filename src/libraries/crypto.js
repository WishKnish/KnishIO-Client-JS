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
import { isHex, randomString } from './strings.js'
import JsSHA from 'jssha'

/**
 * Generates a secret based on an optional seed
 *
 * @param seed
 * @param length
 * @return {string|*}
 */
export function generateSecret (seed = null, length = 2048) {
  // console.info(`Crypto::generateSecret() - Computing new secret${ seed ? ' from existing seed' : '' }...`)
  if (seed) {
    const sponge = new JsSHA('SHAKE256', 'TEXT')
    sponge.update(seed)
    // outputLen is in BITS. For `length` hex chars = length/2 bytes = length*4 bits.
    // (length=2048 → 8192 bits → 1024 bytes → 2048 hex chars, matching all SDKs.)
    return sponge.getHash('HEX', { outputLen: length * 4 })
  } else {
    return randomString(length)
  }
}

/**
 * Hashes the user secret to produce a bundle hash
 *
 * @param {string} secret
 * @param {string|null} source
 * @return {string}
 */
export function generateBundleHash (secret, source = null) {
  const sponge = new JsSHA('SHAKE256', 'TEXT')
  sponge.update(secret)
  return sponge.getHash('HEX', { outputLen: 64 * 4 }) // 64 bytes = 512 bits
}

/**
 * The number that the key derivation makes of a secret or a position: hexadecimal text by its value,
 * whatever its case and leading zeros, and any other text by its hash
 *
 * @param {string} text
 * @param {number} hashLength - in bits
 * @return {bigint}
 */
export function keyNumber (text, hashLength) {
  return BigInt(`0x${ isHex(text) ? text : shake256(text, hashLength) }`)
}

/**
 * SHAKE256 hash function
 *
 * @param {string} input - The input string to hash
 * @param {number} outputLength - The desired output length in bits
 * @return {string} The hex-encoded hash
 */
export function shake256 (input, outputLength) {
  const sponge = new JsSHA('SHAKE256', 'TEXT')
  sponge.update(input)
  return sponge.getHash('HEX', { outputLen: outputLength })
}

/**
 * Returns a new batch ID for stackable tokens
 *
 * @param {string|null} molecularHash
 * @param {number|null} index
 *
 * @return {string}
 */
export function generateBatchId ({
  molecularHash = null,
  index = null
}) {
  if (molecularHash !== null && index !== null) {
    return generateBundleHash(String(molecularHash) + String(index), 'generateBatchId')
  }

  return randomString(64)
}

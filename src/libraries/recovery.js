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
import { bufferToHexString } from './strings.js'
import { shake256 } from './crypto.js'

/**
 * @return {string} 32 random bytes as 64 lowercase hex characters
 */
export function generateRecoverySecret () {
  return bufferToHexString(globalThis.crypto.getRandomValues(new Uint8Array(32)))
}

/**
 * The digest sent with a proposal. It binds the recovery secret to that molecule without
 * revealing it.
 *
 * @param {string} molecularHash
 * @param {string} recoverySecret
 * @return {string} 64 lowercase hex characters
 */
export function recoveryDigest (molecularHash, recoverySecret) {
  return shake256(`knishio-recovery:v1:${ molecularHash }:${ recoverySecret }`, 256)
}

/**
 * Whether a recovery secret may be sent to this endpoint outside the CipherHash envelope: only
 * over TLS or to this machine.
 *
 * @param {string} uri
 * @return {boolean}
 */
export function isProtectedEndpoint (uri) {
  let url
  try {
    url = new URL(uri)
  } catch (e) {
    return false
  }
  return ['https:', 'wss:'].includes(url.protocol) ||
    /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(url.hostname)
}

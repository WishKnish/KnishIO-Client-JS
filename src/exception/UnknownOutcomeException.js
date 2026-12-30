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
import BaseException from './BaseException.js'

const MESSAGES = {
  unknown: (hash, reason) => `The outcome of molecule ${ hash } is unknown${ reason }`,
  unsent: (hash, reason) => `Molecule ${ hash } was signed but not sent${ reason }. No other molecule can be signed at its position`,
  refused: (hash, reason) => `Molecule ${ hash } was refused${ reason }. No other molecule can be signed at its position`,
  rejected: (hash, reason) => `Molecule ${ hash } was rejected${ reason }. If the reason was temporary (the validator was catching up, had stopped storing or the cell was inactive), send it again with resubmit(). Otherwise its position cannot be used again by this process`
}

/**
 * Thrown when a signed molecule may have reached the validator but its verdict is not known: the
 * reply was lost, unreadable or about something else. The write may or may not be on the ledger.
 *
 * It is also thrown instead of signing another molecule at the position of one that was signed but
 * not sent, refused or rejected (see `outcome`), while the validator still names that position as the
 * ContinuID head.
 *
 * Pass `handle` to KnishIOClient.resolveOutcome() to ask the validator, or to
 * KnishIOClient.resubmit() to send the identical molecule again. The handle holds a recovery
 * secret, so neither it nor the cause is enumerable: printing or serializing the exception does
 * not reveal it.
 */
export default class UnknownOutcomeException extends BaseException {
  /**
   * Class constructor
   *
   * @param {{molecularHash: string, recoverySecret: string, uri: string, cellSlug: string|null, molecule: object}} handle
   * @param {Error|null} cause
   * @param {string} outcome - 'unknown', 'unsent', 'refused' or 'rejected'
   */
  constructor (handle, cause = null, outcome = 'unknown') {
    const { molecularHash } = handle
    super(MESSAGES[outcome](molecularHash, cause ? `: ${ cause.message }` : ''))
    this.name = 'UnknownOutcomeException'
    this.molecularHash = molecularHash
    this.outcome = outcome
    Object.defineProperty(this, 'handle', { value: handle })
    Object.defineProperty(this, 'cause', { value: cause })
  }
}

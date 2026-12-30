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
import Response from './Response.js'
import Wallet from '../Wallet.js'
import InvalidResponseException from '../exception/InvalidResponseException.js'

/**
 * Response for ContinuID query
 */
export default class ResponseContinuId extends Response {
  /**
   * Class constructor
   *
   * @param {Query} query
   * @param {object} json
   */
  constructor ({
    query,
    json
  }) {
    super({
      query,
      json,
      dataKey: 'data.ContinuId'
    })
  }

  /**
   * Returns the ContinuID wallet
   *
   * @return {Wallet|null} null only when the node answered with an explicit null
   * @throws {InvalidResponseException} when the answer is neither a wallet nor null
   */
  payload () {
    const continuId = this.data()

    if (continuId === null) {
      return null
    }
    if (typeof continuId !== 'object' || Array.isArray(continuId)) {
      throw new InvalidResponseException('ResponseContinuId::payload() - The ContinuID answer is not a wallet!')
    }

    const wallet = new Wallet({
      secret: null,
      token: continuId.tokenSlug
    })
    // The constructor defaults a missing token to USER
    wallet.token = continuId.tokenSlug
    wallet.address = continuId.address
    wallet.position = continuId.position
    wallet.bundle = continuId.bundleHash
    wallet.batchId = continuId.batchId
    wallet.characters = continuId.characters
    wallet.pubkey = continuId.pubkey
    wallet.balance = String(continuId.amount != null ? continuId.amount : 0)

    return wallet
  }
}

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
import ResponseProposeMolecule from '../response/ResponseProposeMolecule.js'
import Mutation from './Mutation.js'
import InvalidResponseException from '../exception/InvalidResponseException.js'
import { recoveryDigest } from '../libraries/recovery.js'
import { gql } from '@urql/core'

// Statuses with which a validator refuses a request before executing it
const REFUSED = [400, 401, 403, 404, 413, 429]

const VERDICTS = ['accepted', 'rejected']

// The validator holds a copy of the molecule, but this rejection does not say how it was decided
const DUPLICATE = 'Molecule with this hash already exists'

export default class MutationProposeMolecule extends Mutation {
  /**
   * @param {UrqlClientWrapper} graphQLClient
   * @param {KnishIOClient} knishIOClient
   * @param molecule
   */
  constructor (graphQLClient, knishIOClient, molecule) {
    super(graphQLClient, knishIOClient)

    this.$__molecule = molecule
    this.$__remainderWallet = null
    // Not enumerable, so that printing a query or a response does not show the recovery secret
    Object.defineProperty(this, '$__attempt', { value: null, writable: true })
    // Not a plain object, which is a signed molecule to send again
    if (typeof molecule?.sign === 'function') {
      knishIOClient.$__guardSigning(molecule)
    }
    this.$__query = gql`mutation( $molecule: MoleculeInput! ) {
      ProposeMolecule( molecule: $molecule ) {
        molecularHash,
        height,
        depth,
        status,
        reason,
        payload,
        createdAt,
        receivedAt,
        processedAt,
        broadcastedAt,
      }
    }`
  }

  /**
   * Returns an object of query variables
   *
   * @param {object} variables
   * @return {object}
   */
  compiledVariables (variables) {
    const _variables = super.compiledVariables(variables)

    return { ..._variables, ...{ molecule: this.molecule() } }
  }

  /**
   * Creates a new response from a JSON string
   *
   * @param {object} json
   * @return {ResponseProposeMolecule}
   */
  createResponse (json) {
    return new ResponseProposeMolecule({
      query: this,
      json
    })
  }

  /**
   * A verdict on this molecule counts even if the reply also reports errors
   *
   * @param {{data: object, errors: object[]}} response
   * @return {Promise<ResponseProposeMolecule>}
   */
  async createResponseRaw (response) {
    const result = response?.data?.ProposeMolecule
    const isVerdict = result?.molecularHash === this.molecule().molecularHash && VERDICTS.includes(result.status)
    return super.createResponseRaw(isVerdict ? { data: response.data } : response)
  }

  /**
   * Sends the signed molecule once and returns the validator's verdict
   *
   * @param {object} variables
   * @param {object} context
   * @return {Promise<ResponseProposeMolecule>} an accepted or rejected molecule
   * @throws {UnknownOutcomeException} when the molecule may have been sent but no verdict on it
   *   was received
   * @throws {InvalidResponseException} among others, when the molecule was not sent or the validator
   *   refused the request; the exception then has a `handle` for KnishIOClient.resubmit()
   */
  async execute ({ variables = null, context = {} } = {}) {
    this.knishIOClient.$__openAttempt(this)
    const { molecularHash, recoverySecret } = this.$__attempt
    const dispatch = {}

    try {
      const response = await super.execute({
        variables: { ...variables, molecule: this.molecule() },
        context: {
          ...context,
          extensions: { knishioRecovery: recoveryDigest(molecularHash, recoverySecret) },
          dispatch
        }
      })
      this.$__requireVerdict(response.data() || {})
      this.knishIOClient.$__settleAttempt(this.$__attempt, response.status(), response.reason())

      return response
    } catch (error) {
      this.$__response = null
      const outcome = dispatch.unsent ? 'unsent' : REFUSED.includes(dispatch.httpStatus) ? 'refused' : 'unknown'
      throw this.knishIOClient.$__suspendAttempt(this, outcome, error, context.fetchOptions?.signal)
    }
  }

  /**
   * Refuses a reply that does not decide this very molecule
   *
   * @param {object} data
   */
  $__requireVerdict ({ molecularHash, status, reason }) {
    if (molecularHash !== this.$__attempt.molecularHash) {
      throw new InvalidResponseException('The reply is not about the proposed molecule')
    }
    if (!VERDICTS.includes(status)) {
      throw new InvalidResponseException('The reply does not say whether the molecule was accepted')
    }
    if (status === 'rejected' && String(reason).startsWith(DUPLICATE)) {
      throw new InvalidResponseException(DUPLICATE)
    }
  }

  /**
   * Returns the remainder wallet
   *
   * @return {null}
   */
  remainderWallet () {
    return this.$__remainderWallet
  }

  /**
   * Returns the molecule we are proposing
   *
   * @return {Molecule}
   */
  molecule () {
    return this.$__molecule
  }
}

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
import { untilAborted } from './abort.js'
import { keyNumber } from './crypto.js'

// bundle => { tail: Promise, writer: symbol|null, signed: Map, open: Set, lostLogins: Map }. Shared by
// all copies of the SDK in this thread, such as its ESM and CommonJS builds, and never cleared: a
// one-time key that has signed must not be forgotten.
const REGISTRY = Symbol.for('@wishknish/knishio-client-js/identity-lanes/1')
if (!globalThis[REGISTRY]) {
  Object.defineProperty(globalThis, REGISTRY, { value: new Map() })
}
const lanes = globalThis[REGISTRY]

function laneOf (bundleHash) {
  const bundle = bundleHash?.toLowerCase()
  if (!lanes.has(bundle)) {
    lanes.set(bundle, { tail: Promise.resolve(), writer: null, signed: new Map(), open: new Set(), lostLogins: new Map() })
  }
  return lanes.get(bundle)
}

// The number a position stands for in the key derivation
const slot = position => keyNumber(position, 256).toString(16)

/**
 * The molecule of an identity that was signed at a position in this process. A one-time key is used up
 * by its first signature, whatever became of that molecule, so only the same molecule may be sent from
 * the position. All spellings of a position that give the same key find the same molecule.
 *
 * `outcome` is 'unsent', 'unknown', 'refused', 'rejected' or 'accepted'. `handle` serves to send the
 * molecule again, and `cause` says why that may be needed; a finished molecule has neither.
 *
 * @param {string} bundle
 * @param {string} position
 * @return {{molecularHash: string, outcome: string, handle?: object, cause?: Error}|undefined}
 */
export function signedMolecule (bundle, position) {
  return laneOf(bundle).signed.get(slot(position))
}

/**
 * Records a signed molecule, or what became of it. Without a handle only its hash is kept.
 *
 * @param {string} bundle
 * @param {string} position
 * @param {{molecularHash: string, outcome: string, handle?: object, cause?: Error}} entry
 */
export function recordMolecule (bundle, position, entry) {
  const { signed, open } = laneOf(bundle)
  signed.set(slot(position), entry)
  if (entry.handle) {
    open.add(slot(position))
  } else {
    open.delete(slot(position))
  }
}

/**
 * The recorded molecules of an identity that still have a handle
 *
 * @param {string} bundle
 * @return {object[]}
 */
export function openMolecules (bundle) {
  const { signed, open } = laneOf(bundle)
  return [...open].map(position => signed.get(position))
}

/**
 * The logins of an identity whose outcome is unknown, by molecular hash
 *
 * @param {string} bundle
 * @return {Map<string, {handle: object, cause: Error|null}>}
 */
export function lostLogins (bundle) {
  return laneOf(bundle).lostLogins
}

/**
 * Runs `work` as the only signer of an identity in this process: calls with the same bundle run
 * one after another, whichever client they come from. Aborting the signal while waiting gives up
 * the place in the line; `work` then never runs.
 *
 * @param {string} bundle
 * @param {symbol} writer - the client asking
 * @param {AbortSignal} signal
 * @param {function(boolean): Promise} work - receives whether the same writer also ran last
 * @return {Promise<*>}
 */
export async function inIdentityLane (bundle, writer, signal, work) {
  const lane = laneOf(bundle)
  const previous = lane.tail
  let release
  const finished = new Promise(resolve => { release = resolve })
  // Giving up early must not let the next caller overtake the one still running
  lane.tail = previous.then(() => finished)

  try {
    await untilAborted(previous, signal)
    const continued = lane.writer === writer
    lane.writer = writer
    return await work(continued)
  } finally {
    release()
  }
}

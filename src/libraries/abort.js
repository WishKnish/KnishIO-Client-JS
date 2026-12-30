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
 * Merges several abort signals into one that aborts, with the same reason, as soon as any of them
 * does. Call `release` when the work is over so that long-lived signals keep no listeners.
 *
 * @param {Array<AbortSignal|null|undefined>} signals
 * @return {{signal: AbortSignal, release: function}}
 */
export function followSignals (signals) {
  const controller = new AbortController()
  const sources = signals.filter(Boolean)
  const onAbort = event => controller.abort(event.target.reason)

  for (const source of sources) {
    if (source.aborted) {
      controller.abort(source.reason)
    } else {
      source.addEventListener('abort', onAbort, { once: true })
    }
  }

  return {
    signal: controller.signal,
    release: () => sources.forEach(source => source.removeEventListener('abort', onAbort))
  }
}

/**
 * Settles like `promise`, or rejects with the abort reason if the signal aborts first
 *
 * @param {Promise} promise
 * @param {AbortSignal} signal
 * @return {Promise}
 */
export function untilAborted (promise, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    if (signal.aborted) {
      onAbort()
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/**
 * The abort controllers of all running requests that share one key
 */
export class AbortGroup {
  constructor () {
    this.controllers = new Set()
  }

  abort () {
    this.controllers.forEach(controller => controller.abort())
  }
}

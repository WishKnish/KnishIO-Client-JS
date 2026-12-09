/**
 * Subscriptions travel over the socket without the CipherHash envelope, so an encryption-enabled
 * client refuses them unless the caller opts in with `allowPlaintextSubscriptions`.
 */
import { describe, test, expect } from '@jest/globals'
import UrqlClientWrapper from '../src/libraries/urql/UrqlClientWrapper'

const testUri = 'https://test.local/graphql'
const REQUEST = {
  query: 'subscription { ActiveWallet(bundle: "x") { address } }',
  variables: {},
  operationName: 'ActiveWallet'
}
const REFUSAL = 'Subscriptions are not encrypted; refused while encryption is on (set allowPlaintextSubscriptions to allow)'

const wrapper = options => new UrqlClientWrapper({
  serverUri: testUri,
  socket: { socketUri: 'ws://127.0.0.1:1' },
  ...options
})

describe('subscriptions on an encryption-enabled client', () => {
  test('are refused without the opt-in', () => {
    const client = wrapper({ encrypt: true })

    expect(() => client.subscribe(REQUEST, () => {})).toThrow(REFUSAL)
  })

  test('are refused after encryption is switched on', () => {
    const client = wrapper({ encrypt: false })
    client.setEncryption(true)

    expect(() => client.subscribe(REQUEST, () => {})).toThrow(REFUSAL)
  })

  test('are allowed with the opt-in', () => {
    const client = wrapper({ encrypt: true, allowPlaintextSubscriptions: true })

    expect(() => client.subscribe(REQUEST, () => {}).unsubscribe()).not.toThrow()
  })
})

describe('subscriptions on a plaintext client', () => {
  test('are allowed', () => {
    const client = wrapper({ encrypt: false })

    expect(() => client.subscribe(REQUEST, () => {}).unsubscribe()).not.toThrow()
  })
})

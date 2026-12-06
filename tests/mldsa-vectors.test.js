import {
  describe,
  test,
  expect
} from '@jest/globals'
import fs from 'fs'
import path from 'path'
import { ml_dsa87 as MlDSA87 } from '@noble/post-quantum/ml-dsa.js'
import Wallet from '../src/Wallet'
import * as kcore from '../src/libraries/kcore'
import * as mldsa from '../src/libraries/mldsa'

/**
 * ML-DSA-87 cross-SDK vectors (docs/ML_DSA_SPECIFICATION.md): seed key generation, deterministic,
 * fixed-rnd and context signatures, verification (including NIST ACVP samples) and the wallet
 * identity derived under the `KnishIO-ML-DSA-87|` tag.
 *
 * Vendored copy of the cross-SDK master (kept in sync by the monorepo's
 * scripts/sync-cross-sdk-fixtures.sh; produced by scripts/gen-mldsa-vectors.mjs). A missing or
 * unreadable file fails the suite. With `KNISHIO_KCORE_MLDSA=require` (set only where a kcore 0.3.0+
 * binding is loaded, e.g. through `KNISHIO_KCORE_MODULE`) kcore must run ML-DSA; `KNISHIO_KCORE=require`
 * alone does not demand it, because kcore 0.2.x has no ML-DSA and the SDK then uses @noble/post-quantum.
 */
const vectors = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/mldsa-vectors.json'), 'utf8')).vectors

const hex = value => new Uint8Array(Buffer.from(value, 'hex'))
const toHex = bytes => Buffer.from(bytes).toString('hex')
const names = section => vectors[section].tests.map(t => t.name)
const kcoreMlDsaRequired = process.env.KNISHIO_KCORE_MLDSA === 'require'

describe('ML-DSA-87 vector sections', () => {
  test('hold exactly the expected cases, in order', () => {
    expect(names('keygen')).toEqual(['seed_counting', 'seed_zero', 'seed_ff'])
    expect(names('sign_deterministic')).toEqual(['empty_message', 'ascii_probe', 'kilobyte'])
    expect(names('sign_rnd')).toEqual(['ascii_probe_rnd07', 'kilobyte_rnd_counting'])
    expect(names('verify')).toEqual([
      'valid', 'message_changed', 'signature_first_byte', 'signature_middle_byte', 'signature_last_byte',
      'signature_truncated', 'signature_extended', 'signature_empty', 'wrong_public_key', 'public_key_truncated'
    ])
    expect(names('wallet_identity')).toEqual([
      'hex_secret_user_v1', 'hex_secret_user_v2', 'nonhex_secret_test_v1', 'nonhex_secret_test_v2',
      'hex_secret_empty_token_v1', 'hex_secret_empty_token_v2'
    ])
    expect(names('sign_context')).toEqual(['context_ascii', 'context_255', 'context_one_byte_empty_message'])
    expect(names('verify_context')).toEqual([
      'valid', 'context_missing', 'context_changed', 'context_too_long', 'empty_context_signature_with_context'
    ])
    expect(names('acvp_keygen')).toEqual([
      'tc51', 'tc52', 'tc53', 'tc54', 'tc55', 'tc56', 'tc57', 'tc58', 'tc59', 'tc60', 'tc61', 'tc62', 'tc63',
      'tc64', 'tc65', 'tc66', 'tc67', 'tc68', 'tc69', 'tc70', 'tc71', 'tc72', 'tc73', 'tc74', 'tc75'
    ])
    expect(names('acvp_sigver')).toEqual([
      'tc61', 'tc62', 'tc63', 'tc64', 'tc65', 'tc66', 'tc67', 'tc68', 'tc69', 'tc70', 'tc71', 'tc72', 'tc73',
      'tc74', 'tc75'
    ])
  })

  test('kcore runs ML-DSA when required', () => {
    if (!kcoreMlDsaRequired) {
      return
    }
    expect(kcore.backend()).not.toBeNull()
    expect(kcore.mldsa87Keypair(hex(vectors.keygen.tests[0].seed))).not.toBeNull()
  })
})

describe('ML-DSA-87 keygen', () => {
  test.each(vectors.keygen.tests)('$name', (vector) => {
    const seed = hex(vector.seed)
    expect(toHex(mldsa.publicKeyFromSeed(seed))).toBe(vector.expectedPublicKey)
    const noble = MlDSA87.keygen(seed)
    expect(toHex(noble.publicKey)).toBe(vector.expectedPublicKey)
    expect(toHex(noble.secretKey)).toBe(vector.expectedSecretKey)
    const viaKcore = kcore.mldsa87Keypair(seed)
    if (viaKcore !== null) {
      expect(toHex(viaKcore.secretKey)).toBe(vector.expectedSecretKey)
    }
  })

  test.each(vectors.acvp_keygen.tests)('ACVP $name', (vector) => {
    expect(toHex(mldsa.publicKeyFromSeed(hex(vector.seed)))).toBe(vector.expectedPublicKey)
  })
})

describe('ML-DSA-87 deterministic signatures', () => {
  test.each([...vectors.sign_deterministic.tests, ...vectors.sign_context.tests])('$name', (vector) => {
    const context = hex(vector.context ?? '')
    expect(toHex(mldsa.signDeterministic(hex(vector.seed), hex(vector.message), context))).toBe(vector.expectedSignature)
  })
})

describe('ML-DSA-87 fixed-rnd signatures', () => {
  test.each(vectors.sign_rnd.tests)('$name', (vector) => {
    const message = hex(vector.message)
    const rnd = hex(vector.rnd)
    const { secretKey } = MlDSA87.keygen(hex(vector.seed))
    expect(toHex(MlDSA87.sign(message, secretKey, { extraEntropy: rnd }))).toBe(vector.expectedSignature)
    const viaKcore = kcore.mldsa87Sign(secretKey, message, rnd, null)
    if (kcoreMlDsaRequired) {
      expect(viaKcore).not.toBeNull()
    }
    if (viaKcore !== null) {
      expect(toHex(viaKcore)).toBe(vector.expectedSignature)
    }
  })
})

describe('ML-DSA-87 hedged signatures', () => {
  const seed = hex(vectors.keygen.tests[0].seed)
  const publicKey = hex(vectors.keygen.tests[0].expectedPublicKey)
  const message = new TextEncoder().encode('KnishIO ML-DSA hedged')

  test.each([['empty', new Uint8Array(0)], ['ascii', new TextEncoder().encode('KnishIO-ML-DSA-test')]])('%s context', (_, context) => {
    const other = new TextEncoder().encode('another context')
    const hedged = mldsa.sign(seed, message, context)
    expect(hedged).toHaveLength(mldsa.SIGNATURE_BYTES)
    expect(mldsa.verify(publicKey, message, hedged, context)).toBe(true)
    expect(mldsa.verify(publicKey, message, hedged, other)).toBe(false)
    expect(toHex(hedged)).not.toBe(toHex(mldsa.signDeterministic(seed, message, context)))
  })

  test('a context over 255 bytes is rejected', () => {
    const tooLong = new Uint8Array(mldsa.CONTEXT_MAX_BYTES + 1)
    expect(() => mldsa.sign(seed, message, tooLong)).toThrow(TypeError)
    expect(() => mldsa.signDeterministic(seed, message, tooLong)).toThrow(TypeError)
    const signature = mldsa.signDeterministic(seed, message)
    expect(mldsa.verify(publicKey, message, signature, tooLong)).toBe(false)
  })
})

describe('ML-DSA-87 verification', () => {
  test.each([...vectors.verify.tests, ...vectors.verify_context.tests])('$name', (vector) => {
    const context = hex(vector.context ?? '')
    expect(mldsa.verify(hex(vector.publicKey), hex(vector.message), hex(vector.signature), context)).toBe(vector.expectedValid)
  })

  test.each(vectors.acvp_sigver.tests)('ACVP $name', (vector) => {
    expect(mldsa.verify(hex(vector.publicKey), hex(vector.message), hex(vector.signature), hex(vector.context))).toBe(vector.expectedValid)
  })
})

describe('ML-DSA-87 wallet identity', () => {
  test.each(vectors.wallet_identity.tests)('$name', (vector) => {
    const { secret, token, position, otsVersion } = vector
    const wallet = new Wallet({ secret, token, position, otsVersion })
    const publicKeyB64 = wallet.getMlDsaPublicKey()
    expect(publicKeyB64).toBe(vector.expectedPublicKey)
    expect(toHex(mldsa.publicKeyFromSeed(hex(vector.expectedSeed)))).toBe(toHex(Buffer.from(vector.expectedPublicKey, 'base64')))
    const publicKey = new Uint8Array(Buffer.from(publicKeyB64, 'base64'))
    expect(toHex(wallet._deriveMlDsaSeed())).toBe(vector.expectedSeed)
    const message = new TextEncoder().encode(`wallet ${ vector.name }`)
    const first = wallet.signMlDsa(message)
    const second = wallet.signMlDsa(message)
    expect(mldsa.verify(publicKey, message, first)).toBe(true)
    expect(mldsa.verify(publicKey, message, second)).toBe(true)
    expect(toHex(first)).not.toBe(toHex(second))
  })

  test('a wallet without a key has no ML-DSA identity', () => {
    const wallet = new Wallet({ token: 'USER', position: vectors.wallet_identity.tests[0].position })
    expect(wallet.key).toBeFalsy()
    expect(wallet.getMlDsaPublicKey()).toBeNull()
    expect(() => wallet.signMlDsa(new Uint8Array(1))).toThrow(/needs a wallet with a key/)
  })
})

/**
 * How the client reads the ContinuID head, takes turns signing, sends a signed molecule once and
 * deals with a lost verdict. Everything runs over real sockets against tests/fixtures/fakeValidator.js.
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals'
import { inspect } from 'node:util'
import {
  KnishIOClient,
  Molecule,
  MutationCreateMeta,
  MutationProposeMolecule,
  UnknownOutcomeException,
  QueryBalance,
  Wallet,
  generateSecret
} from '../src'
import { shake256 } from '../src/libraries/crypto.js'
import { isProtectedEndpoint, recoveryDigest } from '../src/libraries/recovery.js'
import { signedMolecule } from '../src/libraries/identityLane.js'
import { fakeValidator } from './fixtures/fakeValidator.js'

// Signing without kcore is slow on a busy machine
jest.setTimeout(60000)

let validator
let sign
// Every signature made: { position, molecularHash }
let signatures

const makeClient = (options = {}) => new KnishIOClient({ uri: validator.uri, cellSlug: 'cell', otsVersion: 1, ...options })

/** A client with a valid session, and nothing recorded yet */
async function loggedIn (options = {}, secret = generateSecret()) {
  const client = makeClient(options)
  await client.requestAuthToken({ secret })
  validator.log.length = 0
  sign.mockClear()
  return client
}

const write = (client, metaId, options = {}) =>
  client.createMeta({ metaType: 'Test', metaId, meta: { name: metaId }, ...options })
const metaIds = () => validator.writes().map(({ body }) => body.variables.molecule.atoms[0].metaId)
const positionOf = ({ body }) => body.variables.molecule.atoms[0].position
const isWrite = body => body.variables.molecule?.atoms[0].isotope !== 'U'

/** Applies an action to the next request of an operation only */
function once (op, action, matches = () => true) {
  let used = false
  validator.intercept = (actual, body) => {
    if (used || actual !== op || !matches(body)) {
      return null
    }
    used = true
    return action
  }
}

function gate () {
  let open
  const hold = new Promise(resolve => { open = resolve })
  return { hold, open }
}

async function until (condition) {
  for (let i = 0; i < 4000 && !condition(); i++) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  expect(condition()).toBe(true)
}

/** An exception about the same molecule as another one */
const sameAs = ({ molecularHash, outcome, handle }) => ({ name: 'UnknownOutcomeException', molecularHash, outcome, handle })
const failure = promise => promise.then(() => { throw new Error('expected a rejection') }, error => error)

beforeEach(async () => {
  validator = await fakeValidator()
  signatures = []
  const { sign: original } = Molecule.prototype
  sign = jest.spyOn(Molecule.prototype, 'sign').mockImplementation(function (options) {
    const result = original.call(this, options)
    signatures.push({ position: this.atoms[0].position, molecularHash: this.molecularHash })
    return result
  })
})

/** Signing position => the different molecules posted with a signature from it */
function signedAt () {
  const positions = new Map()
  for (const { body } of validator.everything.filter(({ op }) => op === 'ProposeMolecule')) {
    const { atoms: [{ position }], molecularHash } = body.variables.molecule
    positions.set(position, (positions.get(position) || new Set()).add(molecularHash))
  }
  return positions
}

const realFetch = globalThis.fetch

afterEach(async () => {
  jest.restoreAllMocks()
  globalThis.fetch = realFetch
  await validator.close()
  // Holds for every test in this file: a one-time key never signs two molecules, sent or not
  expect([...signedAt().values()].filter(hashes => hashes.size > 1)).toEqual([])
  const hashes = new Map()
  signatures.forEach(({ position, molecularHash }) => hashes.set(position, (hashes.get(position) || new Set()).add(molecularHash)))
  expect([...hashes.values()].filter(({ size }) => size > 1)).toEqual([])
})

describe('reading the ContinuID head', () => {
  const usable = { address: 'a'.repeat(64), position: 'b'.repeat(64), tokenSlug: 'USER' }
  const head = overrides => ({ reply: ({ data }) => ({ data: { ContinuId: { ...data.ContinuId, ...usable, ...overrides } } }) })
  const failures = [
    ['HTTP 500 with a clean null', { status: 500, body: { data: { ContinuId: null } } }],
    ['errors and a null field', { status: 200, body: { data: { ContinuId: null }, errors: [{ message: 'Internal database error' }] } }],
    ['a missing field', { status: 200, body: { data: {} } }],
    ['another field', { status: 200, body: { data: { Balance: null } } }],
    ['false instead of a wallet', { status: 200, body: { data: { ContinuId: false } } }],
    ['malformed JSON', { status: 200, body: '{"data":{"Continu' }],
    ['a dropped connection', { drop: 'before' }],
    ['no address', head({ address: null })],
    ['a short position', head({ position: 'abc' })],
    ['a wallet of another token', head({ tokenSlug: 'OTHER' })],
    ['no token', head({ tokenSlug: undefined })],
    ['a wallet of another bundle', head({ bundleHash: 'c'.repeat(64) })]
  ]

  test.each(failures)('%s: nothing is signed or sent', async (_, action) => {
    // The login leaves no wallet to continue from, so every write reads the head
    const client = await loggedIn()
    validator.intercept = op => op === 'ContinuId' ? action : null

    await expect(write(client, 'first')).rejects.toThrow()
    await expect(write(client, 'second')).rejects.toThrow()

    expect(validator.sent('ContinuId')).toHaveLength(2)
    expect(sign).not.toHaveBeenCalled()
    expect(validator.sent('ProposeMolecule')).toHaveLength(0)
  })

  test.each(failures)('%s: a login signs nothing either', async (_, action) => {
    validator.intercept = op => op === 'ContinuId' ? action : null

    await expect(makeClient().requestAuthToken({ secret: generateSecret() })).rejects.toThrow()

    expect(sign).not.toHaveBeenCalled()
    expect(validator.sent('ProposeMolecule')).toHaveLength(0)
  })

  test('an unanswered read: nothing is signed or sent', async () => {
    const client = await loggedIn({ requestTimeout: 1000 })
    const { hold, open } = gate()
    client.$__client.$__requestTimeout = 50
    validator.intercept = op => op === 'ContinuId' ? { hold } : null

    await expect(write(client, 'first')).rejects.toThrow(/timeout/)
    open()

    expect(sign).not.toHaveBeenCalled()
  })

  test('a transfer in another token needs the head as well', async () => {
    const secret = generateSecret()
    const client = await loggedIn({}, secret)
    const sourceWallet = new Wallet({ secret, token: 'TKN', otsVersion: 1 })
    sourceWallet.balance = '10'
    validator.intercept = op => op === 'ContinuId' ? { status: 500, body: { data: { ContinuId: null } } } : null

    await expect(client.transferToken({ bundleHash: 'd'.repeat(64), token: 'TKN', amount: 1, sourceWallet })).rejects.toThrow('HTTP 500')

    expect(sign).not.toHaveBeenCalled()
  })

  test('an explicit null is a new identity, signing at a fresh position each time', async () => {
    const secret = generateSecret()
    const client = await loggedIn({}, secret)
    validator.heads.clear()
    validator.intercept = op => op === 'ProposeMolecule' ? { status: 400, body: {} } : null

    await expect(write(client, 'first')).rejects.toThrow('HTTP 400')
    await expect(write(client, 'second')).rejects.toThrow('HTTP 400')

    const [first, second] = validator.writes().map(positionOf)
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(second).not.toBe(first)
  })

  test('a usable head is signed from', async () => {
    const client = await loggedIn()
    const { position } = validator.heads.get(client.getBundle())

    expect((await write(client, 'first')).success()).toBe(true)
    expect(validator.writes().map(positionOf)).toEqual([position])
  })
})

describe('taking turns', () => {
  test('two simultaneous first writes are both accepted, at different positions', async () => {
    const client = makeClient()
    client.setSecret(generateSecret())

    const responses = await Promise.all([write(client, 'first'), write(client, 'second')])

    expect(responses.map(response => response.success())).toEqual([true, true])
    expect(metaIds()).toEqual(['first', 'second'])
    expect(new Set(validator.writes().map(positionOf)).size).toBe(2)
    // Both waited for the one login
    expect(validator.logins()).toHaveLength(1)
  })

  test('two clients of one identity take turns too', async () => {
    const secret = generateSecret()
    const a = await loggedIn({}, secret)
    const b = await loggedIn({ cellSlug: 'other' }, secret)

    const responses = []
    for (let i = 0; i < 2; i++) {
      responses.push(...await Promise.all([write(a, `a${ i }`), write(b, `b${ i }`), write(a, `c${ i }`)]))
    }

    expect(responses.map(response => response.success())).toEqual(Array(6).fill(true))
  })

  test.each([
    ['read first', client => [client.queryBalance({ token: 'USER' }), write(client, 'first'), write(client, 'second')]],
    ['write first', client => [write(client, 'first'), client.queryBalance({ token: 'USER' }), write(client, 'second')]]
  ])('an expired token is renewed once for a racing read and writes (%s)', async (_, start) => {
    const client = await loggedIn()
    // A wallet to continue from, which the login makes useless
    await write(client, 'before')
    client.getAuthToken().$__expiresAt = 1
    validator.log.length = 0

    await Promise.all(start(client))

    expect(validator.logins()).toHaveLength(1)
    expect(metaIds()).toEqual(['first', 'second'])
    expect([...validator.molecules.values()].map(({ status }) => status)).not.toContain('rejected')
    const token = client.getAuthToken().getToken()
    expect(validator.writes().concat(validator.sent('Balance')).map(({ headers }) => headers['x-auth-token'])).toEqual([token, token, token])
  })

  test('after a rejected write the next one reads the head again', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', {
      reply: ({ data: { ProposeMolecule } }) => ({ data: { ProposeMolecule: { ...ProposeMolecule, status: 'rejected', reason: 'No' } } })
    })

    const [first, second] = await Promise.all([write(client, 'first'), write(client, 'second')])

    expect([first.success(), first.reason()]).toEqual([false, 'No'])
    expect(second.success()).toBe(true)
    expect(validator.sent('ContinuId')).toHaveLength(2)
  })

  test('a write that fails before signing does not disturb the next one', async () => {
    const client = await loggedIn()
    await write(client, 'before')

    await expect(client.transferToken({ bundleHash: 'd'.repeat(64), token: 'NONE', amount: 1 })).rejects.toThrow()

    expect((await write(client, 'after')).success()).toBe(true)
  })

  test('a waiting write cancelled by its signal is neither signed nor sent', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    once('ContinuId', { hold })
    const controller = new AbortController()
    const running = write(client, 'running')
    const waiting = failure(write(client, 'waiting', { signal: controller.signal }))
    await until(() => validator.sent('ContinuId').length === 1)

    controller.abort()

    expect((await waiting).name).toBe('AbortError')
    open()
    expect((await running).success()).toBe(true)
    expect(sign).toHaveBeenCalledTimes(1)
    expect((await write(client, 'next')).success()).toBe(true)
    expect(metaIds()).toEqual(['running', 'next'])
  })

  test('cancelAllQueries stops a write that is reading the head and the one waiting behind it', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    once('ContinuId', { hold })
    const writes = [failure(write(client, 'running')), failure(write(client, 'waiting'))]
    await until(() => validator.sent('ContinuId').length === 1)

    client.cancelAllQueries()

    expect((await Promise.all(writes)).map(({ name }) => name)).toEqual(['AbortError', 'AbortError'])
    open()
    expect(sign).not.toHaveBeenCalled()
    expect((await write(client, 'next')).success()).toBe(true)
    expect(metaIds()).toEqual(['next'])
  })

  test('giving up a place in the line does not let a later write overtake the running one', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    once('ProposeMolecule', { hold })
    const controller = new AbortController()
    const first = write(client, 'first')
    const second = failure(write(client, 'second', { signal: controller.signal }))
    const third = write(client, 'third')
    await until(() => validator.writes().length === 1)

    controller.abort()
    await second
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(metaIds()).toEqual(['first'])

    open()
    expect((await first).success()).toBe(true)
    expect((await third).success()).toBe(true)
  })

  test('writes keep the identity they were called with when the client switches to another', async () => {
    const [secretA, secretB] = [generateSecret(), generateSecret()]
    const client = await loggedIn({}, secretA)
    const bundleA = client.getBundle()
    const tokenA = client.getAuthToken().getToken()
    const { hold, open } = gate()
    once('ProposeMolecule', { hold })

    const a = Promise.all([write(client, 'a1'), write(client, 'a2')])
    await until(() => validator.writes().length === 1)
    await client.requestAuthToken({ secret: secretB })
    const b = await write(client, 'b1')
    open()

    expect((await a).map(response => response.success())).toEqual([true, true])
    expect(b.success()).toBe(true)
    // What A left behind must not leak into B's next write
    expect((await write(client, 'b2')).success()).toBe(true)

    const sent = validator.writes().map(({ body, headers }) => [
      body.variables.molecule.atoms[0].metaId, body.variables.molecule.bundle, headers['x-auth-token']
    ])
    const tokenB = client.getAuthToken().getToken()
    expect(sent).toEqual([
      ['a1', bundleA, tokenA], ['b1', client.getBundle(), tokenB], ['a2', bundleA, tokenA], ['b2', client.getBundle(), tokenB]
    ].sort((x, y) => sent.findIndex(([id]) => id === x[0]) - sent.findIndex(([id]) => id === y[0])))
  })

  test('a login finishing after the client switched to another identity does not replace its session', async () => {
    const client = makeClient()
    const { hold, open } = gate()
    once('ProposeMolecule', { hold })
    const a = client.requestAuthToken({ secret: generateSecret(), encrypt: true })
    await until(() => validator.logins().length === 1)
    await client.requestAuthToken({ secret: generateSecret() })
    const tokenB = client.getAuthToken()

    open()
    await a

    expect(client.getAuthToken()).toBe(tokenB)
    expect(client.client().getAuthToken()).toBe(tokenB.getToken())
    expect(client.client().cipherLink).toBe(false)
  })

  test('independent identities do not wait for each other', async () => {
    const a = await loggedIn()
    const b = await loggedIn()
    const { hold, open } = gate()
    validator.intercept = (op, body) => op === 'ProposeMolecule' && isWrite(body) ? { hold } : null

    const writes = [write(a, 'a'), write(b, 'b')]
    await until(() => validator.writes().length === 2)
    open()

    expect((await Promise.all(writes)).map(response => response.success())).toEqual([true, true])
  })

  test('runExclusive builds and sends a custom molecule between the other writes', async () => {
    const client = await loggedIn()

    const custom = client.runExclusive(async session => {
      const molecule = await session.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      return session.executeQuery(await session.createMoleculeMutation({ mutationClass: MutationProposeMolecule, molecule }))
    })
    const responses = await Promise.all([custom, write(client, 'after')])

    expect(responses.map(response => response.success())).toEqual([true, true])
    expect(metaIds()).toEqual(['custom', 'after'])
  })

  test.each([
    ['executeQuery', async client => {
      const molecule = await client.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      return client.executeQuery(await client.createMoleculeMutation({ mutationClass: MutationProposeMolecule, molecule }))
    }],
    ['the mutation itself', async client => {
      const molecule = await client.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      return (await client.createMoleculeMutation({ mutationClass: MutationProposeMolecule, molecule })).execute()
    }],
    ['runExclusive', client => client.runExclusive(async session => {
      const molecule = await session.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      return session.executeQuery(await session.createMoleculeMutation({ mutationClass: MutationProposeMolecule, molecule }))
    })]
  ])('the write after a molecule the caller built and sent with %s reads the head', async (_, send) => {
    const client = await loggedIn()
    expect((await send(client)).success()).toBe(true)
    const reads = validator.sent('ContinuId').length

    expect((await write(client, 'after')).success()).toBe(true)

    expect(validator.sent('ContinuId')).toHaveLength(reads + 1)
    await write(client, 'own')
    expect(validator.sent('ContinuId')).toHaveLength(reads + 1)
  })

  test('nested operations of one call do not deadlock', async () => {
    const client = await loggedIn()
    const shadow = batchId => new Wallet({ token: 'TKN', batchId })
    jest.spyOn(client, 'queryWallets').mockResolvedValue([shadow('one'), shadow('two')])

    const responses = await client.claimShadowWallets({ token: 'TKN' })

    expect(responses.map(response => response.success())).toEqual([true, true])
  })
})

describe('the outcome of a sent molecule', () => {
  test('the recovery digest matches the shared vector', () => {
    expect(recoveryDigest(
      '0340dad0f2eg0cb28e0ae95f218ed1c21b69c00150725da778993692cfgf70aa',
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
    )).toBe('18c0118e040558b2397ebf518dd0c7e26422e42749f9122cc01cd5dd1898edff')
  })

  test.each([
    ['https://node.example/graphql', true],
    ['http://localhost:8081/graphql', true],
    ['http://127.0.0.1/graphql', true],
    ['http://[::1]:80/graphql', true],
    ['http://node.example/graphql', false],
    ['http://127.0.0.1.example/graphql', false],
    ['http://10.0.0.1/graphql', false],
    ['nonsense', false]
  ])('the recovery secret may go to %s: %p', (uri, expected) => {
    expect(isProtectedEndpoint(uri)).toBe(expected)
  })

  test('every signed molecule, logins included, carries only the digest of a fresh secret', async () => {
    const client = makeClient()
    await client.requestAuthToken({ secret: generateSecret() })
    await write(client, 'first')

    const digests = validator.sent('ProposeMolecule').map(({ body }) => body.extensions.knishioRecovery)
    expect(digests).toHaveLength(2)
    expect(new Set(digests).size).toBe(2)
    digests.forEach(digest => expect(digest).toMatch(/^[0-9a-f]{64}$/))
    expect(validator.sent('ContinuId')[0].body.extensions).toBeUndefined()
  })

  const lost = { drop: 'after' }
  const respond = overrides => ({
    reply: ({ data: { ProposeMolecule } }) => ({ data: { ProposeMolecule: { ...ProposeMolecule, ...overrides } } })
  })

  test.each([
    ['the connection is lost', lost],
    ['HTTP 408', { status: 408, body: {} }],
    ['HTTP 500', { status: 500, body: { errors: [{ message: 'boom' }] } }],
    ['HTTP 503 that looks accepted', { status: 503, body: { data: { ProposeMolecule: { status: 'accepted' } } } }],
    ['a redirect', { status: 307, headers: { location: '/graphql' }, body: {} }],
    ['a truncated reply', { status: 200, body: '{"data":{"Propose' }],
    ['GraphQL errors', { status: 200, body: { data: null, errors: [{ message: 'timed out' }] } }],
    ['no result', { status: 200, body: { data: { ProposeMolecule: null } } }],
    ['another hash', respond({ molecularHash: '0'.repeat(64) })],
    ['no hash', respond({ molecularHash: null })],
    ['no status', respond({ status: null })],
    ['a pending status', respond({ status: 'pending' })],
    ['a duplicate', respond({ status: 'rejected', reason: 'Molecule with this hash already exists' })],
    ['a pruned duplicate', respond({ status: 'rejected', reason: 'Molecule with this hash already exists (pruned)' })]
  ])('unknown when %s; sent once', async (_, action) => {
    const client = await loggedIn()
    once('ProposeMolecule', action)

    const error = await failure(write(client, 'first'))

    expect(error).toBeInstanceOf(UnknownOutcomeException)
    expect(validator.writes()).toHaveLength(1)
    const { molecule } = validator.writes()[0].body.variables
    expect(error.molecularHash).toBe(molecule.molecularHash)
    expect(error.handle).toEqual({
      molecularHash: molecule.molecularHash,
      recoverySecret: expect.stringMatching(/^[0-9a-f]{64}$/),
      uri: validator.uri,
      cellSlug: 'cell',
      molecule
    })
  })

  describe('a signature that was sent has used up its key', () => {
    const refusal = status => ({ status, body: { errors: [{ message: 'no' }] } })
    const rejection = {
      reply: ({ data: { ProposeMolecule } }) => ({ data: { ProposeMolecule: { ...ProposeMolecule, status: 'rejected', reason: 'No' } } })
    }
    const headOf = client => validator.heads.get(client.getBundle())

    test.each([400, 401, 403, 404, 413, 429])('HTTP %i: an ordinary error with a handle; nothing else is signed there', async (status) => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const other = await loggedIn({ cellSlug: 'other' }, secret)
      const { position } = headOf(client)
      once('ProposeMolecule', refusal(status), isWrite)

      // The second write waits in line while the first is refused
      const [error, queued] = await Promise.all([failure(write(client, 'first')), failure(write(client, 'queued'))])

      expect(error).not.toBeInstanceOf(UnknownOutcomeException)
      expect(error.message).toContain(`HTTP ${ status }: no`)
      const { molecule } = validator.writes()[0].body.variables
      expect(error.handle).toMatchObject({ molecularHash: molecule.molecularHash, uri: validator.uri, molecule })
      expect(inspect(error, { depth: 9 }) + JSON.stringify(error)).not.toContain(error.handle.recoverySecret)

      sign.mockClear()
      for (const refused of [
        queued,
        await failure(write(client, 'second')),
        await failure(write(other, 'third')),
        await failure(client.requestAuthToken({ secret })),
        await failure(makeClient().requestAuthToken({ secret }))
      ]) {
        expect(refused).toBeInstanceOf(UnknownOutcomeException)
        expect(refused.handle).toEqual(error.handle)
        expect(refused.message).toContain('was refused')
      }
      expect(sign).not.toHaveBeenCalled()
      expect(signedAt().get(position).size).toBe(1)

      // The way out: the identical molecule, then on from the head it leaves behind
      expect((await client.resubmit(error.handle)).success()).toBe(true)
      const moved = headOf(client).position
      expect(moved).not.toBe(position)
      expect((await write(client, 'next')).success()).toBe(true)
      // After a 401 the client logs in first, and that login signs at the moved head
      expect(signedAt().has(moved)).toBe(true)
    })

    test('after a rejection that moved the head, the next write signs at the new one', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      once('ProposeMolecule', rejection)

      expect((await write(client, 'first')).success()).toBe(false)
      const moved = headOf(client).position
      expect(moved).not.toBe(position)
      expect((await write(client, 'second')).success()).toBe(true)

      expect(validator.writes().map(positionOf)).toEqual([position, moved])
    })

    test('after a rejection that did not move the head, nothing else is signed there', async () => {
      const client = await loggedIn()
      const head = headOf(client)
      once('ProposeMolecule', rejection)
      const response = await write(client, 'first')
      validator.heads.set(client.getBundle(), head)
      sign.mockClear()

      const error = await failure(write(client, 'second'))

      expect(error).toBeInstanceOf(UnknownOutcomeException)
      expect(error.message).toContain('was rejected: No')
      expect(error.molecularHash).toBe(response.clientMolecule().molecularHash)
      expect(sign).not.toHaveBeenCalled()

      // As soon as the validator names another head, writing goes on
      validator.heads.set(client.getBundle(), { position: 'b'.repeat(64), address: new Wallet({ secret: client.getSecret(), token: 'USER', position: 'b'.repeat(64), otsVersion: 1 }).address })
      expect((await write(client, 'third')).success()).toBe(true)
    })

    test('an outdated head that an accepted molecule was signed at is not signed at again', async () => {
      const client = await loggedIn()
      const head = headOf(client)
      await write(client, 'first')
      validator.heads.set(client.getBundle(), head)
      client.lastMoleculeQuery = null
      sign.mockClear()

      await expect(write(client, 'second')).rejects.toThrow('already used')

      expect(sign).not.toHaveBeenCalled()
    })

    test('a refused pointer-signed login keeps the pointer to itself', async () => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const { position } = headOf(client)
      once('ProposeMolecule', refusal(429))

      const refused = await failure(client.requestAuthToken({ secret }))
      expect(refused.message).toContain('HTTP 429')
      expect(await failure(client.requestAuthToken({ secret }))).toBeInstanceOf(UnknownOutcomeException)
      expect(signedAt().get(position).size).toBe(1)

      expect((await client.resubmit(refused.handle)).success()).toBe(true)
      expect((await client.requestAuthToken({ secret })).success()).toBe(true)
    })

    test('a rejected pointer-signed login falls back to an AUTH wallet and keeps the pointer to itself', async () => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const head = headOf(client)
      once('ProposeMolecule', rejection)
      const login = client.requestAuthToken({ secret })
      await until(() => validator.logins().length === 1)
      validator.heads.set(client.getBundle(), head)
      await login

      expect(validator.logins().map(({ body }) => body.variables.molecule.atoms[0].token)).toEqual(['USER', 'AUTH'])
      validator.heads.set(client.getBundle(), head)
      await expect(write(client, 'first')).rejects.toThrow('was rejected')
    })

    test('a refused first login does not stand in the way of the next, at another position', async () => {
      const client = makeClient()
      const secret = generateSecret()
      once('ProposeMolecule', refusal(429))

      const refused = await failure(client.requestAuthToken({ secret }))
      expect(refused.handle.molecule.atoms[0].token).toBe('AUTH')

      // Also when nobody asks for the login by name
      expect((await write(client, 'first')).success()).toBe(true)
      const [first, second] = validator.logins().map(positionOf)
      expect(second).not.toBe(first)
    })

    test('sending a decided molecule once more does not undo the verdict', async () => {
      const client = await loggedIn()
      once('ProposeMolecule', { drop: 'after' })
      const { handle } = await failure(write(client, 'first'))
      expect((await client.resolveOutcome(handle)).status).toBe('accepted')
      const { position } = handle.molecule.atoms[0]

      await expect(client.resubmit(handle)).rejects.toBeInstanceOf(UnknownOutcomeException)

      expect(signedMolecule(client.getBundle(), position).outcome).toBe('accepted')
      expect((await write(client, 'second')).success()).toBe(true)
    })

    /** Nothing accepts the connection of a proposal until the returned function is called */
    function proposalsDoNotConnect () {
      const { fetch } = globalThis
      globalThis.fetch = (input, init) => /ProposeMolecule/.test(init.body)
        ? Promise.reject(new TypeError('fetch failed', { cause: Object.assign(new Error(), { syscall: 'connect' }) }))
        : fetch(input, init)
      return () => { globalThis.fetch = fetch }
    }

    /** The molecule signed first is the only one its position ever gets; resubmit is the way on */
    async function staysReserved (client, error, position) {
      expect(error).not.toBeInstanceOf(UnknownOutcomeException)
      const { molecularHash } = signatures.at(-1)
      expect(signatures.at(-1).position).toBe(position)
      expect(error.handle).toMatchObject({ molecularHash, molecule: { molecularHash } })
      expect(inspect(error, { depth: 9 }) + JSON.stringify(error)).not.toContain(error.handle.recoverySecret)
      const count = signatures.length

      const refused = await failure(write(client, 'other'))
      expect(refused).toBeInstanceOf(UnknownOutcomeException)
      expect(refused.outcome).toBe('unsent')
      expect(refused.message).toContain('was signed but not sent')
      expect(refused.handle).toEqual(error.handle)
      expect(signatures).toHaveLength(count)

      expect((await client.resubmit(error.handle)).success()).toBe(true)
      expect(validator.sent('ProposeMolecule').at(-1).body.variables.molecule).toEqual(error.handle.molecule)
      const moved = headOf(client).position
      expect(moved).not.toBe(position)
      expect((await write(client, 'next')).success()).toBe(true)
      expect(signatures.at(-1).position).toBe(moved)
    }

    test('a refused connection: the signed molecule keeps its position', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      const reconnect = proposalsDoNotConnect()
      const error = await failure(write(client, 'first'))
      expect(error.message).toContain('fetch failed')

      // Still unreachable: the way out does not work yet, and changes nothing
      const again = await failure(client.resubmit(error.handle))
      expect(again).not.toBeInstanceOf(UnknownOutcomeException)
      expect(again.handle).toEqual(error.handle)
      reconnect()

      await staysReserved(client, error, position)
    })

    test('a local check that fails after signing: the molecule keeps its position', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      const check = jest.spyOn(Molecule.prototype, 'check').mockImplementationOnce(() => { throw new TypeError('check failed') })
      const error = await failure(write(client, 'first'))
      check.mockRestore()
      expect(error.message).toBe('check failed')

      await staysReserved(client, error, position)
    })

    test('encryption that fails after signing: the molecule keeps its position', async () => {
      validator.wallet = new Wallet({ secret: generateSecret(), token: 'AUTH' })
      const client = makeClient()
      await client.requestAuthToken({ secret: generateSecret(), encrypt: true })
      const { position } = headOf(client)
      const encrypt = jest.spyOn(Wallet.prototype, 'encryptStringML').mockRejectedValueOnce(new Error('no cipher'))
      const error = await failure(write(client, 'first'))
      encrypt.mockRestore()
      expect(error.message).toContain('no cipher')

      await staysReserved(client, error, position)
    })

    test('cancelling after signing, before sending: the molecule keeps its position', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      const controller = new AbortController()
      const implementation = sign.getMockImplementation()
      sign.mockImplementationOnce(function (options) {
        const result = implementation.call(this, options)
        controller.abort()
        return result
      })
      const [error, waiting] = await Promise.all([
        failure(write(client, 'first', { signal: controller.signal })),
        failure(write(client, 'waiting', { signal: controller.signal }))
      ])
      expect(error.name).toBe('AbortError')
      // The other one was never signed: it must not claim the handle
      expect(waiting.name).toBe('AbortError')
      expect(waiting.handle).toBeUndefined()
      expect(validator.writes()).toHaveLength(0)

      await staysReserved(client, error, position)
    })

    /** A token wallet the caller supplies, the same one every time */
    const tokenWallet = (client, position = 'e'.repeat(64)) => {
      const wallet = new Wallet({ secret: client.getSecret(), token: 'TKN', position, otsVersion: 1 })
      wallet.balance = '10'
      return wallet
    }
    const transfer = (client, amount) =>
      client.transferToken({ bundleHash: 'd'.repeat(64), token: 'TKN', amount, sourceWallet: tokenWallet(client) })

    test.each([
      ['metadata without any fields',
        client => client.createMeta({ metaType: 'Test', metaId: 'x', meta: {} }),
        client => write(client, 'valid')],
      ['a malformed policy',
        client => client.createMeta({ metaType: 'Test', metaId: 'x', meta: { name: 'x', readPolicy: '{"name":["nobody"]}' } }),
        client => write(client, 'valid')],
      ['a rule without entries',
        client => client.createRule({ metaType: 'Test', metaId: 'x', rule: [] }),
        client => write(client, 'valid')],
      ['a peer without a host',
        client => client.registerPeer({ host: '' }),
        client => write(client, 'valid')],
      ['an amount that is not a number', client => transfer(client, NaN), client => transfer(client, 1)],
      ['a negative amount', client => transfer(client, -1), client => transfer(client, 1)]
    ])('invalid input spends no position: %s', async (_, invalid, valid) => {
      const client = await loggedIn()
      signatures.length = 0

      const error = await failure(invalid(client))
      expect(error).not.toBeInstanceOf(UnknownOutcomeException)
      expect(error.handle).toBeUndefined()
      expect(signatures).toEqual([])

      expect((await valid(client)).success()).toBe(true)
      expect(signatures).toHaveLength(1)
    })

    test('a failure or cancellation before signing reserves nothing', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      once('ContinuId', { status: 500, body: {} })
      expect((await failure(write(client, 'first'))).handle).toBeUndefined()

      const { hold, open } = gate()
      once('ContinuId', { hold })
      const controller = new AbortController()
      const cancelled = failure(write(client, 'second', { signal: controller.signal }))
      await until(() => validator.sent('ContinuId').length === 2)
      controller.abort()
      expect((await cancelled).handle).toBeUndefined()
      open()

      expect(signatures.filter(signature => signature.position === position)).toEqual([])
      expect((await write(client, 'third')).success()).toBe(true)
      expect(signatures.at(-1).position).toBe(position)
    })

    test('a pointer-signed login that could not connect keeps the pointer to itself', async () => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const { position } = headOf(client)
      const reconnect = proposalsDoNotConnect()
      const error = await failure(client.requestAuthToken({ secret }))
      reconnect()
      expect(signatures.at(-1).position).toBe(position)

      const refused = await failure(client.requestAuthToken({ secret }))
      expect(refused).toBeInstanceOf(UnknownOutcomeException)
      expect(refused.handle).toEqual(error.handle)

      expect((await client.resubmit(error.handle)).success()).toBe(true)
      expect((await client.requestAuthToken({ secret })).success()).toBe(true)
    })

    test('a first login that could not connect does not stand in the way of the next', async () => {
      const secret = generateSecret()
      const client = makeClient()
      const reconnect = proposalsDoNotConnect()
      expect((await failure(client.requestAuthToken({ secret }))).handle.molecule.atoms[0].token).toBe('AUTH')
      reconnect()

      expect((await client.requestAuthToken({ secret })).success()).toBe(true)
      expect(signatures).toHaveLength(2)
      expect(signatures[1].position).not.toBe(signatures[0].position)
    })

    test('a molecule from createMolecule() is reserved when the caller signs it, and cannot be changed then', async () => {
      const client = await loggedIn()
      const molecule = await client.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      molecule.initMeta({ meta: { name: 'y' }, metaType: 'Test', metaId: 'changed' })

      expect(() => molecule.sign()).toThrow(UnknownOutcomeException)
      const error = await failure(write(client, 'other'))
      expect(error.outcome).toBe('unsent')
      expect((await client.resubmit(error.handle)).success()).toBe(true)
      expect(metaIds()).toEqual(['custom'])
    })

    test('a molecule the caller signed keeps its position to itself too, and may be sent again', async () => {
      const client = await loggedIn()
      const molecule = await client.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()
      const mutation = await client.createMoleculeMutation({ mutationClass: MutationProposeMolecule, molecule })
      once('ProposeMolecule', refusal(429))

      await expect(client.executeQuery(mutation)).rejects.toThrow('HTTP 429')
      await expect(write(client, 'second')).rejects.toBeInstanceOf(UnknownOutcomeException)
      expect((await client.executeQuery(mutation)).success()).toBe(true)
      expect((await write(client, 'third')).success()).toBe(true)
    })
  })

  describe('the record of signed positions', () => {
    const headOf = client => validator.heads.get(client.getBundle())
    const rejectWith = reason => {
      validator.intercept = (op, body) => op === 'ProposeMolecule'
        ? { status: 200, body: { data: { ProposeMolecule: { molecularHash: body.variables.molecule.molecularHash, status: 'rejected', reason } } } }
        : null
    }

    /** Lets the client build a molecule for the current head and sign it */
    async function signCustom (client, metaId) {
      const molecule = await client.createMolecule()
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId })
      molecule.sign()
    }

    test('concurrent calls that read the same head make one signature', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      signatures.length = 0
      const bothRead = gate()
      const { getSourceWallet } = client
      const reads = jest.spyOn(client, 'getSourceWallet').mockImplementation(async function () {
        const wallet = await getSourceWallet.call(this)
        if (reads.mock.calls.length === 2) {
          bothRead.open()
        }
        await bothRead.hold
        return wallet
      })

      const results = await client.runExclusive(session =>
        Promise.allSettled([write(session, 'first'), write(session, 'second')]))

      expect(reads).toHaveBeenCalledTimes(2)
      expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
      expect(signatures.map(signature => signature.position)).toEqual([position])
      expect(validator.writes()).toHaveLength(1)
    })

    test.each([
      ['one client', (client) => client],
      ['two clients', (client, secret) => loggedIn({ cellSlug: 'other' }, secret)]
    ])('two molecules made by %s for the same head: only the first is signed', async (_, another) => {
      const secret = generateSecret()
      const a = await loggedIn({}, secret)
      const b = await another(a, secret)
      signatures.length = 0

      const molecules = await Promise.all([a.createMolecule(), b.createMolecule()])
      molecules.forEach((molecule, i) => molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: `custom${ i }` }))
      expect(molecules[0].sourceWallet.position).toBe(molecules[1].sourceWallet.position)

      molecules[0].sign()
      expect(() => molecules[1].sign()).toThrow(UnknownOutcomeException)
      expect(signatures).toHaveLength(1)
      expect(molecules[1].atoms[0].otsFragment).toBeFalsy()
    })

    test('a second loaded copy of the SDK shares the record', async () => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      let copy
      await jest.isolateModulesAsync(async () => { copy = await import('../src') })
      expect(copy.KnishIOClient).not.toBe(KnishIOClient)
      const other = new copy.KnishIOClient({ uri: validator.uri, cellSlug: 'cell', otsVersion: 1 })
      await other.requestAuthToken({ secret })
      once('ProposeMolecule', { drop: 'before' }, isWrite)
      const { handle } = await failure(write(client, 'first'))

      const error = await failure(write(other, 'second'))

      expect(error).toBeInstanceOf(copy.UnknownOutcomeException)
      expect(error.handle).toEqual(handle)
    })

    test.each([
      ['createMoleculeMutation', (client, molecule) => client.createMoleculeMutation({ mutationClass: MutationCreateMeta, molecule })],
      ['the mutation class', (client, molecule) => new MutationCreateMeta(client.client(), client, molecule)]
    ])('a molecule the caller built and the SDK signs, twice at one position (%s)', async (_, mutationFor) => {
      const client = await loggedIn()
      const { position } = headOf(client)
      signatures.length = 0
      const build = async (metaId) => {
        const molecule = new Molecule({
          secret: client.getSecret(),
          bundle: client.getBundle(),
          sourceWallet: new Wallet({ secret: client.getSecret(), token: 'USER', position, otsVersion: 1 }),
          cellSlug: 'cell',
          version: 4
        })
        const mutation = await mutationFor(client, molecule)
        mutation.fillMolecule({ metaType: 'Test', metaId, meta: { name: 'x' } })
      }

      await build('first')
      await expect(build('second')).rejects.toBeInstanceOf(UnknownOutcomeException)

      expect(signatures.map(signature => signature.position)).toEqual([position])
    })

    test('a molecule labelled with another bundle still uses up the key of its secret', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      signatures.length = 0
      const sourceWallet = () => new Wallet({ secret: client.getSecret(), token: 'USER', position, otsVersion: 1 })
      const molecule = await client.createMolecule({ secret: client.getSecret(), bundle: 'f'.repeat(64), sourceWallet: sourceWallet() })
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'custom' })
      molecule.sign()

      await expect(write(client, 'second')).rejects.toThrow()

      expect(signatures).toHaveLength(1)
    })

    test('an early position is remembered after many accepted and rejected molecules', async () => {
      const client = await loggedIn()
      const early = [headOf(client)]
      await write(client, 'first')
      rejectWith('No')
      early.push(headOf(client))
      client.lastMoleculeQuery = null
      expect((await write(client, 'rejected')).success()).toBe(false)
      validator.intercept = () => null
      // A rejection normally moves the head; this one goes on from another wallet
      const next = new Wallet({ secret: client.getSecret(), token: 'USER', otsVersion: 1 })
      validator.heads.set(client.getBundle(), { position: next.position, address: next.address })
      for (let i = 0; i < 40; i++) {
        const isRejected = i % 2 === 1
        once('ProposeMolecule', isRejected
          ? { reply: ({ data }) => ({ data: { ProposeMolecule: { ...data.ProposeMolecule, status: 'rejected', reason: 'No' } } }) }
          : null)
        expect((await write(client, `write${ i }`)).success()).toBe(!isRejected)
      }
      signatures.length = 0

      for (const head of early) {
        validator.heads.set(client.getBundle(), head)
        await expect(signCustom(client, 'late')).rejects.toThrow()
        expect(signatures).toEqual([])
      }
    })

    test.each([
      ['another endpoint', client => client.setUri(validator.uri.replace('127.0.0.1', 'localhost'))],
      ['another identity and back', (client, secret) => { client.setSecret(generateSecret()); client.setSecret(secret) }],
      ['another cell', client => client.setCellSlug('other')],
      ['a logout', (client, secret) => { client.deinitialize(); client.setSecret(secret) }]
    ])('a used position is remembered after %s', async (_, change) => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const used = headOf(client)
      await write(client, 'first')
      const bundle = client.getBundle()
      validator.heads.set(bundle, used)
      signatures.length = 0

      await change(client, secret)
      // Read the head instead of continuing from the last write
      client.lastMoleculeQuery = null

      await expect(signCustom(client, 'second')).rejects.toThrow('already used')
      expect(signatures).toEqual([])
    })

    test.each([
      ['at once', () => {}],
      ['after a logout', (client, secret) => { client.deinitialize(); client.setSecret(secret) }],
      ['by another client', (client, secret) => {
        const other = makeClient()
        other.setSecret(secret)
        return other
      }],
      ['after a later login that worked', async (client, secret) => {
        await client.requestAuthToken({ secret })
        client.getAuthToken().$__expiresAt = 1
      }]
    ])('a lost login that is refused when sent again still stops implicit logins (%s)', async (_, meanwhile) => {
      const secret = generateSecret()
      const client = makeClient()
      once('ProposeMolecule', { drop: 'before' })
      const lost = await failure(client.requestAuthToken({ secret }))
      expect(lost).toBeInstanceOf(UnknownOutcomeException)
      once('ProposeMolecule', { status: 429, body: {} })
      expect((await failure(client.resubmit(lost.handle))).message).toContain('HTTP 429')

      const writer = await meanwhile(client, secret) || client
      signatures.length = 0
      const error = await failure(write(writer, 'first'))

      expect(error).toBeInstanceOf(UnknownOutcomeException)
      expect([error.outcome, error.molecularHash]).toEqual(['unknown', lost.molecularHash])
      expect(signatures).toEqual([])

      expect((await client.resubmit(lost.handle)).success()).toBe(true)
      expect((await write(writer, 'second')).success()).toBe(true)
    })

    /** A position with letters and a leading zero, so that every spelling below differs from it */
    const plain = () => `0a${ Wallet.generatePosition(62) }`
    const spellings = [
      ['in upper case', position => position.toUpperCase()],
      ['without its leading zero', position => position.slice(1)],
      ['with more leading zeros', position => `00${ position }`]
    ]
    const signerAt = (client, position) => new Wallet({ secret: client.getSecret(), token: 'USER', position, otsVersion: 1 })

    /** A client whose first molecule was signed at a plain position and refused */
    async function refusedAt (position) {
      const client = await loggedIn()
      validator.heads.set(client.getBundle(), { position, address: signerAt(client, position).address })
      once('ProposeMolecule', { status: 429, body: {} })
      const { handle } = await failure(write(client, 'first'))
      expect(handle.molecule.atoms[0].position).toBe(position)
      signatures.length = 0
      return { client, handle }
    }

    test('the head coming back in upper case names the same key', async () => {
      const position = plain()
      const { client, handle } = await refusedAt(position)
      const { address } = headOf(client)
      validator.heads.set(client.getBundle(), { position: position.toUpperCase(), address })

      const error = await failure(write(client, 'second'))

      expect(error).toBeInstanceOf(UnknownOutcomeException)
      expect(error.handle).toEqual(handle)
      expect(signatures).toEqual([])
    })

    test.each(spellings.slice(1))('a head %s is malformed', async (_, respell) => {
      const position = plain()
      const { client } = await refusedAt(position)
      const { address } = headOf(client)
      validator.heads.set(client.getBundle(), { position: respell(position), address })

      await expect(write(client, 'second')).rejects.toThrow('unusable ContinuID wallet')

      expect(signatures).toEqual([])
    })

    test.each(spellings)('a source wallet at a used position %s names the same key', async (_, respell) => {
      const position = plain()
      const { client, handle } = await refusedAt(position)
      const sourceWallet = signerAt(client, respell(position))
      expect(sourceWallet.key).toBe(signerAt(client, position).key)

      const error = await failure(client.createMolecule({ sourceWallet }))
      expect(error).toBeInstanceOf(UnknownOutcomeException)
      expect(error.handle).toEqual(handle)

      // The same for a molecule built without the client
      const molecule = new Molecule({ secret: client.getSecret(), bundle: client.getBundle().toUpperCase(), sourceWallet, cellSlug: 'cell' })
      const fill = async () => (await client.createMoleculeMutation({ mutationClass: MutationCreateMeta, molecule }))
        .fillMolecule({ metaType: 'Test', metaId: 'second', meta: { name: 'x' } })
      await expect(fill()).rejects.toBeInstanceOf(UnknownOutcomeException)
      expect(signatures).toEqual([])
    })

    test('a position that is not hexadecimal and the number it stands for are the same key', async () => {
      const client = await loggedIn()
      const word = 'not hexadecimal'
      const number = shake256(word, 256)
      expect(signerAt(client, word).key).toBe(signerAt(client, number).key)
      const molecule = await client.createMolecule({ sourceWallet: signerAt(client, word) })
      molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'first' })
      molecule.sign()

      await expect(client.createMolecule({ sourceWallet: signerAt(client, number) })).rejects.toBeInstanceOf(UnknownOutcomeException)
    })

    test('two spellings of one secret are the same signer', async () => {
      const secret = `0a${ generateSecret().slice(2) }`
      const position = plain()
      const [a, b] = await Promise.all([loggedIn({}, secret), loggedIn({}, secret.toUpperCase())])
      expect(b.getBundle()).not.toBe(a.getBundle())
      expect(signerAt(b, position).key).toBe(signerAt(a, position).key)
      const signFrom = async (client) => {
        const molecule = await client.createMolecule({ sourceWallet: signerAt(client, position) })
        molecule.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: client.getBundle() })
        molecule.sign()
      }
      signatures.length = 0

      await signFrom(a)
      await expect(signFrom(b)).rejects.toThrow('already used')

      expect(signatures).toHaveLength(1)
    })

    test('a rejection that leaves the head in place gives out the handle and says what to do', async () => {
      const client = await loggedIn()
      const { position } = headOf(client)
      rejectWith('Validator is catching up')
      const response = await write(client, 'first')
      expect(response.success()).toBe(false)
      const handle = response.handle()
      expect(handle.molecule.atoms[0].position).toBe(position)
      expect(inspect(response, { depth: 9 })).not.toContain(handle.recoverySecret)

      const error = await failure(write(client, 'second'))
      expect(error.handle).toEqual(handle)
      expect(error.message).toMatch(/Validator is catching up\. If the reason was temporary.*resubmit\(\)\. Otherwise.*cannot be used again by this process/)

      validator.intercept = () => null
      const accepted = await client.resubmit(handle)
      expect(accepted.success()).toBe(true)
      expect(accepted.handle()).toBeNull()
      expect((await write(client, 'third')).success()).toBe(true)
    })

    test('a rejected login gives out the handle on its exception', async () => {
      rejectWith('No')
      const error = await failure(makeClient().requestAuthToken({ secret: generateSecret() }))

      expect(error.name).toBe('AuthorizationRejectedException')
      expect(error.handle.molecularHash).toBe(signatures.at(-1).molecularHash)
    })

    test('a stored handle does not replace the record of another molecule at its position', async () => {
      const secret = generateSecret()
      const client = await loggedIn({}, secret)
      const { position } = headOf(client)
      const foreign = new Molecule({
        secret,
        bundle: client.getBundle(),
        sourceWallet: new Wallet({ secret, token: 'USER', position, otsVersion: 1 }),
        cellSlug: 'cell'
      })
      foreign.initMeta({ meta: { name: 'x' }, metaType: 'Test', metaId: 'foreign' })
      foreign.molecularHash = 'a'.repeat(64)
      once('ProposeMolecule', { drop: 'before' })
      const lost = await failure(write(client, 'first'))
      const handle = { ...lost.handle, molecularHash: foreign.molecularHash, molecule: JSON.parse(JSON.stringify(foreign)) }

      await client.resolveOutcome(handle)

      const error = await failure(client.resubmit(handle))
      expect(error.molecularHash).toBe(lost.molecularHash)
      expect(validator.writes()).toHaveLength(1)
    })
  })

  test('a refused connection is an ordinary error', async () => {
    const client = await loggedIn()
    await write(client, 'before')
    // The next write continues without a read, so the proposal is the first to find nobody there
    await validator.close()
    // Let fetch notice that its idle connection is gone; before that it cannot tell what was sent
    await new Promise(resolve => setTimeout(resolve, 50))

    const error = await failure(write(client, 'first'))

    expect(sign).toHaveBeenCalled()
    expect(error.message).toContain('fetch failed')
    expect(error).not.toBeInstanceOf(UnknownOutcomeException)
    validator = await fakeValidator()
  })

  test('cancelling or timing out after the molecule was sent is unknown', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    validator.intercept = op => op === 'ProposeMolecule' ? { hold } : null
    const controller = new AbortController()
    const cancelled = failure(write(client, 'first', { signal: controller.signal }))
    await until(() => validator.writes().length === 1)

    controller.abort()
    const error = await cancelled
    expect(error).toBeInstanceOf(UnknownOutcomeException)
    expect(error.cause.name).toBe('AbortError')
    await until(() => validator.writes()[0].closed)
    open()

    const other = await loggedIn()
    other.$__client.$__requestTimeout = 100
    const slow = gate()
    once('ProposeMolecule', { hold: slow.hold })
    expect(await failure(write(other, 'second'))).toBeInstanceOf(UnknownOutcomeException)
    slow.open()
  })

  test('the handle does not show up when the exception is printed or serialized', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', lost)
    const error = await failure(write(client, 'first'))
    const { recoverySecret, molecule } = error.handle

    for (const text of [String(error), error.stack, JSON.stringify(error), inspect(error, { depth: 9 })]) {
      expect(text).not.toContain(recoverySecret)
      expect(text).not.toContain(molecule.atoms[0].otsFragment)
    }
  })

  test('resolves an accepted molecule, then writes on from the new head', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', lost)
    const { handle } = await failure(write(client, 'first'))
    sign.mockClear()

    // The handle survives being stored
    const outcome = await client.resolveOutcome(JSON.parse(JSON.stringify(handle)))

    expect(outcome).toEqual({ molecularHash: handle.molecularHash, status: 'accepted', reason: null })
    expect(sign).not.toHaveBeenCalled()
    expect(validator.writes()).toHaveLength(1)
    // The secret alone authorizes it
    expect(validator.sent('RecoverMolecule')[0].headers['x-auth-token']).toBe('')
    expect((await write(client, 'second')).success()).toBe(true)
  })

  test('refuses to sign another molecule at an undecided position until it is resolved', async () => {
    const client = await loggedIn()
    // Never arrived: the validator still names the same head
    once('ProposeMolecule', { drop: 'before' })
    const error = await failure(write(client, 'first'))
    sign.mockClear()

    expect(await failure(write(client, 'second'))).toMatchObject(sameAs(error))
    expect(await failure(client.requestAuthToken({ secret: client.getSecret() }))).toMatchObject(sameAs(error))
    expect(sign).not.toHaveBeenCalled()
    expect(validator.sent('ProposeMolecule')).toHaveLength(1)

    // Not a receipt, so not a rejection either
    expect((await client.resolveOutcome(error.handle)).status).toBe('unknown')
    expect(await failure(write(client, 'third'))).toMatchObject(sameAs(error))

    const response = await client.resubmit(error.handle)

    expect(response.success()).toBe(true)
    const [first, again] = validator.sent('ProposeMolecule')
    expect(again.body).toEqual(first.body)
    expect(sign).not.toHaveBeenCalled()
    expect((await write(client, 'fourth')).success()).toBe(true)
  })

  test('a pending or rejected molecule is reported as such; only a moved head ends the block', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', { drop: 'before' })
    const { handle } = await failure(write(client, 'first'))
    const record = { status: 'pending', reason: null, digest: recoveryDigest(handle.molecularHash, handle.recoverySecret) }
    validator.molecules.set(handle.molecularHash, record)

    expect((await client.resolveOutcome(handle)).status).toBe('pending')
    await expect(write(client, 'second')).rejects.toBeInstanceOf(UnknownOutcomeException)

    Object.assign(record, { status: 'rejected', reason: 'No' })
    expect(await client.resolveOutcome(handle)).toMatchObject({ status: 'rejected', reason: 'No' })
    await expect(write(client, 'second')).rejects.toThrow('was rejected: No')

    // The validator moves the head to the I atom of an ordinarily rejected molecule
    const { walletAddress, position } = handle.molecule.atoms.find(({ isotope }) => isotope === 'I')
    validator.heads.set(client.getBundle(), { address: walletAddress, position })
    expect((await write(client, 'second')).success()).toBe(true)
  })

  test('another client of the same identity in this process respects the undecided position', async () => {
    const secret = generateSecret()
    const first = await loggedIn({}, secret)
    const second = await loggedIn({ cellSlug: 'other' }, secret)
    once('ProposeMolecule', { drop: 'before' })
    const error = await failure(write(first, 'first'))
    sign.mockClear()

    expect(await failure(write(second, 'second'))).toMatchObject(sameAs(error))
    expect(sign).not.toHaveBeenCalled()

    // Whichever client gets the verdict frees the position for both
    expect((await second.resubmit(error.handle)).success()).toBe(true)
    expect((await write(first, 'third')).success()).toBe(true)
  })

  /** A handle as a new process finds it in its store: nothing in memory knows about it */
  async function restoredHandle (secret, action) {
    const client = await loggedIn({}, secret)
    once('ProposeMolecule', action)
    const { handle } = await failure(write(client, 'first'))
    // The process-wide record of src/libraries/identityLane.js
    globalThis[Symbol.for('@wishknish/knishio-client-js/identity-lanes/1')].delete(client.getBundle())
    validator.log.length = 0
    sign.mockClear()
    return JSON.parse(JSON.stringify(handle))
  }

  test.each([
    ['resolveOutcome answers unknown', (client, handle) => client.resolveOutcome(handle), () => null],
    ['resolveOutcome answers pending', (client, handle) => client.resolveOutcome(handle), handle => {
      const digest = recoveryDigest(handle.molecularHash, handle.recoverySecret)
      validator.molecules.set(handle.molecularHash, { status: 'pending', reason: null, digest })
    }],
    ['a resubmission is refused', (client, handle) => failure(client.resubmit(handle)), () =>
      once('ProposeMolecule', { status: 429, body: {} }, isWrite)],
    ['a resubmission is lost', (client, handle) => failure(client.resubmit(handle)), () =>
      once('ProposeMolecule', { drop: 'before' }, isWrite)]
  ])('a handle loaded from a store blocks its position after %s', async (_, recover, prepare) => {
    const secret = generateSecret()
    const client = await loggedIn({}, secret)
    const handle = await restoredHandle(secret, { drop: 'before' })
    prepare(handle)

    await recover(client, handle)
    sign.mockClear()

    const error = await failure(write(client, 'second'))
    expect(error).toBeInstanceOf(UnknownOutcomeException)
    expect(error.molecularHash).toBe(handle.molecularHash)
    expect(sign).not.toHaveBeenCalled()
  })

  test('without a session, a resubmission signs in from a fresh AUTH wallet and drops that session', async () => {
    const secret = generateSecret()
    const handle = await restoredHandle(secret, { drop: 'before' })
    const client = makeClient()
    client.setSecret(secret)

    expect((await client.resubmit(handle)).success()).toBe(true)

    const [login, resubmitted] = validator.sent('ProposeMolecule')
    const [signer] = login.body.variables.molecule.atoms
    expect([signer.isotope, signer.token]).toEqual(['U', 'AUTH'])
    expect(signer.position).not.toBe(handle.molecule.atoms[0].position)
    expect(resubmitted.body.variables.molecule).toEqual(handle.molecule)
    expect(resubmitted.headers['x-auth-token']).toMatch(/^[0-9a-f-]{36}$/)
    expect(client.getAuthToken()).toBeUndefined()

    // The next write signs in from the head the molecule left behind
    const head = handle.molecule.atoms.find(({ isotope }) => isotope === 'I').position
    expect((await write(client, 'second')).success()).toBe(true)
    expect(positionOf(validator.logins()[1])).toBe(head)
  })

  /** The validator forgets a token that the client still believes in */
  function endSession (token) {
    validator.intercept = (op, body, headers) => token === headers['x-auth-token']
      ? { status: 401, body: { data: null, errors: [{ message: 'Access token not recognized' }] } }
      : null
  }

  test('a resubmission refused because the session has ended succeeds on the second call', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', { drop: 'before' })
    const { handle } = await failure(write(client, 'first'))
    endSession(client.getAuthToken().getToken())
    validator.log.length = 0

    const refused = await failure(client.resubmit(handle))
    expect(refused).not.toBeInstanceOf(UnknownOutcomeException)
    expect(refused.message).toContain('HTTP 401')
    // The refusal decides nothing
    await expect(write(client, 'second')).rejects.toBeInstanceOf(UnknownOutcomeException)

    expect((await client.resubmit(handle)).success()).toBe(true)
    expect(validator.logins().map(({ body }) => body.variables.molecule.atoms[0].token)).toEqual(['AUTH'])
    expect((await write(client, 'second')).success()).toBe(true)
  })

  test('after a read refused because the session has ended, the client logs in again', async () => {
    const client = await loggedIn()
    endSession(client.getAuthToken().getToken())

    await expect(client.queryBalance({ token: 'USER' })).rejects.toThrow('HTTP 401')
    expect(validator.logins()).toHaveLength(0)
    expect(client.getAuthToken()).toBeUndefined()

    await client.queryBalance({ token: 'USER' })
    expect(validator.logins()).toHaveLength(1)
  })

  test('a late refusal of an old token does not end the new session', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    const old = client.getAuthToken().getToken()
    validator.intercept = (op, body, headers) => op === 'Balance' && headers['x-auth-token'] === old
      ? hold.then(() => ({ status: 401, body: {} }))
      : null
    const late = failure(client.queryBalance({ token: 'USER' }))
    await until(() => validator.sent('Balance').length === 1)
    await client.requestAuthToken({ secret: client.getSecret() })
    const token = client.getAuthToken()

    open()
    await late

    expect(client.getAuthToken()).toBe(token)
    expect((await write(client, 'first')).success()).toBe(true)
    expect(validator.logins()).toHaveLength(1)
  })

  test.each([
    ['rejected', { reply: ({ data }) => ({ data: { ProposeMolecule: { ...data.ProposeMolecule, status: 'rejected', reason: 'No' } } }) }],
    ['lost', { drop: 'after' }]
  ])('if that sign-in is %s, nothing is resubmitted', async (_, action) => {
    const secret = generateSecret()
    const handle = await restoredHandle(secret, { drop: 'before' })
    const client = makeClient()
    client.setSecret(secret)
    once('ProposeMolecule', action)

    await expect(client.resubmit(handle)).rejects.toThrow()

    expect(validator.logins()).toHaveLength(1)
    expect(validator.writes()).toHaveLength(0)
  })

  test('a molecule of another identity is not resubmitted', async () => {
    const handle = await restoredHandle(generateSecret(), { drop: 'before' })
    const client = await loggedIn()

    await expect(client.resubmit(handle)).rejects.toThrow('another identity')

    expect(validator.log).toHaveLength(0)
  })

  test.each(['accepted', 'rejected'])('a result that is %s decides even next to errors', async (status) => {
    const client = await loggedIn()
    once('ProposeMolecule', {
      reply: ({ data: { ProposeMolecule } }) => ({
        data: { ProposeMolecule: { ...ProposeMolecule, status, reason: 'because' } },
        errors: [{ message: 'broadcast failed' }]
      })
    })

    const response = await write(client, 'first')

    expect([response.status(), response.reason()]).toEqual([status, 'because'])
  })

  const refusedBy = (code, extra) => new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code, ...extra }) })
  test.each([
    ['connection refused', refusedBy('ECONNREFUSED', { syscall: 'connect' }), false],
    ['host unreachable', refusedBy('EHOSTUNREACH', { syscall: 'connect' }), false],
    ['network unreachable', refusedBy('ENETUNREACH', { syscall: 'connect' }), false],
    ['DNS', refusedBy('ENOTFOUND', { syscall: 'getaddrinfo' }), false],
    ['self-signed certificate', refusedBy('DEPTH_ZERO_SELF_SIGNED_CERT'), false],
    ['unknown issuer', refusedBy('UNABLE_TO_GET_ISSUER_CERT_LOCALLY'), false],
    ['expired certificate', refusedBy('CERT_HAS_EXPIRED'), false],
    ['certificate for another host', refusedBy('ERR_TLS_CERT_ALTNAME_INVALID'), false],
    ['TLS version', refusedBy('ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION'), false],
    ['connection reset', refusedBy('ECONNRESET', { syscall: 'read' }), true],
    ['TLS record damaged later', refusedBy('ERR_SSL_SSLV3_ALERT_BAD_RECORD_MAC'), true],
    ['closed socket', refusedBy('UND_ERR_SOCKET'), true],
    ['no cause (browsers)', new TypeError('Failed to fetch'), true]
  ])('%s: %p, unknown %p', async (_, error, unknown) => {
    const client = await loggedIn()
    await write(client, 'before')
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(error)

    expect(await failure(write(client, 'first')) instanceof UnknownOutcomeException).toBe(unknown)
  })

  test('speaking TLS to a server that does not is an ordinary error', async () => {
    const client = await loggedIn()
    await write(client, 'before')
    client.$__uris = [validator.uri.replace('http:', 'https:')]
    client.$__authTokenObjects[client.$__uris[0]] = client.getAuthToken()

    const error = await failure(write(client, 'first'))

    expect(sign).toHaveBeenCalledTimes(2)
    expect(error).not.toBeInstanceOf(UnknownOutcomeException)
  })

  test('when the validator names a new head, the undecided molecule no longer blocks writes', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', lost)
    await failure(write(client, 'first'))

    expect((await write(client, 'second')).success()).toBe(true)
  })

  test('a duplicate answer to a resubmission stays unknown', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', lost)
    const { handle } = await failure(write(client, 'first'))

    const error = await failure(client.resubmit(handle))

    expect(error).toBeInstanceOf(UnknownOutcomeException)
    expect(error.handle).toEqual(handle)
  })

  test('an older validator without recovery: unknown, and nothing is sent or signed', async () => {
    const client = await loggedIn()
    validator.supportsRecovery = false
    once('ProposeMolecule', lost)
    const { handle } = await failure(write(client, 'first'))
    sign.mockClear()
    validator.log.length = 0

    expect(await client.resolveOutcome(handle)).toEqual({ molecularHash: handle.molecularHash, status: 'unknown', reason: null })

    expect(validator.log.map(({ op }) => op)).toEqual(['RecoverMolecule', 'moleculeStatus'])
    expect(sign).not.toHaveBeenCalled()
  })

  test('falls back to the status query only with a session', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', lost)
    const { handle } = await failure(write(client, 'first'))
    const unknownSecret = { ...handle, recoverySecret: '0'.repeat(64) }

    expect((await client.resolveOutcome(unknownSecret)).status).toBe('accepted')
    expect(validator.sent('moleculeStatus')[0].headers['x-auth-token']).toBe(client.getAuthToken().getToken())

    validator.log.length = 0
    expect((await makeClient().resolveOutcome(unknownSecret)).status).toBe('unknown')
    expect(validator.log.map(({ op }) => op)).toEqual(['RecoverMolecule'])
  })

  test('the secret does not leave over an unprotected connection', async () => {
    const client = makeClient()
    const fetch = jest.spyOn(globalThis, 'fetch')
    const handle = {
      molecularHash: 'a'.repeat(64),
      recoverySecret: 'b'.repeat(64),
      uri: 'http://node.example/graphql',
      cellSlug: null,
      molecule: { molecularHash: 'a'.repeat(64), bundle: 'c'.repeat(64), atoms: [{ position: 'd'.repeat(64) }] }
    }

    expect((await client.resolveOutcome(handle)).status).toBe('unknown')
    expect(fetch).not.toHaveBeenCalled()
  })

  test('inside an encrypted session the digest and the recovery travel encrypted', async () => {
    validator.wallet = new Wallet({ secret: generateSecret(), token: 'AUTH' })
    const client = makeClient()
    await client.requestAuthToken({ secret: generateSecret(), encrypt: true })
    once('ProposeMolecule', lost)

    const { handle } = await failure(write(client, 'first'))
    const [proposal] = validator.writes()
    expect(proposal.encrypted).toBe(true)
    expect(proposal.body.extensions.knishioRecovery).toBe(recoveryDigest(handle.molecularHash, handle.recoverySecret))

    expect((await client.resolveOutcome(handle)).status).toBe('accepted')
    expect(validator.sent('RecoverMolecule').map(({ encrypted }) => encrypted)).toEqual([true])
    expect((await write(client, 'second')).success()).toBe(true)
  })

  test('a lost first login starts no competing one, and is resolved without a session', async () => {
    const client = makeClient()
    client.setSecret(generateSecret())
    once('ProposeMolecule', { drop: 'before' })

    const error = await failure(client.requestAuthToken({ secret: client.getSecret() }))
    expect(error).toBeInstanceOf(UnknownOutcomeException)
    expect(error.handle.molecule.atoms[0].isotope).toBe('U')

    expect(await failure(write(client, 'first'))).toMatchObject(sameAs(error))
    expect(await failure(client.queryBalance({ token: 'USER' }))).toMatchObject(sameAs(error))
    expect(validator.logins()).toHaveLength(1)

    expect((await client.resubmit(error.handle)).success()).toBe(true)
    expect((await client.resolveOutcome(error.handle)).status).toBe('accepted')
    expect((await write(client, 'first')).success()).toBe(true)
    expect(validator.logins()).toHaveLength(3)
  })

  test('an uncertain pointer-signed login does not fall back to an AUTH wallet', async () => {
    const secret = generateSecret()
    await loggedIn({}, secret)
    once('ProposeMolecule', { status: 502, body: {} })

    await expect(makeClient().requestAuthToken({ secret })).rejects.toBeInstanceOf(UnknownOutcomeException)

    expect(validator.logins()).toHaveLength(1)
  })
})

describe('requests', () => {
  test('an unanswered request is closed at the deadline', async () => {
    const client = await loggedIn()
    client.$__client.$__requestTimeout = 100
    const { hold, open } = gate()
    once('Balance', { hold })

    await expect(client.queryBalance({ token: 'USER' })).rejects.toThrow(/timeout/)
    await until(() => validator.sent('Balance')[0].closed)
    open()

    await expect(client.queryBalance({ token: 'USER' })).resolves.toBeDefined()
  })

  test('requestTimeout is the deadline', async () => {
    const client = await loggedIn({ requestTimeout: 1234 })
    const timeout = jest.spyOn(AbortSignal, 'timeout')

    await client.queryBalance({ token: 'USER' })

    expect(timeout).toHaveBeenCalledWith(1234)
  })

  test('cancelQuery closes the socket of that query only', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    validator.intercept = () => ({ hold })
    const balance = token => client.queryBalance({ token })

    const cancelled = failure(balance('ONE'))
    const other = balance('TWO')
    await until(() => validator.log.length === 2)
    client.cancelQuery(new QueryBalance(client.$__client, client), { bundleHash: client.getBundle(), token: 'ONE', type: 'regular' })

    expect((await cancelled).name).toBe('AbortError')
    const entry = token => validator.log.find(({ body }) => body.variables.token === token)
    await until(() => entry('ONE').closed)
    expect(entry('TWO').closed).toBe(false)
    open()
    await expect(other).resolves.toBeDefined()
  })

  test('cancelling one of two identical queries leaves the other running', async () => {
    const client = await loggedIn()
    const { hold, open } = gate()
    validator.intercept = () => ({ hold })
    const controller = new AbortController()
    const wrapper = client.client()
    const query = signal => wrapper.query({ query: '{ Balance }', variables: {}, context: { fetchOptions: { signal } } })

    const cancelled = failure(query(controller.signal))
    const other = query(new AbortController().signal)
    await until(() => validator.log.length > 0)
    controller.abort()
    expect((await cancelled).name).toBe('AbortError')
    open()

    await expect(other).resolves.toEqual({ data: { Balance: null }, errors: undefined })
  })

  test('a redirect is not followed, by reads or recovery either', async () => {
    const client = await loggedIn()
    once('ProposeMolecule', { drop: 'after' })
    const { handle } = await failure(write(client, 'first'))
    const second = await fakeValidator()
    try {
      validator.intercept = () => ({ status: 307, headers: { location: second.uri }, body: {} })

      await expect(client.queryBalance({ token: 'USER' })).rejects.toThrow('HTTP 307')
      expect((await client.resolveOutcome(handle)).status).toBe('unknown')
      sign.mockClear()
      await expect(write(client, 'second')).rejects.toThrow('HTTP 307')

      expect(sign).not.toHaveBeenCalled()
      expect(second.log).toHaveLength(0)
    } finally {
      await second.close()
    }
  })

  test('another endpoint does not get the token of the first', async () => {
    const client = await loggedIn()
    const token = client.getAuthToken().getToken()
    const second = await fakeValidator()
    try {
      client.setUri(second.uri)
      await client.queryBalance({ token: 'USER' })

      expect(validator.log).toHaveLength(0)
      expect(second.sent('Balance')).toHaveLength(1)
      expect(second.log.map(({ headers }) => headers['x-auth-token'])).not.toContain(token)
    } finally {
      await second.close()
    }
  })
})

describe('subscriptions', () => {
  const subscribe = async (client, bundle, seen) => client.subscribeActiveWallet({
    bundle,
    closure: ({ data }) => data && seen.push(data.ActiveWallet)
  })

  test.each([[[0, 1]], [[1, 0]]])('two unnamed subscriptions stop independently, in order %p', async (order) => {
    const client = await loggedIn({ socket: { socketUri: validator.socketUri } })
    const seen = [[], []]
    const handles = [await subscribe(client, 'one', seen[0]), await subscribe(client, 'two', seen[1])]
    await until(() => validator.streams.length === 2)
    const stream = i => validator.streams.find(({ variables }) => variables.bundle === ['one', 'two'][i])
    const [stopped, left] = order

    handles[stopped].unsubscribe()
    handles[stopped].unsubscribe()
    await until(() => !stream(stopped).active)
    expect(stream(left).active).toBe(true)
    stream(left).push('event')
    await until(() => seen[left].length === 1)
    expect(seen[stopped]).toEqual([])

    handles[left].unsubscribe()
    await until(() => !stream(left).active)
    expect(client.$__client.$__subscriptionManager.size).toBe(0)
  })

  test('moving to another node drops the socket of the first, which never sees the new token', async () => {
    const client = await loggedIn({ socket: { socketUri: validator.socketUri } })
    const old = client.getAuthToken().getToken()
    await subscribe(client, 'one', [])
    await until(() => validator.streams.length === 1)
    const second = await fakeValidator()
    try {
      client.setUri(second.uri)
      await client.queryBalance({ token: 'USER' })

      await until(() => !validator.streams[0].active)
      await expect(subscribe(client, 'two', [])).rejects.toThrow('Socket client not initialized')
      client.setSocketUri(second.socketUri)
      await subscribe(client, 'two', [])
      await until(() => second.streams.length === 1)

      expect(validator.socketTokens).toEqual([old])
      expect(second.socketTokens).toEqual([client.getAuthToken().getToken()])
    } finally {
      await second.close()
    }
  })

  test('the new socket may also be named before the new node', async () => {
    const client = await loggedIn({ socket: { socketUri: validator.socketUri } })
    const second = await fakeValidator()
    try {
      client.setSocketUri(second.socketUri)
      client.setUri(second.uri)
      await client.queryBalance({ token: 'USER' })
      await subscribe(client, 'two', [])
      await until(() => second.streams.length === 1)

      expect(second.socketTokens).toEqual([client.getAuthToken().getToken()])
    } finally {
      await second.close()
    }
  })

  test('among several nodes, the socket gets the token of its own node, also when it reconnects', async () => {
    const second = await fakeValidator()
    try {
      const client = await loggedIn({ socket: { socketUri: validator.socketUri } })
      const own = client.getAuthToken().getToken()
      client.setUri([validator.uri, second.uri])
      const random = jest.spyOn(Math, 'random').mockReturnValue(0.9)
      // The client now uses the second node
      await client.queryBalance({ token: 'USER' })
      expect(second.sent('Balance')).toHaveLength(1)

      await subscribe(client, 'one', [])
      await until(() => validator.streams.length === 1)
      await client.queryBalance({ token: 'USER' })
      random.mockRestore()
      // A close frame with status 1001, going away
      validator.streams[0].socket.end(Buffer.from([0x88, 2, 0x03, 0xe9]))
      await until(() => validator.socketTokens.length === 2)

      expect(validator.socketTokens).toEqual([own, own])
    } finally {
      await second.close()
    }
  })

  test('named and stop-all still work', async () => {
    const { $__client: wrapper } = await loggedIn({ socket: { socketUri: validator.socketUri } })
    const start = (operationName, id) => wrapper.subscribe({
      query: 'subscription ($id: String) { ActiveWallet(bundle: $id) { address } }',
      variables: { id },
      operationName
    }, () => {})
    start('a', '1')
    start('a', '2')
    start('b', '3')
    start(undefined, '4')
    await until(() => validator.streams.length === 4)
    const active = () => validator.streams.filter(stream => stream.active).map(({ variables }) => variables.id).sort()

    wrapper.unsubscribe('a')
    await until(() => active().join() === '3,4')

    wrapper.unsubscribeAll()
    await until(() => active().length === 0)
  })
})

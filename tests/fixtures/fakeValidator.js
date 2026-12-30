// A stateful GraphQL validator on 127.0.0.1 for tests of the client's write lifecycle. It keeps one
// ContinuID head per bundle, consumes signing positions, rejects a molecule that is not signed at
// the head, and holds recovery receipts as the real validator does.
import http from 'node:http'
import crypto from 'node:crypto'
import { shake256 } from '../../src/libraries/crypto.js'

const inAnHour = () => Math.floor(Date.now() / 1000) + 3600

export async function fakeValidator () {
  const state = {
    heads: new Map(), // bundle => { address, position }
    consumed: new Set(),
    molecules: new Map(), // hash => { status, reason, digest }
    log: [], // every request in arrival order: { op, body, headers, closed }
    everything: [], // the same, but tests do not clear it
    streams: [], // subscriptions: { active, push }
    socketTokens: [], // the auth token of every socket that connected
    // (op, body, headers) => null | { status, body } | { hold: Promise } | { drop: 'before' | 'after' }
    //   | { reply: object => object }
    intercept: () => null,
    supportsRecovery: true,
    tokenLifetime: 3600,
    // Set to a Wallet to speak CipherHash
    wallet: null,
    clientPubkey: null
  }

  const decide = (molecule) => {
    const atoms = [...molecule.atoms].sort((a, b) => a.index - b.index)
    const [first] = atoms
    const head = state.heads.get(molecule.bundle)
    if (state.molecules.has(molecule.molecularHash)) {
      return { status: 'rejected', reason: 'Molecule with this hash already exists' }
    }
    if (state.consumed.has(first.position)) {
      return { status: 'rejected', reason: 'OTS position already used' }
    }
    if (first.isotope !== 'U' && first.token === 'USER' && head && first.position !== head.position) {
      return { status: 'rejected', reason: 'Signing position is not the ContinuID head' }
    }
    state.consumed.add(first.position)
    const continuId = atoms.find(atom => atom.isotope === 'I')
    // A login that is not signed at the head of an existing identity is unproven: it moves nothing
    if (continuId && !(head && first.token === 'AUTH')) {
      state.heads.set(molecule.bundle, { address: continuId.walletAddress, position: continuId.position })
    }
    return { status: 'accepted', reason: null }
  }

  const propose = ({ variables: { molecule }, extensions }) => {
    const { status, reason } = decide(molecule)
    if (!state.molecules.has(molecule.molecularHash)) {
      state.molecules.set(molecule.molecularHash, { status, reason, digest: extensions?.knishioRecovery })
    }
    const isLogin = molecule.atoms[0].isotope === 'U'
    if (isLogin) {
      state.clientPubkey = molecule.atoms[0].meta.find(({ key }) => key === 'walletPubkey')?.value
    }
    return {
      molecularHash: molecule.molecularHash,
      status,
      reason,
      payload: isLogin && status === 'accepted'
        ? JSON.stringify({
          token: crypto.randomUUID(),
          time: Math.floor(Date.now() / 1000) + state.tokenLifetime,
          key: state.wallet?.pubkey || 'AAAA',
          encrypt: 'false'
        })
        : null
    }
  }

  const answer = (op, body) => {
    const { variables } = body
    if (['RecoverMolecule', 'moleculeStatus'].includes(op) && !state.supportsRecovery) {
      return { data: null, errors: [{ message: `Unknown field "${ op }" on type "Query"` }] }
    }
    switch (op) {
      case 'ContinuId': {
        const head = state.heads.get(variables.bundle)
        return {
          data: {
            ContinuId: head
              ? { ...head, bundleHash: variables.bundle, tokenSlug: 'USER', batchId: null, characters: 'BASE64', pubkey: null, amount: '0' }
              : null
          }
        }
      }
      case 'ProposeMolecule':
        return { data: { ProposeMolecule: propose(body) } }
      case 'RecoverMolecule': {
        const record = state.molecules.get(variables.molecularHash)
        const digest = shake256(`knishio-recovery:v1:${ variables.molecularHash }:${ variables.recoverySecret }`, 256)
        return {
          data: {
            RecoverMolecule: record && record.digest === digest
              ? { molecularHash: variables.molecularHash, status: record.status, reason: record.reason }
              : null
          }
        }
      }
      case 'moleculeStatus': {
        const record = state.molecules.get(variables.hash)
        return { data: { moleculeStatus: record ? { molecularHash: variables.hash, status: record.status, reason: record.reason } : null } }
      }
      case 'AccessToken':
        return { data: { AccessToken: { token: 'guest', pubkey: 'AAAA', expiresAt: inAnHour() } } }
      default:
        return { data: { [op]: null } }
    }
  }

  const server = http.createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) {
      text += chunk
    }
    let body = JSON.parse(text)
    const encrypted = /CipherHash/.test(body.query)
    if (encrypted) {
      // The client encrypts its request body as a JSON string
      body = JSON.parse(JSON.parse(await state.wallet.decryptMyMessageML(JSON.parse(body.variables.Hash))))
    }
    const op = /\{\s*(\w+)/.exec(body.query)[1]
    const entry = { op, body, encrypted, headers: req.headers, closed: false }
    state.log.push(entry)
    state.everything.push(entry)
    res.on('close', () => { entry.closed = !res.writableFinished })

    const action = await state.intercept(op, body, req.headers)
    if (action?.hold) {
      await action.hold
    }
    if (action?.drop === 'before') {
      req.socket.destroy()
      return
    }
    if (action?.status) {
      res.writeHead(action.status, { 'content-type': 'application/json', ...action.headers })
      res.end(typeof action.body === 'string' ? action.body : JSON.stringify(action.body))
      return
    }
    let reply = answer(op, body)
    if (action?.drop === 'after') {
      req.socket.destroy()
      return
    }
    if (action?.reply) {
      reply = action.reply(reply)
    }
    if (encrypted) {
      reply = { data: { CipherHash: { hash: await state.wallet.encryptStringML(reply, state.clientPubkey) } } }
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(reply))
  })

  // Just enough of graphql-transport-ws: masked client text frames below 64 KiB
  server.on('upgrade', (req, socket) => {
    const accept = crypto.createHash('sha1').update(`${ req.headers['sec-websocket-key'] }258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${ accept }\r\nSec-WebSocket-Protocol: graphql-transport-ws\r\n\r\n`)
    const send = (message) => {
      const payload = Buffer.from(JSON.stringify(message))
      const header = payload.length < 126
        ? Buffer.from([0x81, payload.length])
        : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255])
      socket.write(Buffer.concat([header, payload]))
    }
    let buffer = Buffer.alloc(0)
    socket.on('error', () => {})
    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data])
      while (buffer.length >= 2) {
        const extended = (buffer[1] & 127) === 126
        const start = extended ? 4 : 2
        if (buffer.length < start) {
          return
        }
        const length = extended ? buffer.readUInt16BE(2) : buffer[1] & 127
        if (buffer.length < start + 4 + length) {
          return
        }
        const mask = buffer.subarray(start, start + 4)
        const payload = Buffer.from(buffer.subarray(start + 4, start + 4 + length)).map((byte, i) => byte ^ mask[i % 4])
        const opcode = buffer[0] & 15
        buffer = buffer.subarray(start + 4 + length)
        if (opcode !== 1) {
          continue
        }
        const { type, id, payload: request } = JSON.parse(payload.toString())
        if (type === 'connection_init') {
          state.socketTokens.push(request?.authToken)
          send({ type: 'connection_ack' })
        } else if (type === 'subscribe') {
          const field = /\{\s*(\w+)/.exec(request.query)[1]
          state.streams.push({
            id,
            socket,
            variables: request.variables,
            active: true,
            push: value => send({ id, type: 'next', payload: { data: { [field]: value } } })
          })
        } else if (type === 'complete') {
          state.streams.find(stream => stream.id === id && stream.socket === socket).active = false
        }
      }
    })
  })

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()

  return Object.assign(state, {
    uri: `http://127.0.0.1:${ port }/graphql`,
    socketUri: `ws://127.0.0.1:${ port }/graphql`,
    sent: op => state.log.filter(entry => entry.op === op),
    /** Proposals other than logins */
    writes: () => state.log.filter(({ op, body }) => op === 'ProposeMolecule' && body.variables.molecule.atoms[0].isotope !== 'U'),
    logins: () => state.log.filter(({ op, body }) => op === 'ProposeMolecule' && body.variables.molecule.atoms[0].isotope === 'U'),
    close: async () => {
      state.streams.forEach(({ socket }) => socket.destroy())
      server.closeAllConnections()
      await new Promise(resolve => server.close(resolve))
    }
  })
}

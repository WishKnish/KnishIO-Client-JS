#!/usr/bin/env node
// Test helper: secrets and seeds are command-line arguments. Use test vectors only.
// ML-DSA-87 CLI for the cross-SDK matrix (scripts/mldsa-matrix.sh). Byte arguments are lowercase
// hex, `-` means empty; one line on stdout; exit 2 on bad usage, 1 on any other failure.
import * as mldsa from '../src/libraries/mldsa.js'
import * as kcore from '../src/libraries/kcore.js'
import Wallet from '../src/Wallet.js'

const USAGE = `Usage: mldsa-cli.mjs <command> [args...]
  backend
  pubkey <seed>
  sign <seed> <message> <context>
  sign-deterministic <seed> <message> <context>
  verify <publicKey> <message> <signature> <context>
  wallet-pubkey <secret> <token> <position> <otsVersion>
  wallet-sign <secret> <token> <position> <otsVersion> <message>
`
const ARITY = {
  backend: 0,
  pubkey: 1,
  sign: 3,
  'sign-deterministic': 3,
  verify: 4,
  'wallet-pubkey': 4,
  'wallet-sign': 5
}

class UsageError extends Error {}

const toHex = bytes => Buffer.from(bytes).toString('hex')
const bytes = value => {
  if (value === '-') {
    return new Uint8Array(0)
  }
  if (!/^(?:[0-9a-f]{2})*$/.test(value)) {
    throw new UsageError(`not lowercase hex: ${ value.slice(0, 16) }`)
  }
  return new Uint8Array(Buffer.from(value, 'hex'))
}
const wallet = (secret, token, position, otsVersion) => {
  if (otsVersion !== '1' && otsVersion !== '2') {
    throw new UsageError('otsVersion must be 1 or 2')
  }
  return new Wallet({ secret, token, position, otsVersion: Number(otsVersion) })
}

function run (cmd, a) {
  switch (cmd) {
    case 'backend':
      return kcore.mldsa87Keypair(new Uint8Array(32)) !== null ? 'kcore' : 'noble'
    case 'pubkey':
      return toHex(mldsa.publicKeyFromSeed(bytes(a[0])))
    case 'sign':
      return toHex(mldsa.sign(bytes(a[0]), bytes(a[1]), bytes(a[2])))
    case 'sign-deterministic':
      return toHex(mldsa.signDeterministic(bytes(a[0]), bytes(a[1]), bytes(a[2])))
    case 'verify':
      return String(mldsa.verify(bytes(a[0]), bytes(a[1]), bytes(a[2]), bytes(a[3])))
    case 'wallet-pubkey':
      return toHex(Buffer.from(wallet(a[0], a[1], a[2], a[3]).getMlDsaPublicKey(), 'base64'))
    case 'wallet-sign':
      return toHex(wallet(a[0], a[1], a[2], a[3]).signMlDsa(bytes(a[4])))
  }
}

const [cmd, ...rest] = process.argv.slice(2)
if (!Object.hasOwn(ARITY, cmd ?? '') || rest.length !== ARITY[cmd]) {
  process.stderr.write(USAGE)
  process.exit(2)
}
try {
  process.stdout.write(`${ run(cmd, rest) }\n`)
  process.exit(0)
} catch (error) {
  process.stderr.write(`mldsa-cli: ${ error.message }\n`)
  process.exit(error instanceof UsageError ? 2 : 1)
}

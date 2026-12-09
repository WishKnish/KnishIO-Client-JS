import {
  describe,
  test,
  expect
} from '@jest/globals'
import fs from 'fs'
import path from 'path'
import Molecule from '../src/Molecule'
import Wallet from '../src/Wallet'
import Atom from '../src/Atom'
import AtomMeta from '../src/AtomMeta'
import CheckMolecule from '../src/libraries/CheckMolecule'
import {
  generateSecret,
  generateBundleHash
} from '../src'

/**
 * Helper to build a signed M-isotope molecule and convert it to server format.
 * Simulates what the PHP server would return in a MetaType query response.
 */
function buildSignedMetaMolecule () {
  const secret = generateSecret()
  const bundle = generateBundleHash(secret)
  const sourceWallet = new Wallet({
    secret,
    token: 'USER'
  })

  const molecule = new Molecule({
    secret,
    bundle,
    sourceWallet,
    remainderWallet: new Wallet({ secret, token: 'USER' })
  })

  molecule.initMeta({
    meta: { name: 'TestAsset', description: 'A test meta asset' },
    metaType: 'TestType',
    metaId: 'test-id-123'
  })

  molecule.sign({})

  return { molecule, secret, bundle }
}

/**
 * Converts a client-side molecule (after toJSON) into the server format
 * that would be returned by the PHP server's MetaType GraphQL query.
 */
function moleculeToServerFormat (molecule) {
  const jsonData = molecule.toJSON()
  return {
    molecularHash: jsonData.molecularHash,
    bundleHash: jsonData.bundle,
    cellSlug: jsonData.cellSlug || null,
    status: jsonData.status || 'accepted',
    createdAt: jsonData.createdAt,
    atoms: jsonData.atoms.map(atom => ({
      position: atom.position,
      walletAddress: atom.walletAddress,
      isotope: atom.isotope,
      tokenSlug: atom.token,
      value: atom.value,
      batchId: atom.batchId,
      metaType: atom.metaType,
      metaId: atom.metaId,
      index: atom.index,
      createdAt: atom.createdAt,
      otsFragment: atom.otsFragment,
      metasJson: JSON.stringify(atom.meta || [])
    }))
  }
}

describe('Meta Query Tamper Verification', () => {
  describe('CheckMolecule.fromServerData()', () => {
    test('server data format mapping: tokenSlug→token, metasJson→meta[]', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Verify server format uses tokenSlug (not token)
      expect(serverData.atoms[0].tokenSlug).toBeDefined()
      expect(serverData.atoms[0].token).toBeUndefined()

      // Verify server format uses metasJson (not meta)
      expect(typeof serverData.atoms[0].metasJson).toBe('string')

      // Reconstruct via fromServerData
      const reconstructed = CheckMolecule.fromServerData(serverData)

      // Verify field mapping worked
      expect(reconstructed.atoms[0].token).toBe(molecule.atoms[0].token)
      expect(reconstructed.molecularHash).toBe(molecule.molecularHash)
      expect(Array.isArray(reconstructed.atoms[0].meta)).toBe(true)
    })

    test('handles null/missing metasJson gracefully', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Remove metasJson from all atoms
      for (const atom of serverData.atoms) {
        delete atom.metasJson
      }

      // Should not throw
      const reconstructed = CheckMolecule.fromServerData(serverData)
      expect(reconstructed.molecularHash).toBe(molecule.molecularHash)
    })

    test('handles malformed metasJson gracefully', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Set invalid JSON
      serverData.atoms[0].metasJson = 'not-valid-json{'

      // Should not throw — falls back to empty meta
      const reconstructed = CheckMolecule.fromServerData(serverData)
      expect(reconstructed).toBeDefined()
      expect(Array.isArray(reconstructed.atoms[0].meta)).toBe(true)
    })
  })

  describe('Hash round-trip verification', () => {
    test('molecularHash check passes for untampered server data', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      const reconstructed = CheckMolecule.fromServerData(serverData)
      const check = new CheckMolecule(reconstructed)

      // This should NOT throw — hash should match
      expect(check.molecularHash()).toBe(true)
    })

    test('tampered atom value causes MolecularHashMismatchException', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Tamper with an atom's value
      serverData.atoms[0].value = '999999'

      const reconstructed = CheckMolecule.fromServerData(serverData)

      expect(() => {
        new CheckMolecule(reconstructed).molecularHash()
      }).toThrow('molecular hash does not match')
    })

    test('missing atom causes hash mismatch', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Remove last atom
      serverData.atoms.pop()

      const reconstructed = CheckMolecule.fromServerData(serverData)

      expect(() => {
        new CheckMolecule(reconstructed).molecularHash()
      }).toThrow('molecular hash does not match')
    })
  })

  describe('OTS signature round-trip verification', () => {
    test('OTS check passes for untampered server data', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      const reconstructed = CheckMolecule.fromServerData(serverData)
      const check = new CheckMolecule(reconstructed)

      // Both hash and OTS should pass
      expect(check.molecularHash()).toBe(true)
      expect(check.ots()).toBe(true)
    })

    test('tampered OTS fragment causes SignatureMismatchException', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      // Tamper with the OTS fragment
      const original = serverData.atoms[0].otsFragment
      serverData.atoms[0].otsFragment = 'a'.repeat(original.length)

      const reconstructed = CheckMolecule.fromServerData(serverData)

      // Hash will still match (OTS is not part of molecular hash)
      // But OTS verification should fail
      expect(() => {
        new CheckMolecule(reconstructed).ots()
      }).toThrow()
    })
  })

  describe('Full verify() round-trip', () => {
    test('full verification passes for untampered server data', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      const reconstructed = CheckMolecule.fromServerData(serverData)
      const check = new CheckMolecule(reconstructed)

      expect(check.verify()).toBe(true)
    })
  })

  describe('verifyFromServerData() convenience', () => {
    test('returns verified:true for valid molecule', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)

      const result = CheckMolecule.verifyFromServerData(serverData)

      expect(result.verified).toBe(true)
      expect(result.molecularHash).toBe(molecule.molecularHash)
      expect(result.error).toBeNull()
    })

    test('returns verified:false with error for tampered molecule', () => {
      const { molecule } = buildSignedMetaMolecule()
      const serverData = moleculeToServerFormat(molecule)
      serverData.atoms[0].value = '999999'

      const result = CheckMolecule.verifyFromServerData(serverData)

      expect(result.verified).toBe(false)
      expect(result.error).toBeTruthy()
    })

    test('verifies with the served molecule\'s own signer address as the expected signer', () => {
      const data = servedFixture.v2
      const result = CheckMolecule.verifyFromServerData(data, { expectedSignerAddress: data.atoms[0].walletAddress })

      expect(result.error).toBeNull()
      expect(result.verified).toBe(true)
    })

    test('returns verified:false when the signer is not the expected address', () => {
      const data = servedFixture.v2
      const address = data.atoms[0].walletAddress
      const other = `${ address.slice(0, -1) }${ address.endsWith('0') ? '1' : '0' }`

      const result = CheckMolecule.verifyFromServerData(data, { expectedSignerAddress: other })

      expect(result.verified).toBe(false)
      expect(result.error).toBe('Signer address does not match the expected address')
      expect(result.molecularHash).toBe(data.molecularHash)
    })

    test('without an expected signer the result is unchanged', () => {
      expect(CheckMolecule.verifyFromServerData(servedFixture.v2, {})).toEqual(CheckMolecule.verifyFromServerData(servedFixture.v2))
      expect(CheckMolecule.verifyFromServerData(servedFixture.v2)).toEqual({
        molecularHash: servedFixture.v2.molecularHash,
        verified: true,
        error: null
      })
    })
  })
})

// Fixture captured from validator 0.8.3 MetaType through-molecule responses.
const SERVED_FIXTURE_PATH = path.resolve(__dirname, 'fixtures/served-molecules.json')
const servedFixture = JSON.parse(fs.readFileSync(SERVED_FIXTURE_PATH, 'utf8'))

describe('served molecules', () => {
  test.each(['v1', 'v2'])('%s molecule served by the validator verifies', key => {
    const result = CheckMolecule.verifyFromServerData(servedFixture[key])
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test('molecule with RFC 3339 createdAt values verifies', () => {
    const { molecule } = buildSignedMetaMolecule()
    const serverData = moleculeToServerFormat(molecule)
    const toIso = x => new Date(Number(x)).toISOString().replace('Z', '+00:00')
    serverData.createdAt = toIso(serverData.createdAt)
    serverData.atoms.forEach(atom => { atom.createdAt = toIso(atom.createdAt) })

    const result = CheckMolecule.verifyFromServerData(serverData)
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test.each([
    ['2026-10-14T20:02:37+00:00', '1792008157000'],
    ['2026-10-14T20:02:37.110Z', '1792008157110'],
    [1792008157110, '1792008157110'],
    ['1792008157110', '1792008157110'],
    ['not-a-date', 'not-a-date']
  ])('atom createdAt %p normalizes to %p', (input, expected) => {
    const data = JSON.parse(JSON.stringify(servedFixture.v1))
    data.atoms[0].createdAt = input
    expect(CheckMolecule.fromServerData(data).atoms[0].createdAt).toBe(expected)
  })

  const withAtomVersion = (data, version) => {
    const copy = JSON.parse(JSON.stringify(data))
    copy.atoms.forEach(atom => { atom.version = version })
    return copy
  }

  test('v2ts molecule served without atom versions verifies (version 4 fallback)', () => {
    const result = CheckMolecule.verifyFromServerData(servedFixture.v2ts)
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test('v2ts molecule served with atom version 4 verifies directly', () => {
    const result = CheckMolecule.verifyFromServerData(withAtomVersion(servedFixture.v2ts, '4'))
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test('tampered v2ts molecule fails on both hash paths', () => {
    const data = JSON.parse(JSON.stringify(servedFixture.v2ts))
    const atom = data.atoms[0]
    expect(atom.metasJson).toContain('"f1"')
    atom.metasJson = atom.metasJson.replace('"f1"', '"f2"')
    const result = CheckMolecule.verifyFromServerData(data)
    expect(result.verified).toBe(false)
    expect(result.error).toMatch(/molecular hash does not match/i)
  })

  test('a served atom version disables the fallback', () => {
    const result = CheckMolecule.verifyFromServerData(withAtomVersion(servedFixture.v1, '4'))
    expect(result.verified).toBe(false)
    expect(result.error).toMatch(/molecular hash does not match/i)
  })

  test('v3rust molecule served with atom version 3 verifies', () => {
    const result = CheckMolecule.verifyFromServerData(servedFixture.v3rust)
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test('v3rust molecule served without atom versions verifies (version 3 fallback)', () => {
    const result = CheckMolecule.verifyFromServerData(withAtomVersion(servedFixture.v3rust, null))
    expect(result.error).toBeNull()
    expect(result.verified).toBe(true)
  })

  test('tampered v3rust fails', () => {
    const data = JSON.parse(JSON.stringify(servedFixture.v3rust))
    expect(data.atoms[0].version).toBe('3')
    data.atoms[0].metaId = `${data.atoms[0].metaId}-x`
    for (const variant of [data, withAtomVersion(data, null)]) {
      const result = CheckMolecule.verifyFromServerData(variant)
      expect(result.verified).toBe(false)
      expect(result.error).toMatch(/molecular hash does not match/i)
    }
  })
})

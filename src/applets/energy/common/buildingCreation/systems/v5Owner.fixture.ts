import { jest } from '@jest/globals'
import { CreationController } from '../controller'
import { SavedBuildingsScope } from '../../savedBuildings/lifecycle'
import {
  installOwnerTestRuntime,
  ownerReply,
} from '../../savedBuildings/__fixtures__/ownerRuntime'
import { parseSavedBuilding } from '../../savedBuildings/contract'
import examples from '../../savedBuildings/__fixtures__/personal-v5.json'
import { SYSTEMS_PATHS, validateSystems } from './model'

jest.mock('#/common/auth/client', () => ({
  getAuthAccessTokenForSession: jest.fn(async () => ({
    ok: true,
    accessToken: 'test-owner',
    accessTokenExpiresAt: null,
    scopes: [],
  })),
  verifyAuthProviderBinding: jest.fn(async () => ({
    status: 200,
    issuer: 'https://issuer.test',
    subject: 'owner',
  })),
}))

export const owner = examples.owner_read
export const readReply = (record: typeof owner) =>
  ownerReply(JSON.stringify(record), {
    headers: { ETag: `"ub1:${record.saved_id}:${record.revision}"` },
  })

export const systemsFixture = () => {
  const restore = installOwnerTestRuntime()
  const scope = new SavedBuildingsScope({
    identity: 'owner',
    isCurrent: () => true,
    invalidateAuth: () => {},
  })
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected owner request'))
  const controller = new CreationController(scope, 'http://api.test')
  controller.registerSection({
    id: 'systems',
    paths: SYSTEMS_PATHS,
    available: true,
    render: () => null,
    validate: (values, entry) =>
      validateSystems({ values, entry, catalog: controller.hvacCatalog }),
  })
  const canonical = parseSavedBuilding({
    value: owner,
    buildingKey: owner.building_key,
  }).base!
  return {
    canonical,
    controller,
    fetch,
    close() {
      scope.clear()
      fetch.mockRestore()
      restore()
    },
  }
}

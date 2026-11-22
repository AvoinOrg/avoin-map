/** @jest-environment node */
import { owner, readReply, systemsFixture } from './v5Owner.fixture'
import { SystemsCopySession } from './copySession'
import { SYSTEMS_PATH } from '../../savedBuildings/hvac'
import { parseSavedBuildingPage } from '../../savedBuildings/contract'
import { ownerReply } from '../../savedBuildings/__fixtures__/ownerRuntime'
import examples from '../../savedBuildings/__fixtures__/personal-v5.json'

test('copying from a v5 building reads only the source and keeps its utilities out of the destination draft', async () => {
  const { canonical, controller, fetch, close } = systemsFixture()
  const key = 'destination'
  const session = new SystemsCopySession(controller, key)
  const disconnect = session.connect()
  try {
    fetch.mockResolvedValueOnce(ownerReply('{}', { status: 404 }))
    controller.confirm({ ...canonical, building_key: key })
    await controller.loadBaseline(key)
    fetch.mockClear()
    fetch.mockResolvedValueOnce(readReply(owner))
    const [source] = parseSavedBuildingPage(examples.summary_page).items
    await session.choose(source)
    expect(session.getSnapshot().kind).toBe('applied')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe(
      `http://api.test/energy-data/user/buildings/${encodeURIComponent(source.building_key)}?personal_schema_version=5`
    )
    expect(options?.method ?? 'GET').toBe('GET')
    const values = controller.get(key)!.values
    expect(values[SYSTEMS_PATH]?.heated_quantities).toEqual(
      owner.scenario_inputs.systems.heated_quantities
    )
    const copiedId = values[SYSTEMS_PATH]?.heating?.sources[0].source_id
    expect(copiedId).toEqual(expect.any(String))
    expect(copiedId).not.toBe(
      owner.scenario_inputs.systems.heating.sources[0].source_id
    )
    expect(values['scenario_inputs.utilities']).toBeUndefined()
  } finally {
    disconnect()
    close()
  }
})

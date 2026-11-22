/** @jest-environment node */
import { owner, readReply, systemsFixture } from './v5Owner.fixture'
import { SYSTEMS_PATH, SystemsSchema } from '../../savedBuildings/hvac'

test('saving HVAC on a v5 building sends a conditional systems-only edit and retains utilities', async () => {
  const { canonical, controller, fetch, close } = systemsFixture()
  try {
    fetch.mockResolvedValueOnce(readReply(owner))
    const key = canonical.building_key
    controller.confirm(canonical)
    await controller.loadBaseline(key)
    const accepted = structuredClone(owner)
    accepted.revision++
    for (const inputs of [
      accepted.scenario_inputs,
      accepted.effective.scenario_inputs,
    ])
      inputs.systems.heated_quantities.total_area_m2 = 17
    const systems = SystemsSchema.parse(accepted.scenario_inputs.systems)
    controller.editSection({
      key,
      section: 'systems',
      intent: { set: { [SYSTEMS_PATH]: systems } },
    })
    fetch.mockResolvedValueOnce(readReply(accepted))
    await controller.saveSection({ key, section: 'systems' })
    expect(controller.get(key)?.mutation).toBe('accepted')
    expect(fetch).toHaveBeenCalledTimes(2)
    const [read, write] = fetch.mock.calls
    const url = `http://api.test/energy-data/user/buildings/${encodeURIComponent(key)}?personal_schema_version=5`
    expect(read[0]).toBe(url)
    expect(write[0]).toBe(url)
    expect(write[1]?.method).toBe('PATCH')
    expect(new Headers(write[1]?.headers).get('If-Match')).toBe(
      `"ub1:${owner.saved_id}:${owner.revision}"`
    )
    expect(JSON.parse(String(write[1]?.body))).toEqual({
      schema_version: 5,
      set: { scenario_inputs: { systems } },
      unset: [],
    })
    expect(
      controller.get(key)?.baseline?.document.scenario_inputs
    ).toMatchObject({
      systems,
      utilities: owner.scenario_inputs.utilities,
    })
  } finally {
    close()
  }
})

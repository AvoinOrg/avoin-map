import {
  ENERGY_JOURNEY_VERSION,
  energyJourneyAccount,
  readEnergyJourney,
  writeEnergyJourney,
} from './lifetime'

it('partitions only stable core IDs, independently of token, session and profile fields', () => {
  const account = { user: { id: 'A' }, session: { userId: 'A' } }
  expect(energyJourneyAccount(account)).toBe(JSON.stringify(['A', 'A']))
  expect(energyJourneyAccount(null)).toBeNull()
  expect(
    energyJourneyAccount({ ...account, session: { userId: null } })
  ).toBeNull()
})
it.each(['completed', 'dismissed', 'cancelled'] as const)(
  'retains %s with version/status metadata only and independent accounts',
  (status) => {
    const account = 'terminal-' + status
    expect(readEnergyJourney(account)).toBeNull()
    writeEnergyJourney(account, status)
    expect(readEnergyJourney(account)).toEqual({
      version: ENERGY_JOURNEY_VERSION,
      status,
    })
    expect(
      JSON.parse(
        localStorage.getItem(
          ENERGY_JOURNEY_VERSION + ':' + encodeURIComponent(account)
        )!
      )
    ).toEqual({ version: ENERGY_JOURNEY_VERSION, status })
    expect(readEnergyJourney(account + '-B')).toBeNull()
  }
)
it('turns an interrupted start into terminal cancellation on restoration', () => {
  writeEnergyJourney('interrupted', 'started')
  expect(readEnergyJourney('interrupted')?.status).toBe('cancelled')
})
it('rejects malformed and wrong-version storage', () => {
  const key = ENERGY_JOURNEY_VERSION + ':malformed'
  for (const value of [
    '{',
    'null',
    '[]',
    '{"version":"old","status":"completed"}',
    '{"version":"energy-saved-buildings-v1","status":"unknown"}',
  ]) {
    localStorage.setItem(key, value)
    expect(readEnergyJourney('malformed')).toBeNull()
  }
})
it('keeps a safe memory lifetime when browser storage is unavailable', () => {
  const get = jest
    .spyOn(Storage.prototype, 'getItem')
    .mockImplementation(() => {
      throw new Error('blocked')
    })
  const set = jest
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('blocked')
    })
  expect(readEnergyJourney('blocked')).toBeNull()
  expect(() => writeEnergyJourney('blocked', 'dismissed')).not.toThrow()
  expect(readEnergyJourney('blocked')?.status).toBe('dismissed')
  get.mockRestore()
  set.mockRestore()
})

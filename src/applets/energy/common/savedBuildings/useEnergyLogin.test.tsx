import { act, renderHook } from '@testing-library/react'
import { openLoginWindow } from '#/common/utils/auth'
import { useEnergyLogin } from './useEnergyLogin'

let mockStatus = 'unauthenticated'
jest.mock('#/common/navigation/navigation', () => ({
  useAppParams: () => ({ locale: 'en' }),
}))
jest.mock('#/common/auth/sessionContext', () => ({
  useAuthSession: () => ({ data: null, status: mockStatus }),
}))
jest.mock('#/common/utils/auth', () => ({ openLoginWindow: jest.fn() }))
beforeEach(() => {
  mockStatus = 'unauthenticated'
  jest
    .mocked(openLoginWindow)
    .mockReset()
    .mockReturnValue(new Promise(() => {}))
})
it('retains popup cancellation through anonymous core session revalidation', async () => {
  const { result, rerender } = renderHook(() => useEnergyLogin())
  act(() => {
    void result.current.start()
  })
  const attempt = jest.mocked(openLoginWindow).mock.calls[0][1]!
  act(() => attempt.onClose?.())
  expect(result.current.login).toBe('cancelled')
  mockStatus = 'loading'
  rerender()
  mockStatus = 'unauthenticated'
  rerender()
  expect(result.current.login).toBe('cancelled')
})
it('aborts an outgoing saved-key intent and ignores its late popup callback', async () => {
  const { result, rerender } = renderHook(
    ({ intentKey }) => useEnergyLogin({ intentKey }),
    { initialProps: { intentKey: 'A' } }
  )
  act(() => {
    void result.current.start()
  })
  const attempt = jest.mocked(openLoginWindow).mock.calls[0][1]!
  rerender({ intentKey: 'B' })
  expect(attempt.signal?.aborted).toBe(true)
  act(() => attempt.onClose?.())
  expect(result.current.login).toBe('idle')
})

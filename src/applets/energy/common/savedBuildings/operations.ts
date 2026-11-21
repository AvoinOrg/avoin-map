import type { SectionId } from '../buildingCreation/fields'
import { buildingApiRowSpace } from './config'
import { SavedBuildingError } from './errors'

export type OwnerOperation = {
  id: string
  section: SectionId
} & (
  | { method: 'PUT' }
  | { method: 'PATCH'; saved: string; tag: string; revision: number }
)
export type OperationFence = {
  key: string
  stamp: string
  operation: OwnerOperation | null
}

export const ownerDigest = async (value: unknown) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(value))
      )
    ),
    (byte) => byte.toString(16).padStart(2, '0')
  ).join('')

export const ownerOperationKey = async ({
  issuer,
  subject,
  origin,
  key,
}: {
  issuer: string
  subject: string
  origin: string
  key: string
}) =>
  'energy-owner-operation:' +
  (await ownerDigest([issuer, subject, buildingApiRowSpace(origin), key]))

export const readOperation = (key: string): OperationFence => {
  try {
    const stored = localStorage.getItem(key)
    if (!stored) return { key, stamp: '', operation: null }
    const { stamp, operation } = JSON.parse(stored) as Omit<
      OperationFence,
      'key'
    >
    if (
      typeof stamp !== 'string' ||
      !stamp ||
      (operation !== null &&
        (typeof operation?.id !== 'string' ||
          !['property', 'systems', 'utilities', 'renovations'].includes(
            operation.section
          ) ||
          (operation.method !== 'PUT' &&
            (operation.method !== 'PATCH' ||
              !/^[a-f0-9]{64}$/.test(operation.saved) ||
              !/^[a-f0-9]{64}$/.test(operation.tag) ||
              !Number.isSafeInteger(operation.revision) ||
              operation.revision < 1))))
    )
      throw new Error()
    return { key, stamp, operation }
  } catch {
    throw new SavedBuildingError('unavailable')
  }
}

export const writeOperation = (
  key: string,
  operation: OwnerOperation | null
): OperationFence => {
  const stamp = crypto.randomUUID()
  localStorage.setItem(key, JSON.stringify({ stamp, operation }))
  return { key, stamp, operation }
}

export const withOperationLock = <T>(key: string, run: () => T): Promise<T> => {
  if (typeof navigator === 'undefined' || !navigator.locks)
    return Promise.reject(new SavedBuildingError('unavailable'))
  return navigator.locks.request(key, run)
}

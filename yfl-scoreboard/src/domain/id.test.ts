import { afterEach, expect, it, vi } from 'vitest'
import { newId } from './id'
afterEach(() => vi.unstubAllGlobals())
it('generates distinct UUIDs on LAN HTTP without randomUUID', () => {
  const crypto = globalThis.crypto
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  const ids = Array.from({ length: 100 }, () => newId())
  expect(new Set(ids).size).toBe(100)
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

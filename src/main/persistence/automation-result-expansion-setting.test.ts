import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installFakeAppEnvironment } from '../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { handleSettingsSet } from '../ipc/settings/settings-set-handler'
import { closeTestStores, createStore, testState, writeDataFile } from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-automation-expansion-'))
  installFakeAppEnvironment({ getPath: () => testState.dir })
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('keeps the automations a window chose to expand across a restart of an older profile', async () => {
  writeDataFile({
    schemaVersion: 1,
    repos: [],
    worktreeMeta: {},
    settings: { theme: 'dark' },
    ui: {},
    githubCache: { pr: {}, issue: {} }
  })
  const store = createStore()
  expect(store.getSettings().nativeChatExpandedAutomationResults).toBeUndefined()

  const choose = (nativeChatExpandedAutomationResults: string[]) =>
    handleSettingsSet(
      store,
      undefined,
      { sender: { id: 1 } },
      { nativeChatExpandedAutomationResults }
    )
  await choose(['["local","news"]', '["runtime:env-a","news"]'])
  await choose(['["runtime:env-a","news"]'])
  await store.flushAsync()
  await closeTestStores()

  const reopened = createStore().getSettings()
  expect(reopened.nativeChatExpandedAutomationResults).toEqual(['["runtime:env-a","news"]'])
  expect(reopened.theme).toBe('dark')
})

// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import {
  makeAutomationResultNote,
  type AutomationResultNote
} from '#shared/bots/automations/bot-automation-result-note'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import {
  NativeChatVisualOwnerContext,
  type NativeChatVisualOwner
} from '@/lib/agent-session/tab-identity/native-chat-visual-owner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { nativeChatGroupedSlots } from '../conversation/slots/native-chat-bot-chat-folds'
import type { NativeChatMessageSlot } from '../conversation/slots/native-chat-transcript-slots'
import {
  NativeChatDisclosureContext,
  useNativeChatDisclosures
} from '../messages/disclosure/native-chat-disclosure-store'
import { NativeChatBotUpdateFold } from '../messages/rows/NativeChatBotUpdateFold'
import { NativeChatAutomationResultRow } from './NativeChatAutomationResultRow'

type HeldSave = { reply: () => void; fail: () => void }

// Stands in for main: applies each write as it arrives and answers with the whole settings.
let saved: GlobalSettings
let held: HeldSave[]

function startWith(expanded?: string[]): void {
  saved = {
    ...getDefaultSettings('/Users/test'),
    ...(expanded ? { nativeChatExpandedAutomationResults: expanded } : {})
  }
  held = []
  useAppStore.setState({ settings: structuredClone(saved) })
  const set = (updates: Partial<GlobalSettings>): Promise<GlobalSettings> =>
    new Promise((resolve, reject) => {
      held.push({
        reply: () => {
          saved = { ...saved, ...updates }
          resolve(structuredClone(saved))
        },
        fail: () => reject(new Error('disk full'))
      })
    })
  Object.assign(window, { api: { settings: { set } } })
}

const settle = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

async function answerAll(): Promise<void> {
  while (held.length > 0) {
    await settle(() => held.shift()!.reply())
  }
}

const LOCAL: NativeChatVisualOwner = {
  target: { kind: 'local' },
  sessionId: 'session-1',
  worktreeId: 'worktree-1'
}
const REMOTE: NativeChatVisualOwner = {
  ...LOCAL,
  target: { kind: 'environment', environmentId: 'env-a' }
}

function Transcript({ children }: { children: ReactNode }): React.JSX.Element {
  return createElement(
    TooltipProvider,
    null,
    createElement(NativeChatDisclosureContext, { value: useNativeChatDisclosures() }, children)
  )
}

type Row = { run: string; automation: string; owner?: NativeChatVisualOwner } & Partial<
  Pick<AutomationResultNote, 'outcome'>
>

function transcript(rows: readonly Row[]): React.JSX.Element {
  return createElement(
    Transcript,
    null,
    rows.map(({ run, automation, owner = LOCAL, outcome = 'finished' }) =>
      createElement(
        NativeChatVisualOwnerContext,
        { key: run, value: owner },
        createElement(
          'section',
          { 'aria-label': run },
          createElement(NativeChatAutomationResultRow, {
            note: makeAutomationResultNote({
              automationId: automation,
              automationName: automation,
              botName: 'Atlas',
              runId: run,
              trigger: 'event',
              outcome,
              result: `result of ${run}`,
              at: 0
            })
          })
        )
      )
    )
  )
}

const resultMessage = (run: string): NativeChatMessage => ({
  id: run,
  role: 'system',
  source: 'transcript',
  timestamp: 0,
  blocks: [
    {
      type: 'text',
      text: run,
      presentation: 'automation-result',
      automationResult: makeAutomationResultNote({
        automationId: 'news',
        automationName: 'news',
        botName: 'Atlas',
        runId: run,
        trigger: 'event',
        outcome: 'finished',
        result: `result of ${run}`,
        at: 0
      })
    }
  ]
})

const drawnSlot = (message: NativeChatMessage): NativeChatMessageSlot => ({
  kind: 'message',
  message,
  turnKey: undefined,
  activeTurnIsWorking: false,
  trailingRun: false,
  receipt: undefined,
  status: undefined,
  folded: false,
  drawsMessage: true,
  turnFolds: false,
  turnDiff: undefined,
  estimatedHeight: 28
})

const row = (run: string): HTMLElement => screen.getByRole('region', { name: run })
const isOpen = (run: string): boolean => row(run).textContent.includes(`result of ${run}`)
const box = (run: string): HTMLElement => row(run).querySelector<HTMLElement>('[role=checkbox]')!
const isChecked = (run: string): boolean => box(run).getAttribute('aria-checked') === 'true'
const toggleRow = (run: string): Promise<void> =>
  settle(() => fireEvent.click(row(run).querySelector('button[aria-expanded]')!))
const clickBox = (run: string): Promise<void> => settle(() => fireEvent.click(box(run)))

beforeEach(() => startWith())
afterEach(async () => {
  await answerAll()
  cleanup()
  vi.restoreAllMocks()
})

it('opens every result of the chosen automation and saves the choice', async () => {
  render(
    transcript([
      { run: 'news-1', automation: 'news' },
      { run: 'news-2', automation: 'news' },
      { run: 'audit-1', automation: 'audit' }
    ])
  )
  expect([isOpen('news-1'), isOpen('news-2'), isOpen('audit-1')]).toEqual([false, false, false])

  await toggleRow('news-1')
  await clickBox('news-1')
  await answerAll()

  expect([isOpen('news-1'), isOpen('news-2'), isOpen('audit-1')]).toEqual([true, true, false])
  expect(saved.nativeChatExpandedAutomationResults).toEqual(['["local","news"]'])
})

it('keeps a result the reader closed shut while the preference changes', async () => {
  startWith(['["local","news"]'])
  render(
    transcript([
      { run: 'news-1', automation: 'news' },
      { run: 'news-2', automation: 'news' }
    ])
  )
  await toggleRow('news-1')
  expect([isOpen('news-1'), isOpen('news-2')]).toEqual([false, true])

  await clickBox('news-2')
  await answerAll()
  expect(isOpen('news-2')).toBe(false)
  expect(saved.nativeChatExpandedAutomationResults).toEqual([])

  await toggleRow('news-2')
  await clickBox('news-2')
  await answerAll()
  expect(isOpen('news-1')).toBe(false)
})

it('keeps the same automation ID on two hosts apart', async () => {
  startWith(['["runtime:env-a","news"]'])
  render(
    transcript([
      { run: 'here', automation: 'news' },
      { run: 'there', automation: 'news', owner: REMOTE }
    ])
  )
  expect([isOpen('here'), isOpen('there')]).toEqual([false, true])

  await toggleRow('here')
  await clickBox('here')
  await answerAll()
  await clickBox('there')
  await answerAll()
  expect(saved.nativeChatExpandedAutomationResults).toEqual(['["local","news"]'])
})

it('saves both choices when a second automation changes before the first save answers', async () => {
  render(
    transcript([
      { run: 'news-1', automation: 'news' },
      { run: 'audit-1', automation: 'audit' }
    ])
  )
  await toggleRow('news-1')
  await toggleRow('audit-1')
  await clickBox('news-1')
  await clickBox('audit-1')
  await answerAll()

  expect(saved.nativeChatExpandedAutomationResults).toEqual([
    '["local","news"]',
    '["local","audit"]'
  ])
})

it('keeps a choice whose save an unrelated settings write overtakes', async () => {
  render(
    transcript([
      { run: 'news-1', automation: 'news' },
      { run: 'audit-1', automation: 'audit' }
    ])
  )
  await toggleRow('news-1')
  await toggleRow('audit-1')
  await clickBox('news-1')
  void useAppStore.getState().updateSettings({ compactWorktreeCards: true })
  // This save starts once the first answers, before the overtaking write publishes anything.
  await clickBox('audit-1')
  await answerAll()

  expect([isChecked('news-1'), isChecked('audit-1')]).toEqual([true, true])
  expect(saved.nativeChatExpandedAutomationResults).toEqual([
    '["local","news"]',
    '["local","audit"]'
  ])
})

it('undoes the first click when the box is clicked again before the save answers', async () => {
  render(transcript([{ run: 'news-1', automation: 'news' }]))
  await toggleRow('news-1')
  await clickBox('news-1')
  await clickBox('news-1')
  await answerAll()

  expect(isChecked('news-1')).toBe(false)
  expect(saved.nativeChatExpandedAutomationResults).toEqual([])
})

it('shows a pending choice on every box of the automation without moving unread results', async () => {
  render(
    transcript([
      { run: 'news-1', automation: 'news' },
      { run: 'news-2', automation: 'news' },
      { run: 'news-3', automation: 'news' }
    ])
  )
  await toggleRow('news-1')
  await toggleRow('news-2')
  await clickBox('news-1')

  expect([isChecked('news-1'), isChecked('news-2'), isOpen('news-3')]).toEqual([true, true, false])
})

it('returns the box to the saved choice when the save fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(transcript([{ run: 'news-1', automation: 'news' }]))
  await toggleRow('news-1')
  await clickBox('news-1')
  await settle(() => held.shift()!.fail())

  expect(isChecked('news-1')).toBe(false)
  await clickBox('news-1')
  await answerAll()
  expect(isChecked('news-1')).toBe(true)
  expect(saved.nativeChatExpandedAutomationResults).toEqual(['["local","news"]'])
})

it('opens a fold of back-to-back results when their automation opens by default', async () => {
  startWith(['["local","news"]'])
  const updates = ['news-1', 'news-2'].map(resultMessage)
  const slots = nativeChatGroupedSlots(updates.map(drawnSlot), { botChat: true })
  expect(slots.map((slot) => slot.kind === 'message' && slot.updates?.length)).toEqual([2])

  render(
    createElement(
      Transcript,
      null,
      createElement(
        NativeChatVisualOwnerContext,
        { value: LOCAL },
        createElement(NativeChatBotUpdateFold, {
          updates,
          renderUpdate: (message) =>
            createElement(NativeChatAutomationResultRow, {
              note: message.blocks.flatMap((block) =>
                block.type === 'text' && block.automationResult ? [block.automationResult] : []
              )[0]!
            })
        })
      )
    )
  )
  expect(screen.queryAllByText(/^result of news-/)).toHaveLength(2)

  // Closed by hand, it stays closed.
  await settle(() => fireEvent.click(document.querySelector('[data-native-chat-bot-fold-toggle]')!))
  expect(screen.queryAllByText(/^result of news-/)).toHaveLength(0)
})

it("offers no preference on a post the bot sent itself, which isn't a run", async () => {
  render(transcript([{ run: 'post-1', automation: 'telegram', outcome: 'sentHere' }]))
  await toggleRow('post-1')
  expect(isOpen('post-1')).toBe(true)
  expect(row('post-1').querySelector('[role=checkbox]')).toBeNull()
})

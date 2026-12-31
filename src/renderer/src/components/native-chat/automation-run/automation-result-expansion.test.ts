// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, useMemo, useState, type ReactNode } from 'react'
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
import { publishBots } from '@/lib/bot-catalog-snapshot'
import type { Bot } from '#shared/bot-types'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { useNativeChatTranscriptSlots } from '../conversation/slots/use-native-chat-transcript-slots'
import type { NativeChatTranscriptSlot } from '../conversation/slots/native-chat-transcript-slots'
import { nativeChatSlotKey } from '../conversation/slots/native-chat-transcript-slot-selection'
import {
  NativeChatDisclosureContext,
  useNativeChatDisclosures
} from '../messages/disclosure/native-chat-disclosure-store'
import {
  NativeChatTranscriptRow,
  type NativeChatTranscriptRowContext
} from '../messages/rows/NativeChatTranscriptRow'
import { estimateNativeChatSlotHeight } from '../viewport/virtualization/native-chat-expanded-row-estimate'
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
  Pick<AutomationResultNote, 'outcome' | 'result'>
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

const BOT: Bot = {
  id: 'atlas',
  name: 'Atlas',
  hostId: 'local',
  folder: 'atlas',
  folderWorkspaceId: 'fw-atlas',
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'atlas-home',
  createdAt: 0,
  updatedAt: 0
}
const HOME = folderWorkspaceKey('fw-atlas')

function resultMessage(
  run: string,
  { automation = 'news', outcome = 'finished', result = `result of ${run}` }: Partial<Row> = {}
): NativeChatMessage {
  const automationResult = makeAutomationResultNote({
    automationId: automation,
    automationName: automation,
    botName: 'Atlas',
    runId: run,
    trigger: 'event',
    outcome,
    result,
    at: 0
  })
  return {
    id: run,
    role: 'system',
    source: 'transcript',
    timestamp: 0,
    blocks: [{ type: 'text', text: run, presentation: 'automation-result', automationResult }]
  }
}

const ROW_CONTEXT: NativeChatTranscriptRowContext = {
  expandSignal: false,
  revealedDiff: null,
  taskListPredecessors: new Map(),
  expandedTurnIds: new Set(),
  onToggleExpandedTurn: () => {},
  onScrollMessageToTop: () => {},
  onRevealDiff: () => {}
}

let drawn: readonly NativeChatTranscriptSlot[] = []

/** A bot's Chat from the saved setting to its rows, without the scroller, which needs layout. */
function Chat({ messages }: { messages: readonly NativeChatMessage[] }): React.JSX.Element {
  const [fixed] = useState(() => ({
    receipts: new Map(),
    turnStatuses: { active: null, completedByTurn: {} },
    turnDiffs: new Map(),
    expandedTurnKeys: new Set<string>(),
    line: { tailRow: null }
  }))
  const { slots } = useNativeChatTranscriptSlots({
    ...fixed,
    transcriptKey: 'chat',
    messages,
    turnKeys: useMemo(() => messages.map(() => undefined), [messages]),
    liveTurnKey: undefined,
    isWorking: false,
    lifecycleWorking: false,
    turnEnded: false,
    journalItems: undefined
  })
  drawn = slots
  return createElement(
    'div',
    null,
    slots.map((slot) =>
      createElement(
        'section',
        { key: nativeChatSlotKey(slot), 'aria-label': nativeChatSlotKey(slot) },
        createElement(NativeChatTranscriptRow, { slot, context: ROW_CONTEXT })
      )
    )
  )
}

const chat = (
  messages: readonly NativeChatMessage[],
  target: NativeChatVisualOwner['target'] = LOCAL.target
): React.JSX.Element =>
  createElement(
    Transcript,
    null,
    createElement(
      NativeChatVisualOwnerContext,
      { value: { target, sessionId: 'atlas-home', worktreeId: HOME } },
      createElement(Chat, { messages })
    )
  )

/** The chat top to bottom: a fold as its members, any other row as its own id. */
const layout = (): (string | string[])[] =>
  drawn.flatMap((slot) =>
    slot.kind === 'message' ? [slot.updates?.map(({ id }) => id) ?? slot.message.id] : []
  )

const NEWS = '["local","news"]'
const paragraphs = (count: number, name = 'line'): string =>
  Array.from({ length: count }, (_, index) => `${name} ${index + 1}`).join('\n\n')

// happy-dom has no layout: a paragraph stands 24 px tall inside the 86 px cut.
function layOutParagraphs(): void {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(86)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return this.querySelectorAll('p').length * 24
  })
}

const row = (run: string): HTMLElement => screen.getByRole('region', { name: run })
const isOpen = (run: string): boolean => row(run).textContent.includes(`result of ${run}`)
const box = (run: string): HTMLElement => row(run).querySelector<HTMLElement>('[role=checkbox]')!
const isChecked = (run: string): boolean => box(run).getAttribute('aria-checked') === 'true'
const toggleRow = (run: string): Promise<void> =>
  settle(() => fireEvent.click(row(run).querySelector('button[aria-expanded]')!))
const clickBox = (run: string): Promise<void> => settle(() => fireEvent.click(box(run)))
const more = (run: string): HTMLElement | null =>
  row(run).querySelector<HTMLElement>('[data-native-chat-message-fold]')

beforeEach(() => {
  startWith()
  publishBots([BOT], { threadReplies: false, webhooks: false })
})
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

it('folds nothing out until an automation is chosen, then only its results, in place', async () => {
  const messages = [
    resultMessage('audit-1', { automation: 'audit' }),
    resultMessage('audit-2', { automation: 'audit' }),
    resultMessage('news-1'),
    resultMessage('audit-3', { automation: 'audit' }),
    resultMessage('news-2'),
    resultMessage('news-3'),
    resultMessage('audit-4', { automation: 'audit' }),
    resultMessage('audit-5', { automation: 'audit' }),
    resultMessage('audit-6', { automation: 'audit' })
  ]
  const { unmount } = render(chat(messages))
  expect(layout()).toEqual([messages.map(({ id }) => id)])
  unmount()

  startWith([NEWS])
  render(chat(messages))
  expect(layout()).toEqual([
    ['audit-1', 'audit-2'],
    'news-1',
    'audit-3',
    'news-2',
    'news-3',
    ['audit-4', 'audit-5', 'audit-6']
  ])
  expect(['news-1', 'news-2', 'news-3'].map(isOpen)).toEqual([true, true, true])
  expect(isOpen('audit-3')).toBe(false)
  expect(row('audit-1').textContent).toContain('2 updates')
  expect(row('audit-4').textContent).toContain('3 updates')
  expect(screen.queryAllByText(/^result of audit-/)).toHaveLength(0)
})

it('takes a result out of an open fold when chosen and puts it back when not', async () => {
  const messages = [
    resultMessage('audit-1', { automation: 'audit' }),
    resultMessage('news-1'),
    resultMessage('audit-2', { automation: 'audit' })
  ]
  render(chat(messages))
  const member = (): HTMLElement =>
    document.querySelector('[data-native-chat-bot-fold-member=news-1]')!
  await settle(() => fireEvent.click(document.querySelector('[data-native-chat-bot-fold-toggle]')!))
  await settle(() => fireEvent.click(member().querySelector('button[aria-expanded]')!))
  await settle(() => fireEvent.click(member().querySelector('[role=checkbox]')!))
  await answerAll()
  expect(layout()).toEqual(['audit-1', 'news-1', 'audit-2'])
  expect([isOpen('news-1'), isChecked('news-1')]).toEqual([true, true])

  await clickBox('news-1')
  await answerAll()
  expect(layout()).toEqual([['audit-1', 'news-1', 'audit-2']])
  // The reader opened both the fold and the result, so both are as they left them.
  expect(member().textContent).toContain('result of news-1')
})

it('keeps a closed result shut, outside the fold, when a new one arrives open', async () => {
  startWith([NEWS])
  const { rerender } = render(chat([resultMessage('news-1')]))
  await toggleRow('news-1')
  expect(isOpen('news-1')).toBe(false)

  rerender(chat([resultMessage('news-1'), resultMessage('news-2')]))
  expect(layout()).toEqual(['news-1', 'news-2'])
  expect([isOpen('news-1'), isOpen('news-2')]).toEqual([false, true])
})

it('reads the choice for the host the chat runs on', () => {
  startWith(['["runtime:env-a","news"]'])
  const messages = [resultMessage('news-1'), resultMessage('news-2')]
  const { unmount } = render(chat(messages))
  expect(layout()).toEqual([['news-1', 'news-2']])
  unmount()

  publishBots([BOT], { threadReplies: false, webhooks: false }, 'runtime:env-a')
  render(chat(messages, REMOTE.target))
  expect(layout()).toEqual(['news-1', 'news-2'])
})

it('leaves an empty result folded, and shows why a chosen run failed', () => {
  startWith([NEWS])
  render(
    chat([
      resultMessage('news-1', { result: '' }),
      resultMessage('audit-1', { automation: 'audit' }),
      resultMessage('news-2', { outcome: 'couldNotFinish', result: 'The feed timed out.' }),
      resultMessage('news-3', { outcome: 'couldNotFinish', result: '' })
    ])
  )
  expect(layout()).toEqual([['news-1', 'audit-1'], 'news-2', 'news-3'])
  expect(row('news-2').textContent).toContain('The feed timed out.')
  expect(row('news-3').querySelector('[role=checkbox]')).toBeNull()
})

it('cuts only a result past the limit, and counts neither its note nor its controls', async () => {
  layOutParagraphs()
  startWith([NEWS])
  render(
    chat([
      resultMessage('news-1', { result: paragraphs(3) }),
      resultMessage('news-2', { result: paragraphs(9) })
    ])
  )
  expect(more('news-1')).toBeNull()
  expect(box('news-1')).not.toBeNull()

  expect(more('news-2')?.getAttribute('aria-expanded')).toBe('false')
  expect(box('news-2')).toBeNull()
  await settle(() => fireEvent.click(more('news-2')!))
  expect(more('news-2')?.getAttribute('aria-expanded')).toBe('true')
  expect(box('news-2')).not.toBeNull()
  await settle(() => fireEvent.click(more('news-2')!))
  expect(more('news-2')?.getAttribute('aria-expanded')).toBe('false')
})

it('keeps a result shown whole as it leaves its fold, so a second click still finds the box', async () => {
  layOutParagraphs()
  render(
    chat([
      resultMessage('audit-1', { automation: 'audit' }),
      resultMessage('news-1', { result: paragraphs(9) })
    ])
  )
  const press = (selector: string): Promise<void> =>
    settle(() => fireEvent.click(document.querySelector(selector)!))
  const member = '[data-native-chat-bot-fold-member=news-1]'
  await press('[data-native-chat-bot-fold-toggle]')
  await press(`${member} button[aria-expanded]`)
  await press(`${member} [data-native-chat-message-fold]`)
  await press(`${member} [role=checkbox]`)
  await settle(() => held.shift()!.reply())
  expect(layout()).toEqual(['audit-1', 'news-1'])
  expect(isChecked('news-1')).toBe(true)

  await clickBox('news-1')
  await answerAll()
  expect(layout()).toEqual([['audit-1', 'news-1']])
  expect(saved.nativeChatExpandedAutomationResults).toEqual([])
})

it('estimates an unmeasured preview at its opened height, and a closed one at its row', () => {
  startWith([NEWS])
  render(
    chat([
      resultMessage('news-1', { result: 'one line' }),
      resultMessage('news-2', { result: paragraphs(40) })
    ])
  )
  const heights = (open: boolean | undefined): number[] =>
    drawn.map((slot) => estimateNativeChatSlotHeight(slot, () => open))
  // A 28 px row, plus the card: 20 px of text and its note and controls, or 86 px and Show more.
  expect(heights(undefined)[0]).toBeGreaterThan(28 + 20)
  expect(heights(undefined)[1]).toBeGreaterThan(28 + 86)
  expect(heights(undefined)[1]).toBeLessThan(28 + 86 + 60)
  expect(heights(false)[0]).toBe(28)
})

it("offers no preference on a post the bot sent itself, which isn't a run", async () => {
  render(transcript([{ run: 'post-1', automation: 'telegram', outcome: 'sentHere' }]))
  await toggleRow('post-1')
  expect(isOpen('post-1')).toBe(true)
  expect(row('post-1').querySelector('[role=checkbox]')).toBeNull()
})

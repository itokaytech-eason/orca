import { defineFixture } from '../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import {
  makeAutomationResultNote,
  type AutomationResultNote
} from '#shared/bots/automations/bot-automation-result-note'
import { NativeChatAutomationResultRow } from './NativeChatAutomationResultRow'

const AT = new Date(2026, 10, 9, 6, 19).getTime()

function note(overrides: Partial<AutomationResultNote>): AutomationResultNote {
  return {
    ...makeAutomationResultNote({
      automationId: 'auto-1',
      automationName: 'GitHub i18n issue and PR scan',
      botName: 'Atlas',
      runId: 'run-1',
      trigger: 'schedule',
      outcome: 'couldNotFinish',
      result: 'The scan stopped before it reached the pull requests.',
      at: AT
    }),
    ...overrides
  }
}

const rows = (
  <div className="space-y-1">
    <NativeChatAutomationResultRow note={note({})} />
    <NativeChatAutomationResultRow note={note({ result: '' })} />
    <NativeChatAutomationResultRow
      note={note({ outcome: 'finished', trigger: 'event', result: 'Nothing to report' })}
    />
    <NativeChatAutomationResultRow
      note={note({
        outcome: 'finished',
        automationName: 'Weekly dependency, security advisory and stale branch report',
        result: 'Three advisories and two stale branches.'
      })}
    />
  </div>
)

export const states = defineFixture({ width: 560, render: () => rows })
export const narrow = defineFixture({ width: 300, render: () => rows })

const opened = (
  <div className="space-y-1">
    <NativeChatAutomationResultRow
      note={note({ outcome: 'finished', result: 'Three advisories and two stale branches.' })}
    />
    <NativeChatAutomationResultRow
      note={note({
        outcome: 'finished',
        runId: 'run-2',
        result:
          'Checked 48 packages.\n\n- Two advisories need an upgrade\n- One advisory has no fix yet\n- Nine branches are stale\n- The lockfile is current\n\nNext scan: Monday.'
      })}
    />
    <NativeChatAutomationResultRow note={note({ runId: 'run-3' })} />
  </div>
)

export const opensByDefault = defineFixture({
  width: 560,
  store: {
    settings: {
      ...getDefaultSettings('/home/test'),
      nativeChatExpandedAutomationResults: ['["local","auto-1"]']
    }
  },
  render: () => opened
})

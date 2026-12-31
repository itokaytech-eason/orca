import type { AutomationResultNote } from '#shared/bots/automations/bot-automation-result-note'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'

/** Names one automation in `nativeChatExpandedAutomationResults`; two hosts can share an automation ID. */
export function automationExpansionKey(hostId: ExecutionHostId, automationId: string): string {
  return JSON.stringify([hostId, automationId])
}

/** Whether a result shows without a click: its automation is chosen, and it has words to show. */
export function automationResultOpensByDefault(
  { automationId, result }: Pick<AutomationResultNote, 'automationId' | 'result'>,
  hostId: ExecutionHostId,
  expandedKeys: readonly string[] | undefined
): boolean {
  return (
    result !== '' && expandedKeys?.includes(automationExpansionKey(hostId, automationId)) === true
  )
}

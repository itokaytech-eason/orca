import type { ExecutionHostId } from '#shared/execution-host/execution-host'

/** Names one automation in `nativeChatExpandedAutomationResults`; two hosts can share an automation ID. */
export function automationExpansionKey(hostId: ExecutionHostId, automationId: string): string {
  return JSON.stringify([hostId, automationId])
}

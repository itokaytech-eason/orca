import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'
import { nativeChatNoticeBlock } from '#shared/native-chat/transcript/notices/native-chat-notice'
import {
  estimateNativeChatRowHeight,
  nativeChatResultPreviewHeight,
  nativeChatRowContentMetrics
} from '../../viewport/virtualization/native-chat-row-height-estimate'
import type { NativeChatTranscriptSlotsInput } from './native-chat-transcript-input'
import type { NativeChatMessageSlot } from './native-chat-transcript-slots'

/** A message slot's own height estimate, before joins and its action row adjust it. */
export function nativeChatMessageSlotHeight(
  message: NativeChatMessage,
  slot: Pick<
    NativeChatMessageSlot,
    | 'receipt'
    | 'status'
    | 'turnDiff'
    | 'openedPullRequests'
    | 'folded'
    | 'needsYou'
    | 'webhookSetupCard'
  >,
  typography: NativeChatTranscriptSlotsInput['typography']
): number {
  return estimateNativeChatRowHeight(
    nativeChatRowContentMetrics(message, typography),
    {
      hasReceipt: slot.receipt !== undefined,
      hasStatus: slot.status !== undefined,
      hasTurnDiff: slot.turnDiff !== undefined,
      turnDiffFileCount: slot.turnDiff?.files.length,
      hasOpenedPullRequests: (slot.openedPullRequests?.length ?? 0) > 0,
      folded: slot.folded,
      webhookSetupCard: slot.webhookSetupCard,
      needsYouCount: slot.needsYou?.length
    },
    typography
  )
}

/** What marks an automation result that opens by default, and the height its preview adds. */
export function nativeChatResultPreview(
  message: NativeChatMessage,
  {
    opensAutomationResult,
    typography
  }: Pick<NativeChatTranscriptSlotsInput, 'opensAutomationResult' | 'typography'>
): Pick<NativeChatMessageSlot, 'resultPreviewPx'> | undefined {
  const result = opensAutomationResult
    ? nativeChatNoticeBlock(message.blocks)?.automationResult
    : undefined
  return result && opensAutomationResult?.(result)
    ? { resultPreviewPx: nativeChatResultPreviewHeight(result.result, typography) }
    : undefined
}

import type { ResourceRevision } from './webResourceService.ts'
import { describeServiceError } from './serviceErrors.ts'

export type PublishPhase =
  | { phase: 'idle' }
  | { phase: 'saving' }
  | { phase: 'publishing'; savedContent: string }
  | { phase: 'published'; savedContent: string }
  | { phase: 'save-failed'; message: string }
  | { phase: 'publish-failed'; savedContent: string; message: string }

export interface SavePublishDeps {
  save: (resource: { id: string; name: string }, expected: ResourceRevision, content: string) => Promise<ResourceRevision | null>
  publish: (name: string) => Promise<void>
}

export interface SavePublishOutcome {
  /** Revision to compare against on the next save; unchanged when the save failed or could not be re-read. */
  revision: ResourceRevision
  revisionUnknown: boolean
  final: PublishPhase
}

/**
 * Saves the snapshot taken when the user confirmed, then publishes it. Edits made while this runs are
 * not part of `content`, so callers keep them as a dirty draft.
 */
export async function saveAndPublish(
  resource: { id: string; name: string },
  expected: ResourceRevision,
  content: string,
  deps: SavePublishDeps,
  onPhase: (phase: PublishPhase) => void,
): Promise<SavePublishOutcome> {
  onPhase({ phase: 'saving' })
  let saved: ResourceRevision | null
  try {
    saved = await deps.save(resource, expected, content)
  } catch (error) {
    console.error('Web resource save failed.', error)
    const final: PublishPhase = { phase: 'save-failed', message: describeServiceError('Save', error) }
    onPhase(final)
    return { revision: expected, revisionUnknown: false, final }
  }
  const final = await publishSaved(resource.name, content, deps.publish, onPhase)
  return { revision: saved ?? expected, revisionUnknown: saved === null, final }
}

export async function publishSaved(
  name: string,
  savedContent: string,
  publish: (name: string) => Promise<void>,
  onPhase: (phase: PublishPhase) => void,
): Promise<PublishPhase> {
  onPhase({ phase: 'publishing', savedContent })
  let final: PublishPhase
  try {
    await publish(name)
    final = { phase: 'published', savedContent }
  } catch (error) {
    console.error('Web resource publish failed.', error)
    final = {
      phase: 'publish-failed',
      savedContent,
      message: `${describeServiceError('Publish', error)} The changes were saved but are not confirmed published.`,
    }
  }
  onPhase(final)
  return final
}

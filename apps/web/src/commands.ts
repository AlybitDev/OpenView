/**
 * Tiny command bus between the chrome (top bar, rail, object tree) and the
 * drawing layer. The drawing layer owns its history; the buttons only ask for
 * an action.
 */
interface PaneTarget {
  /** Commands apply only to the pane that owns them. */
  paneId: string
}

export type DrawingCommand =
  | (PaneTarget & { type: 'undo' })
  | (PaneTarget & { type: 'redo' })
  | (PaneTarget & { type: 'clearAll' })
  | (PaneTarget & { type: 'remove'; id: string })

type Listener = (command: DrawingCommand) => void

const listeners = new Set<Listener>()

export function sendDrawingCommand(command: DrawingCommand): void {
  for (const listener of listeners) listener(command)
}

export function subscribeToDrawingCommands(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

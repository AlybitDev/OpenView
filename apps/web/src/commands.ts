/**
 * Tiny command bus between the chrome (top bar, rail) and the drawing layer.
 * The drawing layer owns its history; the buttons only ask for an action.
 */
export type DrawingCommand = 'undo' | 'redo' | 'clearAll'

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

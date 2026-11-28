import type { SocketFactory } from './market/stream.ts'

interface MinimalSocket {
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void
  close(): void
}

type SocketConstructor = new (url: string) => MinimalSocket

/**
 * Adapts the platform `WebSocket` (Node 22+, browsers) to the hub's socket
 * interface. Kept separate so the hub stays testable without a network.
 */
export function createWebSocketFactory(
  ctor: SocketConstructor | undefined = (globalThis as { WebSocket?: SocketConstructor })
    .WebSocket,
): SocketFactory {
  if (!ctor) {
    throw new Error('This Node version has no global WebSocket; Node 22+ is required')
  }

  return (url, handlers) => {
    const socket = new ctor(url)
    socket.addEventListener('message', (event) => handlers.onMessage(String(event.data)))
    socket.addEventListener('close', () => handlers.onClose())
    return {
      close() {
        socket.close()
      },
    }
  }
}

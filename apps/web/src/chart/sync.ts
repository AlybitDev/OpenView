import type { LayoutSync } from './layouts.ts'
import type { ChartController } from './controller.ts'

/**
 * Connects a chart to the others in the grid. The settings are read at the
 * moment of each event, so switching one on needs no reconnecting.
 */
export function joinSync(
  controller: ChartController,
  charts: () => Iterable<ChartController>,
  settings: () => LayoutSync,
): () => void {
  const others = () => [...charts()].filter((other) => other !== controller)
  const stopCrosshair = controller.onCrosshair((at) => {
    const linked = settings().crosshair
    for (const other of others()) other.showCrosshair(linked ? at : null, controller)
  })
  const stopRange = controller.onViewRange((range) => {
    const { time, dateRange } = settings()
    if (!time && !dateRange) return
    // A linked date range is stronger: it sets the zoom as well.
    for (const other of others()) other.followRange(range, !dateRange)
  })
  return () => {
    stopCrosshair()
    stopRange()
    for (const other of others()) other.dropCrosshair(controller)
  }
}

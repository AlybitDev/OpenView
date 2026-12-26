import { useEffect, useRef, useState, type ReactElement } from 'react'
import { ChartController, type ChartData, type ChartEvents, type ScaleModes } from '../chart/controller'
import { drawingStore } from '../data/drawingStore'
import './ChartSurface.css'

interface ChartSurfaceProps extends ChartData {
  events: Omit<ChartEvents, 'onModes'>
  /** Hands the controller to the owner, and null when the chart goes away. */
  onController: (controller: ChartController | null) => void
}

/** The two canvases of one chart. All input and painting live in the controller. */
export function ChartSurface({ events, onController, ...data }: ChartSurfaceProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const topRef = useRef<HTMLCanvasElement>(null)
  const controllerRef = useRef<ChartController | null>(null)
  const eventsRef = useRef(events)
  const [modes, setModes] = useState<ScaleModes>({ auto: true, log: false })

  useEffect(() => {
    eventsRef.current = events
  }, [events])

  useEffect(() => {
    const host = hostRef.current
    const base = baseRef.current
    const top = topRef.current
    if (!host || !base || !top) return
    const controller = new ChartController(host, base, top, drawingStore, {
      onHover: (index) => eventsRef.current.onHover(index),
      onSelect: (drawing) => eventsRef.current.onSelect(drawing),
      onToolDone: () => eventsRef.current.onToolDone(),
      onUserView: () => eventsRef.current.onUserView(),
      onModes: setModes,
      onNeedHistory: () => eventsRef.current.onNeedHistory(),
    })
    controllerRef.current = controller
    onController(controller)
    return () => {
      onController(null)
      controllerRef.current = null
      controller.destroy()
    }
  }, [onController])

  useEffect(() => {
    controllerRef.current?.update(data)
  })

  const { candles } = data
  const last = candles.at(-1)

  return (
    <>
      <div
        ref={hostRef}
        className="chart-surface"
        role="img"
        aria-label={
          last
            ? `Candlestick chart of ${data.symbol}, ${candles.length} bars loaded. Last close ${last.close.toFixed(2)}.`
            : 'Candlestick chart with no data'
        }
      >
        <canvas ref={baseRef} />
        <canvas ref={topRef} />
      </div>
      <div className="scale-toggles" role="group" aria-label="Price scale">
        <button
          type="button"
          aria-pressed={modes.auto}
          title="Auto-fit the price scale (double-click the axis)"
          onClick={() => controllerRef.current?.autoScale()}
        >
          A
        </button>
        <button
          type="button"
          aria-pressed={modes.log}
          title="Logarithmic price scale"
          onClick={() => controllerRef.current?.toggleLog()}
        >
          L
        </button>
      </div>
    </>
  )
}

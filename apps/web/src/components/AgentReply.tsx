import { useEffect, useState, type ReactElement } from 'react'
import { Icon } from './Icon'
import { Markdown } from './Markdown'
import { formatDuration, splitReply, type ChatEntry } from '../hooks/useAgentChat'

const STEP_LABELS: Record<string, string> = {
  get_chart: 'Looked at the chart',
  get_workspace: 'Looked at the screen',
  get_candles: 'Read candles',
  find_levels: 'Searched for levels',
  draw_levels: 'Drew levels',
  draw: 'Drew on the chart',
  list_tools: 'Checked the drawing tools',
  list_drawings: 'Checked drawings',
  remove_drawings: 'Removed drawings',
  update_drawings: 'Edited drawings',
  set_chart: 'Switched chart',
  set_layout: 'Arranged charts',
  open_chart: 'Opened a chart',
  close_chart: 'Closed a chart',
  focus_chart: 'Selected a chart',
  set_chart_type: 'Changed chart style',
  set_indicators: 'Set indicators',
  control_view: 'Adjusted the view',
  set_range: 'Set the time range',
  replay: 'Controlled replay',
  manage_watchlist: 'Updated the watchlist',
  manage_alerts: 'Updated alerts',
  manage_layouts: 'Managed layouts',
  history: 'Undo / redo',
  drawing_settings: 'Changed drawing settings',
  show_panel: 'Switched panel',
  save_screenshot: 'Saved a screenshot',
  search_symbols: 'Searched markets',
  list_indicators: 'Checked indicators',
  set_theme: 'Changed the theme',
  get_paper: 'Checked the paper account',
  get_journal: 'Read the trade journal',
  journal_note: 'Wrote in the journal',
  scan_watchlist: 'Scanned the watchlist',
  backtest: 'Tested the idea',
  paper_order: 'Updated paper orders',
  paper_position: 'Updated a paper position',
  paper_account: 'Changed the paper account',
  drawing_templates: 'Updated drawing templates',
}

/** Counts up while the assistant is busy. */
function Elapsed({ since }: { since: number }): ReactElement {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  // Silent, or a screen reader would read out every second.
  return (
    <p className="agent-worked" aria-live="off">
      Working… {formatDuration(now - since)}
    </p>
  )
}

/**
 * One answer: the steps are in view while it works, then fold away under how
 * long it took.
 */
export function AgentReply({
  entry,
  working,
  onUndo,
}: {
  entry: ChatEntry
  working: boolean
  onUndo: () => void
}): ReactElement {
  const { notes, answer } = splitReply(entry, working)
  const steps = entry.steps.length > 0 && (
    <ul className="agent-steps">
      {entry.steps.map((step, i) => (
        <li key={step.id} className={`is-${step.status}`}>
          {notes[i] && (
            <div className="agent-note">
              <Markdown source={notes[i]} />
            </div>
          )}
          <div>
            <i aria-hidden="true">{step.status === 'done' ? '✓' : step.status === 'failed' ? '!' : ''}</i>
            {STEP_LABELS[step.name] ?? step.name}
            {step.status === 'failed' && <span> (retrying or skipped)</span>}
            {step.status === 'stopped' && <span> (interrupted)</span>}
            {step.detail && <span className="agent-detail">{step.detail}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
  const worked = entry.duration === undefined ? null : `Worked for ${formatDuration(entry.duration)}`
  const failed = entry.steps.filter((step) => step.status === 'failed').length

  return (
    <div className="agent-message is-assistant">
      {working && entry.startedAt !== undefined && <Elapsed since={entry.startedAt} />}
      {working && steps}
      {!working && worked && !steps && <p className="agent-worked">{worked}</p>}
      {!working && steps && (
        <details className="agent-work">
          <summary className="agent-worked">
            {worked ?? 'Steps'}
            {failed > 0 && <span className="agent-failed">· {failed === 1 ? '1 step' : `${failed} steps`} failed</span>}
          </summary>
          {steps}
        </details>
      )}
      {answer && <Markdown source={answer} />}
      {entry.error && <p className="agent-error">{entry.error}</p>}
      {!working && entry.changes && !entry.undone && (
        <button type="button" className="agent-undo" onClick={onUndo}>
          <Icon name="undo" size={14} />
          Undo changes
        </button>
      )}
      {entry.undone && (
        <p className="agent-worked" role="status">
          {entry.undone}
        </p>
      )}
      {working && !answer && <span className="agent-thinking" aria-label="Working" />}
    </div>
  )
}

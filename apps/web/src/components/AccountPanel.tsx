import { useState, type FormEvent, type ReactElement } from 'react'
import { usePaperAccount, usePaperPrices } from '../hooks/usePaperTrading'
import { formatAdaptive, formatPrice, formatSignedPrice } from '../lib/format'
import { cancel, close, configure, reset, reverse } from '../trading/account'
import { summarise, unrealized, type DoneOrder, type Order } from '../trading/engine'
import { paperStore } from '../trading/store'
import { Icon } from './Icon'
import './AccountPanel.css'

const OPEN_KEY = 'openview:paper-panel'
type Tab = 'positions' | 'orders' | 'history' | 'settings'

const savedOpen = () => {
  try {
    return localStorage.getItem(OPEN_KEY) === 'open'
  } catch {
    return false
  }
}

const when = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

const tone = (value: number) => (value > 0 ? 'is-up' : value < 0 ? 'is-down' : '')
const kind = (order: Pick<Order, 'type'>) => order.type[0]?.toUpperCase() + order.type.slice(1)
const level = (value: number | undefined) => (value === undefined ? '—' : formatAdaptive(value))

/** The paper account under the chart: its figures, positions, orders and history. */
export function AccountPanel({ onSelectSymbol }: { onSelectSymbol: (symbol: string) => void }): ReactElement {
  const account = usePaperAccount()
  const prices = usePaperPrices()
  const summary = summarise(account, prices)
  const saved = paperStore.isSaved()
  const [open, setOpen] = useState(savedOpen)
  const [tab, setTab] = useState<Tab>('positions')
  const [error, setError] = useState<string | null>(null)

  function toggle(next: boolean) {
    setOpen(next)
    try {
      localStorage.setItem(OPEN_KEY, next ? 'open' : 'closed')
    } catch {
      // Private mode: the panel starts closed next time.
    }
  }

  const symbolCell = (symbol: string) => (
    <th scope="row">
      <button type="button" className="account-symbol" onClick={() => onSelectSymbol(symbol)}>
        {symbol}
      </button>
    </th>
  )

  const tabs: readonly { id: Tab; label: string }[] = [
    { id: 'positions', label: `Positions ${account.positions.length || ''}` },
    { id: 'orders', label: `Orders ${account.orders.length || ''}` },
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ]

  return (
    <section className={open ? 'account-panel is-open' : 'account-panel'} aria-label="Paper trading account">
      <div className="account-bar">
        <button type="button" className="account-toggle" aria-expanded={open} onClick={() => toggle(!open)}>
          <Icon name={open ? 'chevronDown' : 'chevronUp'} size={14} />
          Paper Trading
        </button>
        <dl className="account-figures">
          {(
            [
              ['Balance', summary.balance, false],
              ['Equity', summary.equity, false],
              ['Realized P&L', summary.realized, true],
              ['Unrealized P&L', summary.unrealized, true],
              ['Account margin', summary.usedMargin, false],
              ['Available funds', summary.available, false],
              ['Orders margin', summary.orderMargin, false],
            ] as const
          ).map(([label, value, signed]) => (
            <div key={label}>
              <dd className={signed ? tone(value) : ''}>{signed ? formatSignedPrice(value) : formatPrice(value)}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
      </div>

      {!saved && (
        <p className="account-unsaved is-down" role="alert">
          This browser is not saving the account. It will be lost on reload.
        </p>
      )}

      {open && (
        <>
          <div className="account-tabs" role="tablist" aria-label="Account views">
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => {
                  setTab(entry.id)
                  setError(null)
                }}
              >
                {entry.label}
              </button>
            ))}
            {error && (
              <p className="account-error is-down" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="account-body">
            {tab === 'positions' &&
              (account.positions.length === 0 ? (
                <p className="account-empty">No open positions.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      {['Symbol', 'Side', 'Qty', 'Avg fill price', 'Take profit', 'Stop loss', 'Last', 'P&L', ''].map(
                        (head, i) => (
                          <th key={i} scope="col">
                            {head}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {account.positions.map((position) => {
                      const price = prices[position.symbol]
                      const pnl = price === undefined ? 0 : unrealized(position, price)
                      return (
                        <tr key={position.symbol}>
                          {symbolCell(position.symbol)}
                          <td className={position.qty > 0 ? 'is-up' : 'is-down'}>
                            {position.qty > 0 ? 'Long' : 'Short'}
                          </td>
                          <td>{Math.abs(position.qty)}</td>
                          <td>{formatAdaptive(position.avgPrice)}</td>
                          <td>{level(position.takeProfit)}</td>
                          <td>{level(position.stopLoss)}</td>
                          <td>{level(price)}</td>
                          <td className={tone(pnl)}>{formatSignedPrice(pnl)}</td>
                          <td className="account-actions">
                            <button type="button" onClick={() => setError(reverse(position.symbol))}>
                              Reverse
                            </button>
                            <button type="button" onClick={() => setError(close(position.symbol))}>
                              Close
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ))}

            {tab === 'orders' &&
              (account.orders.length + account.done.length === 0 ? (
                <p className="account-empty">No orders yet.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      {['Symbol', 'Side', 'Type', 'Qty', 'Price', 'Fill price', 'Status', 'Time', ''].map((head, i) => (
                        <th key={i} scope="col">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...[...account.orders].reverse(), ...account.done].map((order) => {
                      const done = 'status' in order ? (order as DoneOrder) : null
                      return (
                        <tr key={order.id}>
                          {symbolCell(order.symbol)}
                          <td className={order.side === 'buy' ? 'is-up' : 'is-down'}>{order.side}</td>
                          <td>{kind(order)}</td>
                          <td>{order.qty}</td>
                          <td>{level(order.price)}</td>
                          <td>{level(done?.fillPrice)}</td>
                          <td>{done?.status ?? 'working'}</td>
                          <td>{when.format(done?.doneAt ?? order.createdAt)}</td>
                          <td className="account-actions">
                            {!done && (
                              <button type="button" onClick={() => setError(cancel(order.id))}>
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ))}

            {tab === 'history' &&
              (account.fills.length === 0 ? (
                <p className="account-empty">No trades yet.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      {['Symbol', 'Side', 'Qty', 'Price', 'Reason', 'Realized P&L', 'Commission', 'Balance', 'Time'].map(
                        (head) => (
                          <th key={head} scope="col">
                            {head}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {account.fills.map((trade) => (
                      <tr key={`${trade.id}-${trade.time}`}>
                        {symbolCell(trade.symbol)}
                        <td className={trade.side === 'buy' ? 'is-up' : 'is-down'}>{trade.side}</td>
                        <td>{trade.qty}</td>
                        <td>{formatAdaptive(trade.price)}</td>
                        <td>{trade.reason.replace('-', ' ')}</td>
                        <td className={tone(trade.pnl)}>{formatSignedPrice(trade.pnl)}</td>
                        <td>{formatPrice(trade.commission)}</td>
                        <td>{formatPrice(trade.balance)}</td>
                        <td>{when.format(trade.time)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'settings' && (
              <AccountSettingsForm
                balance={account.startingBalance}
                leverage={account.leverage}
                commission={account.commission}
                onError={setError}
              />
            )}
          </div>
        </>
      )}
    </section>
  )
}

function AccountSettingsForm(props: {
  balance: number
  leverage: number
  commission: number
  onError: (error: string | null) => void
}): ReactElement {
  const [balance, setBalance] = useState(String(props.balance))
  const [leverage, setLeverage] = useState(String(props.leverage))
  const [commission, setCommission] = useState(String(props.commission))
  const [confirming, setConfirming] = useState(false)
  const values = () => ({ leverage: Number(leverage), commission: Number(commission) })

  function save(event: FormEvent) {
    event.preventDefault()
    props.onError(configure(values()))
  }

  const field = (label: string, value: string, set: (next: string) => void) => (
    <label>
      <span>{label}</span>
      <input type="number" step="any" min="0" value={value} onChange={(event) => set(event.target.value)} />
    </label>
  )

  return (
    <form className="account-settings" onSubmit={save} noValidate>
      {field('Starting balance', balance, setBalance)}
      {field('Leverage', leverage, setLeverage)}
      {field('Commission %', commission, setCommission)}
      <button type="submit">Save</button>
      {/* A reset cannot be undone, so it takes a second press. */}
      <button
        type="button"
        className={confirming ? 'is-danger' : ''}
        onBlur={() => setConfirming(false)}
        onClick={() => {
          if (!confirming) {
            setConfirming(true)
            return
          }
          setConfirming(false)
          props.onError(reset({ ...values(), startingBalance: Number(balance) }))
        }}
      >
        {confirming ? 'Erase positions and history?' : 'Reset account'}
      </button>
    </form>
  )
}

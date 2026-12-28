import { useState, type FormEvent, type ReactElement } from 'react'
import { configure, reset } from '../trading/account'

interface AccountSettingsFormProps {
  balance: number
  leverage: number
  commission: number
  onError: (error: string | null) => void
}

export function AccountSettingsForm(props: AccountSettingsFormProps): ReactElement {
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

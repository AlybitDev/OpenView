import type { ReactElement } from 'react'
import { coinLogo } from '../data/coinLogos'
import { describeSymbol, symbolAccent } from '../data/symbols'

interface CoinLogoProps {
  symbol: string
  className: string
}

/** The base coin's logo, or its initial on a colour where we have none. */
export function CoinLogo({ symbol, className }: CoinLogoProps): ReactElement {
  const { base } = describeSymbol(symbol)
  const logo = coinLogo(base)
  if (logo) return <img className={className} src={logo} alt="" />
  return (
    <span className={className} style={{ background: symbolAccent(symbol) }} aria-hidden="true">
      {(base || symbol).slice(0, 1)}
    </span>
  )
}

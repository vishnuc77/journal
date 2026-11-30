import { parseLighterCsv, parseTxflowCsv } from '../csvImport'
import { getSessionForUtcTimestamp, toUtcDateKey } from './sessions'

function toUtcIso(datetimeLocalUtc) {
  if (!datetimeLocalUtc) return null
  return datetimeLocalUtc.endsWith('Z') ? datetimeLocalUtc : `${datetimeLocalUtc}:00Z`
}

/**
 * Parses Lighter or TxFlow CSV text into v2_trades draft payloads.
 * - Filters strictly to BTC trades (v2 only supports BTC).
 * - Preserves exact CSV size_usd, size_btc, fees, and pnl without re-linking.
 * - All timestamps and trade_day values are stored in UTC.
 */
export function parseV2Csv(text, source) {
  const parser = source === 'txflow' ? parseTxflowCsv : parseLighterCsv
  const { complete, orphanClose, trailingOpen } = parser(text)

  const btcPairs = complete.filter((p) => (p.coin || '').toUpperCase() === 'BTC')
  const ignoredNonBtcCount = complete.length - btcPairs.length

  const trades = btcPairs.map((p) => {
    const entryIso = toUtcIso(p.trade_date)
    const exitIso = toUtcIso(p.exit_datetime)
    return {
      trade_day: toUtcDateKey(entryIso),
      entry_time: entryIso,
      exit_time: exitIso,
      session: getSessionForUtcTimestamp(entryIso),
      direction: p.direction === 'short' ? 'Short' : 'Long',
      setup: null,
      grade: null,
      entry_price: p.entry_price ?? null,
      exit_price: p.exit_price ?? null,
      size_usd: p.position_size_usd ?? null,
      size_btc: p.position_size_units ?? null,
      pnl: p.pnl ?? null,
      stop_loss: null,
      target_price: null,
      fees: p.fees ?? 0,
      mae_price: null,
      mfe_price: null,
      locations: [],
      triggers: [],
      thoughts_on_entry: null,
      management: null,
      reason_for_exit: null,
      roundtripped: false,
      would_repeat: null,
      comments: null,
      screenshots: { entry: [], during: [], after: [] },
      import_source: source,
    }
  })

  return {
    trades,
    ignoredNonBtcCount,
    orphanClose,
    trailingOpen,
  }
}

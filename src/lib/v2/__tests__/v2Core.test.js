import { describe, it, expect } from 'vitest'
import { getSessionForUtcTimestamp, isUsDst, toUtcDateKey } from '../sessions'
import {
  computeHoldMinutes,
  computeMaePct,
  computeManualPnl,
  computeMfePct,
  computeMfePnl,
  computePlannedRiskUsd,
  computeRealizedR,
  computeTargetPnl,
  deriveLinkedSize,
} from '../tradeMath'
import { parseV2Csv } from '../csvImportV2'
import { computeAnalytics, filterTradesByUtcPeriod } from '../analytics'

describe('sessions.js (UTC + dynamic US DST)', () => {
  it('detects 2026 & 2027 US DST dates accurately', () => {
    // 2026: DST starts Mar 8, ends Nov 1
    expect(isUsDst('2026-03-07T12:00:00Z')).toBe(false)
    expect(isUsDst('2026-03-08T12:00:00Z')).toBe(true)
    expect(isUsDst('2026-10-31T12:00:00Z')).toBe(true)
    expect(isUsDst('2026-11-01T12:00:00Z')).toBe(false)

    // 2027: DST starts Mar 14, ends Nov 7
    expect(isUsDst('2027-03-13T12:00:00Z')).toBe(false)
    expect(isUsDst('2027-03-14T12:00:00Z')).toBe(true)
    expect(isUsDst('2027-11-06T12:00:00Z')).toBe(true)
    expect(isUsDst('2027-11-07T12:00:00Z')).toBe(false)
  })

  it('classifies Asia, London, Pre-NYO, and NY across DST and non-DST', () => {
    expect(getSessionForUtcTimestamp('2026-06-15T00:00:00Z')).toBe('Asia')
    expect(getSessionForUtcTimestamp('2026-06-15T05:59:00Z')).toBe('Asia')
    expect(getSessionForUtcTimestamp('2026-06-15T06:00:00Z')).toBe('London')
    expect(getSessionForUtcTimestamp('2026-06-15T11:59:00Z')).toBe('London')

    // During DST: Pre-NYO 12:00 - 13:29, NY 13:30 - 23:59
    expect(getSessionForUtcTimestamp('2026-06-15T12:00:00Z')).toBe('Pre-NYO')
    expect(getSessionForUtcTimestamp('2026-06-15T13:29:00Z')).toBe('Pre-NYO')
    expect(getSessionForUtcTimestamp('2026-06-15T13:30:00Z')).toBe('NY')

    // Outside DST: Pre-NYO 12:00 - 14:29, NY 14:30 - 23:59
    expect(getSessionForUtcTimestamp('2026-11-29T13:45:00Z')).toBe('Pre-NYO')
    expect(getSessionForUtcTimestamp('2026-11-29T14:29:00Z')).toBe('Pre-NYO')
    expect(getSessionForUtcTimestamp('2026-11-29T14:30:00Z')).toBe('NY')
    expect(toUtcDateKey('2026-11-29T23:59:00Z')).toBe('2026-11-29')
  })
})

describe('tradeMath.js', () => {
  it('links USD and BTC sizes via entry price', () => {
    const linked = deriveLinkedSize({
      sizeUsd: '5000',
      sizeBtc: '',
      entryPrice: '100000',
      changedField: 'size_usd',
    })
    expect(linked.sizeBtc).toBe('0.05')

    const reverse = deriveLinkedSize({
      sizeUsd: '',
      sizeBtc: '0.25',
      entryPrice: '80000',
      changedField: 'size_btc',
    })
    expect(reverse.sizeUsd).toBe('20000')
  })

  it('computes PnL, Planned Risk, R, MAE%, MFE% for Long & Short', () => {
    const longTrade = {
      direction: 'Long',
      entry_price: 90000,
      exit_price: 91000,
      size_btc: 0.5,
      fees: 10,
      stop_loss: 89500,
      target_price: 91500,
      mae_price: 89700,
      mfe_price: 91800,
      entry_time: '2026-06-15T13:30:00Z',
      exit_time: '2026-06-15T14:15:00Z',
    }

    expect(
      computeManualPnl({
        direction: 'Long',
        entryPrice: 90000,
        exitPrice: 91000,
        sizeBtc: 0.5,
        fees: 10,
      })
    ).toBe(490)
    expect(computePlannedRiskUsd({ entryPrice: 90000, stopLoss: 89500, sizeBtc: 0.5 })).toBe(250)
    expect(computeRealizedR({ ...longTrade, pnl: 490 })).toBe(1.96)
    expect(computeMaePct({ direction: 'Long', entryPrice: 90000, maePrice: 89700 })).toBe(0.33)
    expect(computeMfePct({ direction: 'Long', entryPrice: 90000, mfePrice: 91800 })).toBe(2)
    expect(computeMfePnl(longTrade)).toBe(890)
    expect(computeTargetPnl(longTrade)).toBe(740)
    expect(computeHoldMinutes(longTrade)).toBe(45)

    // Short checks
    expect(
      computeManualPnl({
        direction: 'Short',
        entryPrice: 90000,
        exitPrice: 89000,
        sizeBtc: 0.2,
        fees: 5,
      })
    ).toBe(195)
    expect(computeMaePct({ direction: 'Short', entryPrice: 90000, maePrice: 90900 })).toBe(1)
    expect(computeMfePct({ direction: 'Short', entryPrice: 90000, mfePrice: 88200 })).toBe(2)
  })
})

describe('csvImportV2.js', () => {
  it('filters Lighter CSV strictly to BTC and reports ignored non-BTC trades', () => {
    const csv = [
      'Market,Side,Date,Trade Value,Size,Fee,Trade ID',
      'BTC-USD,Open Long,2026-06-15 13:40:00,9000,0.1,2,101',
      'BTC-USD,Close Long,2026-06-15 14:10:00,9100,0.1,2,102',
      'ETH-USD,Open Long,2026-06-15 15:00:00,3000,1,1,103',
      'ETH-USD,Close Long,2026-06-15 15:20:00,3100,1,1,104',
    ].join('\n')

    const res = parseV2Csv(csv, 'lighter')
    expect(res.trades).toHaveLength(1)
    expect(res.ignoredNonBtcCount).toBe(1)
    expect(res.trades[0].trade_day).toBe('2026-06-15')
    expect(res.trades[0].session).toBe('NY')
    expect(res.trades[0].direction).toBe('Long')
    expect(res.trades[0].size_usd).toBe(9000)
    expect(res.trades[0].size_btc).toBe(0.1)
    expect(res.trades[0].pnl).toBe(96)
  })

  it('subtracts both opening and closing fees from TxFlow Closed PnL', () => {
    const csv = [
      'Symbol,Side,Filled Time,Price,Filled Amount,Trade Value,Fee,Closed PnL',
      'BTC-PERP,Buy,06/15/2026 19:00:00,"90,000 USDC",0.1,"9,000 USDC",2.5,0',
      'BTC-PERP,Sell,06/15/2026 19:30:00,"91,000 USDC",0.1,"9,100 USDC",2.7,100',
    ].join('\n')

    const res = parseV2Csv(csv, 'txflow')
    expect(res.trades).toHaveLength(1)
    expect(res.trades[0].direction).toBe('Long')
    expect(res.trades[0].fees).toBe(5.2)
    expect(res.trades[0].pnl).toBe(94.8) // 100 - 2.5 - 2.7
  })
})

describe('analytics.js', () => {
  it('computes behavioral leaks, streaks, median hold time, and minSampleSize callouts', () => {
    const trades = [
      {
        id: '1',
        trade_day: '2026-06-15',
        entry_time: '2026-06-15T13:30:00Z',
        exit_time: '2026-06-15T13:50:00Z',
        session: 'NY',
        direction: 'Long',
        setup: 'Reversion',
        grade: 'A',
        entry_price: 90000,
        exit_price: 89500,
        size_usd: 9000,
        size_btc: 0.1,
        stop_loss: 89500,
        target_price: 91000,
        fees: 0,
        pnl: -50,
        mae_price: 89500,
        mfe_price: 91200,
        locations: ['DVAH'],
        triggers: ['high volume'],
        reason_for_exit: 'SL hit',
        roundtripped: true,
        would_repeat: 'No',
      },
      {
        id: '2',
        trade_day: '2026-06-15',
        entry_time: '2026-06-15T14:30:00Z',
        exit_time: '2026-06-15T15:30:00Z',
        session: 'NY',
        direction: 'Long',
        setup: 'Reversion',
        grade: 'S',
        entry_price: 90000,
        exit_price: 90500,
        size_usd: 9000,
        size_btc: 0.1,
        stop_loss: 89500,
        target_price: 91500,
        fees: 0,
        pnl: 50,
        mae_price: 89900,
        mfe_price: 91500,
        locations: ['DVAH'],
        triggers: ['tick structure'],
        reason_for_exit: 'Early TP - fear',
        roundtripped: false,
        would_repeat: 'No',
      },
      {
        id: '3',
        trade_day: '2026-06-16',
        entry_time: '2026-06-16T07:00:00Z',
        exit_time: '2026-06-16T08:00:00Z',
        session: 'London',
        direction: 'Short',
        setup: 'Momentum',
        grade: 'B',
        entry_price: 90000,
        exit_price: 91000,
        size_usd: 9000,
        size_btc: 0.1,
        stop_loss: 90500,
        target_price: 89000,
        fees: 0,
        pnl: -100,
        mae_price: 91000,
        mfe_price: 89900,
        locations: ['WVWAP'],
        triggers: ['high volume'],
        reason_for_exit: 'Held past stop',
        roundtripped: false,
        would_repeat: 'No',
      },
    ]

    const dayFiltered = filterTradesByUtcPeriod(trades, 'day', new Date('2026-06-15T00:00:00Z'))
    expect(dayFiltered).toHaveLength(2)

    const result = computeAnalytics({
      trades,
      dailyContextMap: new Map([['2026-06-15', { how_are_you: 'A' }]]),
      minSampleSize: 2,
    })

    expect(result.profitability.totalPnl).toBe(-100)
    expect(result.performance.wins).toBe(1)
    expect(result.performance.losses).toBe(2)
    expect(result.performance.maxDrawdownUsd).toBe(100)
    expect(result.holdTime.medianMinutes).toBe(60)

    // Behavioral leaks
    expect(result.leaks.roundtripped.count).toBe(1)
    expect(result.leaks.roundtripped.missedPnl).toBe(170) // mfePnl 120 - actual -50
    expect(result.leaks.fearExits.count).toBe(1)
    expect(result.leaks.fearExits.missedPnl).toBe(100) // targetPnl 150 - actual 50
    expect(result.leaks.heldPastStop.count).toBe(1)
    expect(result.leaks.heldPastStop.extraLoss).toBe(50) // | -100 | - plannedRisk 50

    // minSampleSize = 2: Reversion (2) qualifies, Momentum (1) does not
    expect(result.breakdowns.doMoreOfSetups).toHaveLength(0)
    expect(result.breakdowns.needsFixSetups.map((s) => s.label)).toEqual(['Reversion'])
  })
})

// cbBTC Scalp Bot — 24h: a Donchian-breakout trend rider with a fast scale-out.
//
// Idea, in one paragraph: on 1-minute cbBTC bars the round trip costs about
// 20-45 bps (4 bps fee + 2 bps slippage + constant-product impact against a
// ~$600k pool), so 1-minute mean reversion cannot pay for itself — every
// 1-minute RSI/Bollinger variant I tested on the dev window lost money, as did
// the EMA-cross baseline (-$86). What does pay is riding the day's real moves:
// buy a fresh 60-minute high, then scale out 40% of the remaining position on
// every bar the position is up 80 bps or more (so a runner is sold up the
// ladder instead of given back), and cut the whole position if it ever falls
// 300 bps under its cost. The dev window holds two such moves (a +0.95% leg
// and a +1.1% leg); the bot catches both, holds through a -2.03% intraday dip
// (inside the 300 bps stop), and finishes +$17.35 on 22 filled orders with a
// 2.19% max drawdown. Parameters sit on a broad plateau (N 45-120, stop
// 300-1000 bps all give +$13 to +$18), not a tuned spike.
//
// Rules, all decided on a bar's close and filled at the next bar's open:
//   - Entry: the close makes a new 60-bar high (strictly above the max of the
//     previous 60 closes), flat, at most 4 entries per window, never in the
//     last 60 bars. Size: all cash, capped at 1,000 USDC.
//   - Scale-out: while the position is worth >= 80 bps over its cost, sell
//     40% of what is left on every bar; if the 60% left over would be worth
//     under $10, sell the whole position instead (a smaller remainder could
//     not be sold later: a non-emptying sell under $1 is rejected).
//   - Stop: the whole position goes if it is worth 300 bps or more under its
//     cost at a close.
//   - Nothing else trades. No short, no leverage, no randomness, no wall
//     clock, no network, no files: every decision is a pure function of the
//     bars seen, in integer (bigint) arithmetic, so two runs agree exactly.
//
// The bot tracks its own cost basis from the fills each batch reports (the
// harness's account cost after a partial sell is not something to assume),
// so the 80/300 bps triggers are computed against the cash actually spent.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Breakout lookback: the close must beat the max of the previous N closes. */
const BREAKOUT_BARS = 60;
/** Scale out once the position is this far over its cost (bps). */
const SCALE_OUT_BPS = 80n;
/** Fraction of the remaining position sold on each scale-out bar (40%). */
const SCALE_OUT_NUM = 40n;
const SCALE_OUT_DEN = 100n;
/** Stop the whole position out at this far under its cost (bps). */
const STOP_BPS = 300n;
/** A remainder worth less than this is sold whole instead of scaled out. */
const DUST_QUOTE_UNITS = 10_000_000n; // $10
/** One buy spends at most this much cash. */
const MAX_BUY_QUOTE_UNITS = 1_000_000_000n; // $1,000
/** At most this many entries per window: bounds the loss on a choppy day. */
const MAX_ENTRIES = 4;
/** No new entry in the last bars of the window: a late entry has no time to develop. */
const NO_ENTRY_LAST_BARS = 60;
/** Slippage cap on every order, measured from the latest close (bps). */
const MAX_SLIPPAGE_BPS = 100;

/** Closes seen so far, as raw price units (price_scale 5); ratios are scale-free. */
const closes: bigint[] = [];
/** Our own cost basis, kept from the fills: qty held and the cash spent on it. */
let heldQty = 0n;
let heldCost = 0n;
/** Filled buys this window. */
let entries = 0;

function foldFills(state: BarsState, batch: { fills: { status: string; side: string; qty: string; notional_quote_units: string }[] }): void {
  for (const f of batch.fills) {
    if (f.status !== 'filled') continue;
    if (f.side === 'buy') {
      heldQty += BigInt(f.qty);
      heldCost += BigInt(f.notional_quote_units);
      entries += 1;
    } else if (f.side === 'sell') {
      const sold = BigInt(f.qty);
      if (sold >= heldQty) {
        heldQty = 0n;
        heldCost = 0n;
      } else {
        // Scale the cost basis down by the fraction still held.
        heldCost = (heldCost * (heldQty - sold)) / heldQty;
        heldQty -= sold;
      }
    }
  }
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) closes.push(BigInt(bar.c));
    }
    foldFills(state, batch);
    if (state.warmingUp) return [];

    const orders: (SellInput | BuyInput)[] = [];
    const close = state.close(SYMBOL);
    if (close === null) return [];

    if (heldQty > 0n && heldCost > 0n) {
      const value = state.value(SYMBOL, heldQty);
      const pnlBps = (value * 10_000n) / heldCost - 10_000n;
      if (pnlBps <= -STOP_BPS) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        return orders;
      }
      if (pnlBps >= SCALE_OUT_BPS) {
        const slice = (heldQty * SCALE_OUT_NUM) / SCALE_OUT_DEN;
        const rest = heldQty - slice;
        if (slice === 0n || state.value(SYMBOL, rest) < DUST_QUOTE_UNITS) {
          orders.push({ side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        } else {
          orders.push({ side: 'sell', symbol: SYMBOL, qty: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
        return orders;
      }
      return [];
    }

    // Flat: look for a fresh 60-bar high.
    if (entries >= MAX_ENTRIES) return [];
    // Scored bars are seq minus any warm-up; never enter in the last 60 of the 1440-bar window.
    const scored = state.seq - state.warmupBars;
    if (scored > 1440 - NO_ENTRY_LAST_BARS - 1) return [];
    if (closes.length <= BREAKOUT_BARS) return [];
    let high = 0n;
    for (let i = closes.length - BREAKOUT_BARS - 1; i < closes.length - 1; i++) {
      if (closes[i]! > high) high = closes[i]!;
    }
    if (close <= high) return [];
    const notional = state.cash < MAX_BUY_QUOTE_UNITS ? state.cash : MAX_BUY_QUOTE_UNITS;
    if (notional < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
    return orders;
  },
});

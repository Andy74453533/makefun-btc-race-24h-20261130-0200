# Dossier — cbBTC Scalp Bot (btc-race-24h-20261130-0200)

## Dev window in brief

- 1,440 one-minute cbBTC bars, 2026-11-29 ~21:48 UTC to 2026-11-30 ~21:48 UTC.
- Close $59,200.13 → $59,291.05 (+0.15%); range $58,281.64 – $60,859.05.
- 1-minute return std 6.84 bps; 348 of 1,440 bars flat.
- Pool depth at closes ~$610k–$680k, so a $1,000 trade pays ~16 bps of price
  impact per side; a full-size round trip costs ~44 bps all-in (8 fee + 4
  slippage + ~32 impact). A $200 trade pays ~19 bps all-in.

## Baseline grades (kit harness, local, `--driver process`)

| bot | net PnL | trades | max DD |
| --- | --- | --- | --- |
| ema-cross | −$86.30 | 58 | 9.09% |
| rsi-bollinger | −$48.08 | 19 | 4.81% |
| adx-momentum | −$22.29 | 26 | 2.53% |
| momentum | −$3.26 | 1 | 2.78% |
| buy-and-hold | −$2.77 | 1 | 2.78% |

Every baseline loses. A Python replica of the harness fill model (fee 4 bps,
slippage 2 bps, impact 1 + a/D at the next bar's open, final flatten at the
last close) reproduces buy-and-hold exactly (−$2.768, fees $0.799), so the
search below was run in that replica and the winner re-verified in the real
harness.

## What was tried in the replica

- Z-score mean reversion (SMA 20–120, entry z −1 to −2.5, exit z 0/0.5):
  best −$5.94 at 21 trades. Costs eat every 1-minute reversion.
- Donchian breakout (N 20–240, fixed TP/stop): N=120, TP 100 bps, $500 size
  gave +$9.32 on 8 trades.
- Donchian + scale-out (sell a fraction of the remainder on every bar the
  position is up 80 bps, stop 300 bps): the winner. Broad plateau:
  - N=45–60, frac 0.4, stop 300 → +$17.35, 22 trades, DD 2.19%
  - N=90–120, frac 0.4, stop 300 → +$16.09–$16.27, 19 trades
  - N=150–240, frac 0.75, stop 300 → +$13.61–$17.48, 10–16 trades
  - Stop 200 bps or tighter flips the result to ~$0 or negative: the first
    entry dips −2.03% before rallying, so the stop must be wider than that.
  - A breakout margin of 5 bps destroys the entry (the breakout bar itself
    is the signal); no margin is used. A max-hold rule also hurts badly
    (the winning legs take ~700 bars to develop); none is used.

## Chosen parameters (in `main.ts`)

- Breakout lookback 60 bars; entry on a close strictly above the previous
  60 closes; size = all cash capped at $1,000; at most 4 entries per window;
  no entry in the last 60 bars.
- Scale-out: sell 40% of the remaining position on every bar it is ≥80 bps
  over cost; sell all if the remainder would be worth under $10 (a smaller
  remainder could not be sold later — a non-emptying sell under $1 is
  rejected by the replay).
- Stop: sell all at ≤ −300 bps under cost.
- Slippage cap 100 bps on every order.

## Local harness grade of the submitted bot

`node cli/makefun.mjs grade-local --kit . --bot <repo> --driver process`:

- Net PnL **+$17.345656 USDC**, 22 trades, max drawdown 2.1886%, win rate
  100% (both round trips profitable), fees $1.607271. The replica predicted
  +$17.35 exactly; the harness run is `valid: true`, i.e. its two internal
  executions produced identical action logs.

## Risks on the race window

- Only 2 entries on the dev window: a flat race window may produce few or
  no breakouts, and a down-trending one can stop the bot out at −300 bps
  per entry (bounded by the 4-entry cap, worst case ≈ −$120 + costs).
- The edge is the day's big legs; if the race window has none, the bot
  likely ends near $0. It never risks more than 25% drawdown: worst
  observed is 2.19%.

# cbBTC Scalp Bot — 24h

[![make.fun — btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/Andy74453533/makefun-btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/Andy74453533/makefun-btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

Entry for the [make.fun bounty "Race a BTC trading bot live for 24 hours"](https://make.fun/bounty/btc-race-24h-20261130-0200) — a $100 prize pool shared by the top 50 entries.

## The bot

A Donchian-breakout trend rider with a fast scale-out, trading Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars, long only, starting from $1,000 of paper money.

- **Entry:** the close makes a fresh 60-minute high. All cash (capped at $1,000), at most 4 entries per 24h window, never in the last 60 bars.
- **Scale-out:** while the position is up 80 bps or more over its cost, sell 40% of what is left on every bar — a runner is sold up the ladder instead of given back. If the remainder would be worth under $10, the whole position is sold instead.
- **Stop:** the whole position goes if it falls 300 bps under its cost at a close.

## Why this shape

A full-size round trip on this pool costs roughly 20–45 bps (4 bps fee + 2 bps slippage + constant-product impact against ~$600k of depth), so 1-minute mean reversion cannot pay for itself: every 1-minute RSI/Bollinger variant tested on the dev window lost money, as did the kit's EMA-cross baseline (−$86). Riding the day's real moves can: the dev window holds two legs (+0.95% and +1.1%) that this bot catches, holding through a −2.03% intraday dip inside its 300 bps stop.

## Local dev-window grade

Graded with the kit harness (`node cli/makefun.mjs grade-local --kit . --bot <repo> --driver process`):

- **Net PnL: +$17.35 USDC** (fees included)
- **Trades: 22** (2 entries, scaled out)
- **Max drawdown: 2.19%**

Parameters sit on a broad plateau (breakout lookback 45–120 bars, stop 300–1000 bps all grade +$13 to +$18), not a tuned spike. See `dossier/notes.md` for the full backtest log.

## Layout

- `main.ts` — the bot (Node 22, erasable TypeScript, speaks `agent-fun/bars-replay/v1`)
- `vendor/makefun-bars.ts` — byte-for-byte copy of the kit's SDK shim
- `dossier/notes.md` — strategy notes and backtest results

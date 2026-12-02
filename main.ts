// Drift Rider: a BTC scalp bot for the 4-hour cbBTC race.
//
// Idea, in one paragraph: one-minute cbBTC bars carry no exploitable
// short-horizon edge (the lag-1 return autocorrelation is only ~0.11 and
// multi-bar momentum is ~0), while a full-size round trip costs ~26 bps in
// fee, slippage and price impact. So the money is made by staying long
// through the drift, not by flipping the whole book. This bot therefore
// holds a core position for the whole window and scalps only a small
// 15% sleeve around a 10-bar EMA: it sells the sleeve when the close
// stretches 10 bps above the EMA and buys it back when the close dips
// 5 bps under the EMA, or after 10 bars out at the latest, so the sleeve
// is never stranded in cash while the market runs away. Small sleeve
// trades keep price impact near 1 bp, so each round trip costs ~13 bps
// instead of ~26 bps, and the core keeps earning the drift. Two safety
// rails: a sleeve sale needs an up bar as well as the EMA stretch, and
// a 6% peak-to-current equity drawdown flattens the whole book and stops
// trading for the rest of the window.
//
// Long only, no leverage, one open position (CBBTC), deterministic:
// every decision is a pure function of the bars seen so far.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** EMA span for the sleeve's mean line. */
const EMA_SPAN = 10;
/** Sell the sleeve when the close is this far above the EMA (bps). */
const RIP_BPS = 10;
/** Buy the sleeve back when the close is this far below the EMA (bps). */
const DIP_BPS = 5;
/** Sleeve size, in bps of the held position. */
const SLEEVE_BPS = 1500;
/** Buy the sleeve back at the latest this many bars after selling it. */
const MAX_OUT_BARS = 10;
/** Slippage cap on every order (bps past the close it was decided on). */
const MAX_SLIPPAGE_BPS = 100;
/** Smallest trade the harness accepts: $100, in micro-USDC. */
const MIN_NOTIONAL = 100_000_000n;

let ema: number | null = null;
let barsSeen = 0;
let coreIn = false;
let sleeveOut = false;
let outBars = 0;
/** Quantity sold in the sleeve, so the rebuy restores the same size. */
let sleeveQty = 0n;
/** Previous bar's close, for the up-bar confirmation filter. */
let prevClose: number | null = null;
/** Peak equity (micro-USDC) for the drawdown guard. */
let peakEquity: bigint | null = null;
/** Latched once the drawdown guard fires: flatten and stay flat. */
let stopped = false;
/** Flatten everything once equity falls this far below its peak (bps). */
const MAX_DRAWDOWN_BPS = 600;

function emaStep(close: number): void {
  if (ema === null) {
    ema = close;
    return;
  }
  ema += (2 / (EMA_SPAN + 1)) * (close - ema);
}

await runBars({
  onBatch(state: BarsState, batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar !== undefined) {
      emaStep(Number(bar.c) / 1e5);
      barsSeen += 1;
    }
    if (state.warmingUp) return [];
    if (ema === null || barsSeen < EMA_SPAN) return [];

    const close = state.close(SYMBOL);
    if (close === null) return [];
    const closeNum = Number(close) / 1e5;
    const prev = prevClose;
    prevClose = closeNum;
    const held = state.positions.get(SYMBOL);

    // Drawdown guard: once equity has fallen 6% below its peak, flatten
    // the whole book and stay flat for the rest of the window. On a
    // 4-hour race this caps the damage of a crash leg instead of riding
    // a falling core down; the 25% guardrail is never approached.
    if (peakEquity === null || state.equity > peakEquity) peakEquity = state.equity;
    if (!stopped && state.equity * 10000n <= peakEquity * BigInt(10000 - MAX_DRAWDOWN_BPS)) {
      stopped = true;
    }
    if (stopped) {
      if (held !== undefined && held.qty > 0n) {
        // Selling the whole position empties it, so no minimum applies.
        const sell: SellInput = { side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [sell];
      }
      return [];
    }

    // First tradable bar: put the whole core to work.
    if (!coreIn) {
      if (state.cash >= MIN_NOTIONAL) {
        coreIn = true;
        const buy: BuyInput = { side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [buy];
      }
      return [];
    }

    // No position (a buy was refused, or the window flattened us): reset
    // so the next bar re-enters.
    if (held === undefined || held.qty === 0n) {
      coreIn = false;
      sleeveOut = false;
      sleeveQty = 0n;
      return [];
    }

    if (sleeveOut) {
      outBars += 1;
      const dipLine = ema * (1 - DIP_BPS / 10000);
      if (closeNum < dipLine || outBars >= MAX_OUT_BARS) {
        const want = state.value(SYMBOL, sleeveQty);
        const amount = want < state.cash ? want : state.cash;
        if (amount >= MIN_NOTIONAL) {
          sleeveOut = false;
          outBars = 0;
          const buy: BuyInput = { side: 'buy', symbol: SYMBOL, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS };
          return [buy];
        }
      }
      return [];
    }

    // Sleeve in: sell it on a stretch above the EMA. Second signal
    // filter: the close must also be up on the bar, so a rip the market
    // is already fading does not trigger a sale into weakness.
    if (prev !== null && closeNum > prev && closeNum > ema * (1 + RIP_BPS / 10000)) {
      const qty = (held.qty * BigInt(SLEEVE_BPS)) / 10000n;
      if (qty > 0n && state.value(SYMBOL, qty) >= MIN_NOTIONAL) {
        sleeveOut = true;
        sleeveQty = qty;
        outBars = 0;
        const sell: SellInput = { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [sell];
      }
    }
    return [];
  },
});

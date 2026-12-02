# Drift Rider — a BTC 4-hour scalp bot

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/axeomi1/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/axeomi1/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A BTC scalp bot for make.fun's 4-hour race: 1-minute cbBTC bars, $1,000 paper money. It holds a core long position for the window and scalps a 15% sleeve around a 10-bar EMA (sell sleeve at +10 bps above EMA, buy back at −5 bps below or after 10 bars out), with an up-bar confirmation filter on sleeve sells and a 6% equity drawdown guard that flattens the book. Dev window: net PnL +$9.06, 97 trades, max drawdown 3.45%.

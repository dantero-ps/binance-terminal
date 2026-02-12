# Binance Futures Terminal

A modern, real-time trading terminal interface for Binance Futures, built with Next.js and React. This application provides a comprehensive dashboard for monitoring markets, analyzing price action, and managing trades.

![Binance Futures Terminal Preview](preview/screenshot-1.png)

## Features

- **Real-time Market Data:** Live price updates and ticker information.
- **Interactive Charting:** Advanced candlestick charts powered by Lightweight Charts with multiple timeframes (1m, 3m, 5m, 15m, 1h, 4h, 1d).
- **Order Book:** Real-time view of buy and sell orders with visual depth indicators.
- **Trading Interface:**
  - Leverage adjustment (up to 125x).
  - Quick order entry for Long/Short positions.
  - Take Profit (TP) and Stop Loss (SL) configuration.
- **Position Management:**
  - Track active positions, open orders, and trade history.
  - Monitor PnL (Profit and Loss) in real-time.
- **Responsive Design:** Optimized dark mode interface for efficient trading.

## Tech Stack

- **Framework:** [Next.js](https://nextjs.org) (App Router)
- **UI Library:** [React](https://react.dev)
- **Styling:** [Tailwind CSS](https://tailwindcss.com)
- **State Management:** [Zustand](https://github.com/pmndrs/zustand)
- **Charting:** [Lightweight Charts](https://tradingview.github.io/lightweight-charts/)
- **Icons:** [Lucide React](https://lucide.dev)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

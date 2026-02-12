'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import Sidebar from '@/components/Sidebar';
import { useBinanceWS } from '@/hooks/useBinanceWS';
import { useStore } from '@/store/useStore';

// Dynamic import for Chart because lightweight-charts is client-side only (canvas)
const Chart = dynamic(() => import('@/components/Chart'), { ssr: false });

export default function Home() {
  // Initialize WebSocket connection
  useBinanceWS();
  const { symbol } = useStore();
  const [currentTimeframe, setCurrentTimeframe] = React.useState('1m');

  return (
    <main className="flex h-screen w-screen bg-[#101114] text-white overflow-hidden">
      {/* Chart Area */}
      <div className="flex-1 h-full relative flex flex-col">
        <div className="absolute top-4 left-4 z-10 pointer-events-none">
           <div className="bg-[#1e1e24]/80 backdrop-blur px-4 py-2 rounded border border-[#2B2B43] shadow-lg pointer-events-auto">
             <h1 className="font-bold text-lg text-white">Binance Futures Terminal</h1>
             <div className="text-xs text-gray-400">{symbol} • 1m Timeframe</div>
           </div>
        </div>
        <Chart />
      </div>

      {/* Sidebar (Order Form & Data) */}
      <Sidebar />
    </main>
  );
}

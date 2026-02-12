'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store/useStore';

interface OrderBookLevel {
  price: string;
  qty: string;
}

export default function OrderBook() {
  const { symbol, availableSymbols } = useStore();
  const [bids, setBids] = useState<OrderBookLevel[]>([]);
  const [asks, setAsks] = useState<OrderBookLevel[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  const symbolInfo = availableSymbols.find(s => s.symbol === symbol);
  const pricePrecision = symbolInfo ? symbolInfo.pricePrecision : 2;
  const qtyPrecision = symbolInfo ? symbolInfo.quantityPrecision : 3;

  useEffect(() => {
    if (wsRef.current) wsRef.current.close();

    // Connect to Depth Stream (Top 10 levels, 100ms update speed)
    // <symbol>@depth10@100ms
    const ws = new WebSocket(`wss://fstream.binance.com/ws/${symbol.toLowerCase()}@depth10@100ms`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.e === 'depthUpdate') {
        setBids(data.b.map((x: any) => ({ price: x[0], qty: x[1] })));
        setAsks(data.a.map((x: any) => ({ price: x[0], qty: x[1] })).reverse()); // Asks reversed to show lowest ask at bottom
      }
    };

    return () => {
      ws.close();
    };
  }, [symbol]);

  const totalMaxQty = Math.max(
    ...bids.slice(0, 5).map(b => parseFloat(b.qty)), 
    ...asks.slice(0, 5).map(a => parseFloat(a.qty)),
    0.00000001 // Prevent division by zero
  );

  return (
    <div className="mb-4 bg-[#101114] p-2 rounded border border-[#2B2B43] text-xs font-mono">
      <div className="flex justify-between text-gray-500 mb-1 px-1">
        <span>Price</span>
        <span>Qty</span>
      </div>
      
      {/* Asks (Sellers) - Red - Show lowest 5 */}
      <div className="flex flex-col-reverse"> 
        {asks.slice(0, 5).map((ask, i) => ( 
          <div key={i} className="flex justify-between px-1 relative overflow-hidden">
            <span className="text-[#ef5350] z-10">{parseFloat(ask.price).toFixed(pricePrecision)}</span>
            <span className="text-white z-10">{parseFloat(ask.qty).toFixed(qtyPrecision)}</span>
             <div 
              className="absolute top-0 right-0 h-full bg-[#ef5350]/20" 
              style={{ width: `${(parseFloat(ask.qty) / totalMaxQty) * 100}%` }} 
            />
          </div>
        ))}
      </div>

      <div className="h-px bg-[#2B2B43] my-1 opacity-50"></div>

      {/* Bids (Buyers) - Green - Show top 5 */}
      <div>
        {bids.slice(0, 5).map((bid, i) => (
          <div key={i} className="flex justify-between px-1 relative overflow-hidden">
             <span className="text-[#26a69a] z-10">{parseFloat(bid.price).toFixed(pricePrecision)}</span>
             <span className="text-white z-10">{parseFloat(bid.qty).toFixed(qtyPrecision)}</span>
             <div 
              className="absolute top-0 right-0 h-full bg-[#26a69a]/20" 
              style={{ width: `${(parseFloat(bid.qty) / totalMaxQty) * 100}%` }} 
            />
          </div>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { useStore } from '@/store/useStore';

export const useBinanceWS = () => {
  const { symbol, setCurrentPrice } = useStore();
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.close();
    }

    // Binance Futures WS Endpoint
    const wsUrl = `wss://fstream.binance.com/ws/${symbol.toLowerCase()}@kline_1m`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.e === 'kline') {
        const kline = data.k;
        const closePrice = parseFloat(kline.c);
        setCurrentPrice(closePrice);
        
        // Dispatch custom event for Chart component to consume directly for smooth updates
        // (Store is good for UI, but direct event is better for Chart performance)
        const customEvent = new CustomEvent('kline-update', { detail: kline });
        window.dispatchEvent(customEvent);
      }
    };

    return () => {
      ws.close();
    };
  }, [symbol, setCurrentPrice]);
};

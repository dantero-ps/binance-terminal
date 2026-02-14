import { create } from 'zustand';
import axios from 'axios';

interface Order {
  orderId: number;
  symbol: string;
  price: string;
  origQty: string;
  side: 'BUY' | 'SELL';
  type: string;
  status: string;
  clientOrderId?: string;
}

interface Position {
  symbol: string;
  positionAmt: string;
  entryPrice: string;
  unRealizedProfit: string;
  leverage: string;
  liquidationPrice: string;
}

interface SymbolInfo {
  symbol: string;
  pricePrecision: number;
  quantityPrecision: number;
  tickSize: number;
  stepSize: number;
}

interface CommissionRate {
  symbol: string;
  makerCommissionRate: string; // e.g. "0.000200"
  takerCommissionRate: string; // e.g. "0.000400"
}

interface TradeHistory {
  id: number;
  orderId: number;
  price: string;
  qty: string;
  quoteQty: string;
  realizedPnl: string;
  side: 'BUY' | 'SELL';
  time: number;
  commission: string;
  commissionAsset: string;
}

interface StoreState {
  symbol: string;
  setSymbol: (s: string) => void;
  
  availableSymbols: SymbolInfo[];
  fetchSymbols: () => Promise<void>;

  commissionRate: CommissionRate | null;
  fetchCommissionRate: () => Promise<void>;
  
  currentPrice: number;
  setCurrentPrice: (p: number) => void;

  selectedPrice: number | null;
  setSelectedPrice: (p: number | null) => void;

  orders: Order[];
  fetchOrders: () => Promise<void>;

  history: TradeHistory[];
  fetchHistory: () => Promise<void>;
  
  positions: Position[];
  balance: number;
  leverage: number;
  maxLeverage: number;
  setLeverage: (l: number) => void;
  updateLeverage: (l: number) => Promise<void>;
  fetchLeverage: () => Promise<void>;
  fetchAccount: () => Promise<void>;
}

export const useStore = create<StoreState>((set, get) => ({
  symbol: 'BTCUSDT',
  setSymbol: (symbol) => set({ symbol, orders: [], history: [] }), 

  availableSymbols: [],
  fetchSymbols: async () => {
    try {
      const res = await axios.get('https://fapi.binance.com/fapi/v1/exchangeInfo');
      const symbols = res.data.symbols
        .filter((s: any) => s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT' && s.status === 'TRADING')
        .map((s: any) => {
          const priceFilter = s.filters.find((f: any) => f.filterType === 'PRICE_FILTER');
          const lotSizeFilter = s.filters.find((f: any) => f.filterType === 'LOT_SIZE');
          
          return {
            symbol: s.symbol,
            pricePrecision: s.pricePrecision,
            quantityPrecision: s.quantityPrecision,
            tickSize: priceFilter ? parseFloat(priceFilter.tickSize) : 0,
            stepSize: lotSizeFilter ? parseFloat(lotSizeFilter.stepSize) : 0,
          };
        })
        .sort((a: any, b: any) => a.symbol.localeCompare(b.symbol));
      
      set({ availableSymbols: symbols });
    } catch (e) {
      console.error('Failed to fetch symbols', e);
    }
  },

  commissionRate: null,
  fetchCommissionRate: async () => {
      try {
          const { symbol } = get();
          const res = await axios.get(`/api/commission?symbol=${symbol}`);
          set({ commissionRate: res.data });
      } catch (e) {
          console.error("Failed to fetch commission rate", e);
      }
  },

  currentPrice: 0,
  setCurrentPrice: (price) => set({ currentPrice: price }),

  selectedPrice: null,
  setSelectedPrice: (price) => set({ selectedPrice: price }),

  orders: [],
  fetchOrders: async () => {
    try {
      const { symbol } = get();
      const res = await axios.get(`/api/order?symbol=${symbol}`);
      set({ orders: res.data });
    } catch (e) {
      console.error(e);
    }
  },

  history: [],
  fetchHistory: async () => {
    try {
      const { symbol } = get();
      const res = await axios.get(`/api/history?symbol=${symbol}`);
      set({ history: res.data.sort((a: any, b: any) => b.time - a.time) });
    } catch (e) {
      console.error(e);
    }
  },

  positions: [],
  balance: 0,
  leverage: 20,
  maxLeverage: 125, // Default
  setLeverage: (leverage) => set({ leverage }),
  
  updateLeverage: async (leverage) => {
      try {
          const { symbol } = get();
          await axios.post('/api/leverage', { symbol, leverage });
          set({ leverage });
      } catch (e) {
          console.error("Failed to update leverage", e);
          throw e;
      }
  },

  fetchLeverage: async () => {
      try {
          const { symbol } = get();
          const res = await axios.get(`/api/leverage?symbol=${symbol}`);
          set({ 
              leverage: res.data.leverage,
              maxLeverage: res.data.maxLeverage 
          });
      } catch (e) {
          console.error("Failed to fetch leverage", e);
      }
  },

  fetchAccount: async () => {
    try {
      const { symbol } = get();
      const res = await axios.get('/api/account');
      if (res.data.balance) {
        // Find position for current symbol to get leverage
        const currentPos = res.data.positions.find((p: any) => p.symbol === symbol);
        // If we have a position, use its leverage, otherwise keep default or existing
        // Note: The /account endpoint might not return leverage for flat positions in all modes.
        // But /positionRisk usually does. Let's assume api/account returns positionRisk array.
        
        const lev = currentPos ? parseInt(currentPos.leverage) : get().leverage;

        set({ 
          balance: parseFloat(res.data.balance.walletBalance),
          positions: res.data.positions,
          leverage: lev
        });
      }
    } catch (e) {
      console.error(e);
    }
  }
}));

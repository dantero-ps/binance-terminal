'use client';
import React, { useState, useEffect } from 'react';
import { useStore } from '@/store/useStore';
import axios from 'axios';
import { RefreshCcw, X, TrendingUp, TrendingDown, Search, ChevronDown, Clock, Activity, List } from 'lucide-react';
import OrderBook from './OrderBook';

type InputMode = 'PRICE' | 'ROI' | 'PNL';

import { toast } from 'sonner';

export default function Sidebar() {
    const { 
    symbol, setSymbol, availableSymbols, fetchSymbols,
    currentPrice, balance, leverage, maxLeverage, updateLeverage, fetchLeverage,
    orders, fetchOrders, 
    positions, fetchAccount,
    history, fetchHistory,
    selectedPrice,
    commissionRate // Get commission rate
  } = useStore();

  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  
  // TP/SL States
  const [tpMode, setTpMode] = useState<InputMode>('PRICE');
  const [slMode, setSlMode] = useState<InputMode>('PRICE');
  const [tpValue, setTpValue] = useState('');
  const [slValue, setSlValue] = useState('');

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'POSITIONS' | 'ORDERS' | 'HISTORY'>('POSITIONS');
  
  // Search State
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [sliderValue, setSliderValue] = useState(0);

  const [isLeverageOpen, setIsLeverageOpen] = useState(false);
  const [tempLeverage, setTempLeverage] = useState(leverage);

  // Sync temp leverage when store updates
  useEffect(() => {
      setTempLeverage(leverage);
  }, [leverage]);

  const handleLeverageChange = async () => {
      try {
          await updateLeverage(tempLeverage);
          setIsLeverageOpen(false);
          toast.success('Leverage updated');
      } catch (e: any) {
          const errorMsg = e.response?.data?.error || e.message || 'Failed to update leverage';
          toast.error(errorMsg);
      }
  };

  // Handle Slider Change
  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const percent = parseInt(e.target.value);
    setSliderValue(percent);
    
    if (!price || parseFloat(price) === 0) return;
    
    const p = parseFloat(price);
    // Calculate max margin user can use: balance
    // Margin = (Qty * Price) / Leverage
    // Qty = (Margin * Leverage) / Price
    // We want to use (percent / 100) * balance as margin
    
    const marginToUse = (balance * percent) / 100;
    const calculatedQty = (marginToUse * leverage) / p;
    
    // Apply stepSize to quantity
    const finalQty = roundDownToStep(calculatedQty, stepSize);
    setQty(finalQty.toFixed(qtyPrecision));
  };

  const symbolInfo = availableSymbols.find(s => s.symbol === symbol);
  const pricePrecision = symbolInfo ? symbolInfo.pricePrecision : 2;
  const qtyPrecision = symbolInfo ? symbolInfo.quantityPrecision : 3;
  const tickSize = symbolInfo ? symbolInfo.tickSize : 0;
  const stepSize = symbolInfo ? symbolInfo.stepSize : 0;

  const roundToStep = (value: number, step: number) => {
    if (!step) return value;
    const inverse = 1 / step;
    return Math.round(value * inverse) / inverse;
  };

  const roundDownToStep = (value: number, step: number) => {
    if (!step) return value;
    const inverse = 1 / step;
    return Math.floor(value * inverse) / inverse;
  };

  useEffect(() => {
    fetchSymbols();
    fetchOrders();
    fetchAccount();
    fetchLeverage();
    const interval = setInterval(() => {
        fetchAccount();
        fetchOrders(); // Poll orders too just in case
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  // Fetch data on symbol change
  useEffect(() => {
    fetchOrders();
    fetchLeverage();
    // fetchAccount(); // Account is global but maybe leverage depends on symbol in activePositions logic if we changed it, but fetchLeverage handles it.
  }, [symbol]);

  useEffect(() => {
    if (activeTab === 'HISTORY') fetchHistory();
  }, [activeTab, symbol]);

  // Filter symbols
  const filteredSymbols = availableSymbols.filter(s => 
    s.symbol.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSymbolSelect = (s: string) => {
    setSymbol(s);
    setSearchQuery('');
    setIsSearchOpen(false);
  };

  // Auto-fill price
  useEffect(() => {
    if (currentPrice && !price) setPrice(currentPrice.toString());
  }, [currentPrice]);

  // Update price when chart is clicked
  useEffect(() => {
    if (selectedPrice !== null) {
        setPrice(roundToStep(selectedPrice, tickSize).toFixed(pricePrecision));
    }
  }, [selectedPrice, pricePrecision, tickSize]);

  // Helper to calculate TP/SL Price based on Mode
  const calculateTargetPrice = (mode: InputMode, val: string, side: 'BUY' | 'SELL'): string | undefined => {
    if (!val || !price) return undefined;
    const entryPrice = parseFloat(price);
    const v = parseFloat(val);
    if (isNaN(entryPrice) || isNaN(v)) return undefined;

    if (mode === 'PRICE') return val;

    // ROI Calculation: Target = Entry * (1 + (ROI / 100 / Leverage)) * direction
    // For simplicity here we assume standard ROI (Price Movement %). 
    // Wait, standard ROI in crypto usually means Return on Margin (ROE). 
    // ROE % = (PnL / InitialMargin) * 100.
    // PnL = (Exit - Entry) * Qty * Dir.
    // InitialMargin = (Entry * Qty) / Leverage.
    // So ROE = ((Exit - Entry) * Qty * Dir) / ((Entry * Qty) / Leverage) * 100
    // ROE = ((Exit - Entry) / Entry) * Leverage * 100 * Dir
    // Let's solve for Exit:
    // ROE / (100 * Leverage) = ((Exit - Entry) / Entry) * Dir
    // (ROE / (100 * Lev)) / Dir = (Exit/Entry) - 1
    // Exit/Entry = 1 + (ROE / (100 * Lev) * Dir)
    // Exit = Entry * (1 + (ROE / (100 * Lev) * Dir))
    
    // Direction: Long=1, Short=-1
    const dir = side === 'BUY' ? 1 : -1;

    if (mode === 'ROI') {
       const factor = (v / (100 * leverage)) * dir;
       const target = entryPrice * (1 + factor);
       return roundToStep(target, tickSize).toFixed(pricePrecision);
    }

    // PnL Calculation: PnL = (Exit - Entry) * Qty * Dir
    // Exit - Entry = PnL / (Qty * Dir)
    // Exit = Entry + (PnL / (Qty * Dir))
    if (mode === 'PNL') {
        if (!qty) return undefined;
        const q = parseFloat(qty);
        const target = entryPrice + (v / (q * dir));
        return roundToStep(target, tickSize).toFixed(pricePrecision);
    }

    // If mode is PRICE, we should also ensure it respects tickSize
    if (mode === 'PRICE') {
        const p = parseFloat(val);
        return roundToStep(p, tickSize).toFixed(pricePrecision);
    }

    return undefined;
  };

  const handleOrder = async (side: 'BUY' | 'SELL') => {
    setLoading(true);
    try {
      // Ensure main price and quantity are valid
      const sanitizedPrice = roundToStep(parseFloat(price), tickSize).toFixed(pricePrecision);
      const sanitizedQty = roundDownToStep(parseFloat(qty), stepSize).toFixed(qtyPrecision);

      // Calculate final TP/SL prices using the sanitized price
      const finalTp = calculateTargetPrice(tpMode, tpValue, side); // Note: calculateTargetPrice uses 'price' state, which is fine as long as diff is small, but strictly should use sanitizedPrice. 
      // However, calculateTargetPrice already does roundToStep on the result.
      const finalSl = calculateTargetPrice(slMode, slValue, side);

      // Generate clientOrderId with percent encoded: TT_<percent>_<timestamp>
      const clientOrderId = sliderValue > 0 ? `TT_${sliderValue}_${Date.now()}` : undefined;

      console.log('Placing Order:', { side, price: sanitizedPrice, qty: sanitizedQty, finalTp, finalSl, clientOrderId });

      await axios.post('/api/order', {
        symbol,
        side,
        type: 'LIMIT',
        quantity: sanitizedQty,
        price: sanitizedPrice,
        timeInForce: 'GTC',
        newClientOrderId: clientOrderId,
        tpPrice: finalTp,
        slPrice: finalSl
      });
      await fetchOrders();
      await fetchAccount();
      toast.success('Order Placed Successfully');
    } catch (e: any) {
      toast.error(e.response?.data?.error?.msg || 'Order Failed');
    } finally {
      setLoading(false);
    }
  };

  const cancelOrder = async (orderId: number) => {
    try {
      await axios.delete(`/api/order?symbol=${symbol}&orderId=${orderId}`);
      await fetchOrders();
    } catch (e) {
      console.error(e);
    }
  };

  // --- UI Components ---
  
  const ModeSelector = ({ mode, setMode, label, colorClass }: any) => (
    <div className="flex justify-between items-center mb-1">
        <label className={`text-xs ${colorClass}`}>{label}</label>
        <div className="flex bg-[#101114] rounded text-[10px]">
            {['PRICE', 'ROI', 'PNL'].map(m => (
                <button 
                    key={m}
                    onClick={() => setMode(m)}
                    className={`px-1 py-0.5 rounded ${mode === m ? 'bg-gray-700 text-white' : 'text-gray-500'}`}
                >
                    {m}
                </button>
            ))}
        </div>
    </div>
  );

  return (
    <div className="w-80 h-full bg-[#1e1e24] border-l border-[#2B2B43] flex flex-col overflow-hidden">
      
      {/* 1. Header & Order Book */}
      <div className="p-4 flex-shrink-0">
          <div className="mb-4 relative">
            <div 
              className="flex items-center justify-between cursor-pointer hover:bg-[#2B2B43] p-2 rounded transition-colors"
              onClick={() => setIsSearchOpen(!isSearchOpen)}
            >
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  {symbol} <ChevronDown size={16} className="text-gray-400"/>
                </h2>
                <div className={`text-xl font-mono ${!currentPrice ? 'text-gray-500' : 'text-white'}`}>
                  {currentPrice ? currentPrice.toFixed(pricePrecision) : 'Loading...'}
                </div>
              </div>
            </div>
            {isSearchOpen && (
              <div className="absolute top-full left-0 w-full bg-[#2B2B43] border border-[#101114] rounded shadow-xl z-50 max-h-60 overflow-hidden flex flex-col">
                <div className="p-2 border-b border-[#101114]">
                  <input 
                    autoFocus
                    type="text" 
                    placeholder="Search..." 
                    className="w-full bg-[#101114] rounded p-2 text-sm focus:outline-none text-white"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="overflow-y-auto flex-1">
                  {filteredSymbols.map(s => (
                    <div 
                      key={s.symbol}
                      className="px-4 py-2 hover:bg-[#1e1e24] cursor-pointer text-sm text-gray-300 hover:text-white"
                      onClick={() => handleSymbolSelect(s.symbol)}
                    >
                      {s.symbol}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          
          {/* Order Book Visualization */}
          <OrderBook />
      </div>

      {/* 2. Scrollable Middle Area: Order Form */}
      <div className="px-4 pb-4 overflow-y-auto flex-shrink-0">
          {/* Balance & Leverage */}
          <div className="mb-4 flex gap-2">
             <div className="flex-1 p-2 bg-[#2B2B43] rounded text-sm flex flex-col justify-center">
                <span className="text-gray-400 text-xs">Wallet</span>
                <span className="font-bold text-white">{balance ? balance.toFixed(2) : '0.00'} $</span>
             </div>
             
             <div className="flex-1 p-2 bg-[#2B2B43] rounded text-sm relative">
                <div 
                    className="flex flex-col justify-center cursor-pointer h-full"
                    onClick={() => setIsLeverageOpen(!isLeverageOpen)}
                >
                    <span className="text-gray-400 text-xs">Leverage</span>
                    <span className="font-bold text-white flex items-center justify-between">
                        {leverage}x <ChevronDown size={12}/>
                    </span>
                </div>

                {isLeverageOpen && (
                    <div className="absolute top-full right-0 mt-2 w-48 bg-[#2B2B43] border border-[#101114] rounded p-3 z-50 shadow-xl">
                        <div className="mb-2 text-xs text-gray-300">Adjust Leverage</div>
                        <input 
                            type="range" 
                            min="1" max={maxLeverage} 
                            value={tempLeverage} 
                            onChange={e => setTempLeverage(parseInt(e.target.value))}
                            className="w-full mb-2 accent-[#26a69a]"
                        />
                        <div className="flex gap-2">
                             <input 
                                type="number" 
                                value={tempLeverage}
                                min="1" max={maxLeverage}
                                onChange={e => setTempLeverage(parseInt(e.target.value))}
                                className="w-16 bg-[#101114] rounded p-1 text-center text-xs"
                             />
                             <button 
                                onClick={handleLeverageChange}
                                className="flex-1 bg-[#26a69a] rounded text-xs font-bold"
                             >
                                Set
                             </button>
                        </div>
                    </div>
                )}
             </div>
          </div>
           
          {/* Form */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Price</label>
              <input type="number" value={price} onChange={e => setPrice(e.target.value)} className="w-full bg-[#101114] border border-[#2B2B43] rounded p-2 text-white text-sm focus:border-blue-500 outline-none" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Quantity</label>
              <input type="number" value={qty} onChange={e => setQty(e.target.value)} className="w-full bg-[#101114] border border-[#2B2B43] rounded p-2 text-white text-sm focus:border-blue-500 outline-none" />
              
              {/* Percentage Slider */}
              <div className="mt-2 flex items-center gap-2">
                <input 
                    type="range" 
                    min="0" 
                    max="100" 
                    step="1"
                    value={sliderValue} 
                    onChange={handleSliderChange}
                    className="w-full accent-[#26a69a] h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                />
                <span className="text-xs text-gray-400 w-8 text-right">{sliderValue}%</span>
              </div>
            </div>

            {/* TP/SL */}
            <div className="grid grid-cols-2 gap-2 p-2 bg-[#2B2B43]/30 rounded">
                <div>
                   <ModeSelector mode={tpMode} setMode={setTpMode} label="Take Profit" colorClass="text-[#26a69a]" />
                   <input 
                      type="number" 
                      placeholder={tpMode === 'PRICE' ? 'Price' : tpMode === 'ROI' ? '%' : 'USDT'}
                      value={tpValue} 
                      onChange={e => setTpValue(e.target.value)} 
                      className="w-full bg-[#101114] border border-[#2B2B43] rounded p-2 text-white text-sm focus:border-[#26a69a] outline-none" 
                    />
                </div>
                <div>
                   <ModeSelector mode={slMode} setMode={setSlMode} label="Stop Loss" colorClass="text-[#ef5350]" />
                   <input 
                      type="number" 
                      placeholder={slMode === 'PRICE' ? 'Price' : slMode === 'ROI' ? '%' : 'USDT'}
                      value={slValue} 
                      onChange={e => setSlValue(e.target.value)} 
                      className="w-full bg-[#101114] border border-[#2B2B43] rounded p-2 text-white text-sm focus:border-[#ef5350] outline-none" 
                    />
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-2">
              <button onClick={() => handleOrder('BUY')} disabled={loading} className="bg-[#26a69a] hover:bg-[#2bbbad] text-white py-2 rounded font-bold text-sm flex items-center justify-center gap-1">
                 Long <TrendingUp size={14}/>
              </button>
              <button onClick={() => handleOrder('SELL')} disabled={loading} className="bg-[#ef5350] hover:bg-[#e57373] text-white py-2 rounded font-bold text-sm flex items-center justify-center gap-1">
                 Short <TrendingDown size={14}/>
              </button>
            </div>
          </div>
      </div>

      {/* 3. Bottom Tabs: Data */}
      <div className="flex-1 flex flex-col min-h-0 bg-[#16161a] mt-2 border-t border-[#2B2B43]">
          <div className="flex border-b border-[#2B2B43]">
              <button onClick={() => setActiveTab('POSITIONS')} className={`flex-1 py-2 text-xs font-bold ${activeTab === 'POSITIONS' ? 'text-white bg-[#2B2B43]' : 'text-gray-500 hover:text-gray-300'}`}>
                Positions {positions.length > 0 && <span className="ml-1 text-[10px] bg-[#26a69a] text-white px-1.5 py-0.5 rounded-full">{positions.length}</span>}
              </button>
              <button onClick={() => setActiveTab('ORDERS')} className={`flex-1 py-2 text-xs font-bold ${activeTab === 'ORDERS' ? 'text-white bg-[#2B2B43]' : 'text-gray-500 hover:text-gray-300'}`}>
                Orders {orders.length > 0 && <span className="ml-1 text-[10px] bg-[#f0b90b] text-black px-1.5 py-0.5 rounded-full">{orders.length}</span>}
              </button>
              <button onClick={() => setActiveTab('HISTORY')} className={`flex-1 py-2 text-xs font-bold ${activeTab === 'HISTORY' ? 'text-white bg-[#2B2B43]' : 'text-gray-500 hover:text-gray-300'}`}>History</button>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
              {activeTab === 'POSITIONS' && (
                  <div>
                    {positions.length === 0 ? <div className="text-gray-600 text-xs text-center mt-4">No positions</div> : positions.map((pos, i) => {
                        const posSymbolInfo = availableSymbols.find(s => s.symbol === pos.symbol);
                        const posPricePrecision = posSymbolInfo ? posSymbolInfo.pricePrecision : 2;
                        const liqPrice = parseFloat(pos.liquidationPrice);
                        
                        let pnl = parseFloat(pos.unRealizedProfit);
                        if (pos.symbol === symbol && currentPrice > 0) {
                            const amt = parseFloat(pos.positionAmt);
                            const entry = parseFloat(pos.entryPrice);
                            // User request: Start with exchange PnL, then add price movement
                            // impliedMarkPrice = (unRealizedProfit / amt) + entry
                            // delta = currentPrice - impliedMarkPrice
                            // newPnL = unRealizedProfit + (delta * amt)
                            if (amt !== 0) {
                                const impliedMarkPrice = (pnl / amt) + entry;
                                pnl = pnl + (currentPrice - impliedMarkPrice) * amt;
                            }
                        }

                        return (
                        <div 
                            key={i} 
                            className="bg-[#2B2B43] p-2 rounded mb-2 text-xs cursor-pointer hover:bg-[#3B3B53] transition-colors"
                            onClick={() => setSymbol(pos.symbol)}
                        >
                            <div className="flex justify-between mb-1">
                                <span className={`font-bold ${pos.symbol === symbol ? 'text-[#f0b90b]' : 'text-white'}`}>{pos.symbol}</span>
                                <div>
                                    <span className={`mr-2 ${pnl >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>
                                        {pnl.toFixed(2)} $
                                    </span>
                                    {(() => {
                                        const entry = parseFloat(pos.entryPrice);
                                        const amt = Math.abs(parseFloat(pos.positionAmt));
                                        if (entry && amt && leverage) {
                                            const initialMargin = (entry * amt) / leverage;
                                            const roi = (pnl / initialMargin) * 100;
                                            return (
                                                <span className={roi >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                                                    ({roi.toFixed(2)}%)
                                                </span>
                                            );
                                        }
                                        return null;
                                    })()}
                                </div>
                            </div>
                            <div className="flex justify-between text-gray-400 mb-1">
                                <span>{pos.positionAmt}</span>
                                <span>Entry: {parseFloat(pos.entryPrice).toFixed(posPricePrecision)}</span>
                            </div>
                            {liqPrice > 0 && (
                                <div className="flex justify-between text-gray-500">
                                    <span className="text-[#ef5350]">Liq:</span>
                                    <span className="text-[#ef5350]">{liqPrice.toFixed(posPricePrecision)}</span>
                                </div>
                            )}
                        </div>
                    );})}
                  </div>
              )}

              {activeTab === 'ORDERS' && (
                  <div>
                     {orders.length === 0 ? <div className="text-gray-600 text-xs text-center mt-4">No open orders</div> : orders.map(order => {
                         let pnlInfo = null;
                         const pos = positions.find(p => p.symbol === order.symbol);
                         
                         if (pos && parseFloat(pos.positionAmt) !== 0) {
                             const posAmt = parseFloat(pos.positionAmt);
                             const isLong = posAmt > 0;
                             const isCloseOrder = (isLong && order.side === 'SELL') || (!isLong && order.side === 'BUY');
                             
                             if (isCloseOrder) {
                                 const entryPrice = parseFloat(pos.entryPrice);
                                 const orderPrice = parseFloat(order.price);
                                 const qty = parseFloat(order.origQty);
                                 
                                 const rawPnl = isLong 
                                     ? (orderPrice - entryPrice) * qty 
                                     : (entryPrice - orderPrice) * qty;
                                 
                                 let roi = 0;
                                 if (leverage && entryPrice && qty) {
                                     const initialMargin = (entryPrice * qty) / leverage;
                                     if (initialMargin !== 0) {
                                         roi = (rawPnl / initialMargin) * 100;
                                     }
                                 }
                                 
                                 pnlInfo = (
                                     <div className={`text-[10px] ${rawPnl >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>
                                         {rawPnl >= 0 ? '+' : ''}{rawPnl.toFixed(2)}$ ({roi.toFixed(2)}%)
                                     </div>
                                 );
                             }
                         }

                         return (
                        <div key={order.orderId} className="bg-[#2B2B43] p-2 rounded mb-2 text-xs flex justify-between items-center group">
                             <div>
                                <span className={`font-bold ${order.side === 'BUY' ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>{order.side}</span>
                                <span className="ml-2 text-white">{order.origQty} @ {parseFloat(order.price).toFixed(pricePrecision)}</span>
                                {pnlInfo}
                             </div>
                             <button onClick={() => cancelOrder(order.orderId)} className="text-gray-500 hover:text-red-500"><X size={14}/></button>
                        </div>
                     )})}
                  </div>
              )}

              {activeTab === 'HISTORY' && (
                  <div>
                      {history.filter(t => parseFloat(t.realizedPnl) !== 0).length === 0 ? <div className="text-gray-600 text-xs text-center mt-4">No position history</div> : 
                      history.filter(t => parseFloat(t.realizedPnl) !== 0).map((trade: any) => {
                          const rawPnl = parseFloat(trade.realizedPnl);
                          let netPnl = rawPnl;
                          
                          // 1. Deduct Exit Commission
                          if (trade.commissionAsset === 'USDT') {
                              netPnl -= parseFloat(trade.commission);
                          }

                          const price = parseFloat(trade.price);
                          const qty = parseFloat(trade.qty);
                          // Calculate Entry Price using RAW PnL
                          const entryPrice = trade.side === 'SELL' 
                             ? price - (rawPnl / qty)
                             : price + (rawPnl / qty);
                          
                          // 2. Estimate Entry Commission
                          // We don't have the exact entry trade, but we can estimate.
                          // Most users enter with Limit (Maker) and exit with Market (Taker) or Limit.
                          // We will use the Maker Commission Rate for the entry estimate as a best-effort approximation
                          // to match the Exchange's "Position PnL" view which deducts entry fees.
                          if (commissionRate) {
                              const makerRate = parseFloat(commissionRate.makerCommissionRate || "0.0002");
                              const entryVal = entryPrice * qty;
                              const estEntryFee = entryVal * makerRate;
                              netPnl -= estEntryFee;
                          } else {
                              // Fallback if rate not loaded: 0.02%
                              const estEntryFee = (entryPrice * qty) * 0.0002;
                              netPnl -= estEntryFee;
                          }
                          
                          let roi = 0;
                          if (leverage && entryPrice && qty) {
                              const initialMargin = (entryPrice * qty) / leverage;
                              if (initialMargin !== 0) {
                                  roi = (netPnl / initialMargin) * 100;
                              }
                          }

                          return (
                           <div key={trade.id} className="bg-[#2B2B43]/50 p-2 rounded mb-1 text-xs border-l-2" style={{ borderColor: rawPnl >= 0 ? '#26a69a' : '#ef5350' }}>
                               <div className="flex justify-between mb-1">
                                   <span className={trade.side === 'SELL' ? 'text-[#ef5350]' : 'text-[#26a69a]'}>
                                     {trade.side === 'SELL' ? 'Long Close' : 'Short Close'}
                                   </span>
                                   <span className="text-gray-400">{new Date(trade.time).toLocaleTimeString()}</span>
                               </div>
                               <div className="flex justify-between text-gray-300 mb-1">
                                   <span>Qty: {trade.qty}</span>
                                   <span>Entry: {entryPrice.toFixed(pricePrecision)}</span>
                               </div>
                               <div className="flex justify-between text-white">
                                   <span>Exit: {price.toFixed(pricePrecision)}</span>
                                   <span className={netPnl >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                                     {netPnl.toFixed(2)}$ ({roi.toFixed(2)}%)
                                   </span>
                               </div>
                           </div>
                          );
                      })}
                  </div>
              )}
          </div>
      </div>
    </div>
  );
}

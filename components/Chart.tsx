'use client';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, CandlestickSeries, ColorType, IChartApi, ISeriesApi, CrosshairMode, LineStyle, Time } from 'lightweight-charts';
import { useStore } from '@/store/useStore';
import axios from 'axios';
import { X, Loader2, MousePointerClick, CheckCircle2, Target } from 'lucide-react';
import { toast } from 'sonner';

interface ChartProps {
  onTimeframeChange?: (timeframe: string) => void;
}

export default function Chart({ onTimeframeChange }: ChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const { symbol, orders, fetchOrders, positions, fetchAccount, availableSymbols, balance, leverage, setSelectedPrice, commissionRate, fetchCommissionRate } = useStore();
  
  const symbolInfo = availableSymbols.find(s => s.symbol === symbol);
  const pricePrecision = symbolInfo ? symbolInfo.pricePrecision : 2;
  const qtyPrecision = symbolInfo ? symbolInfo.quantityPrecision : 3;
  const tickSize = symbolInfo ? symbolInfo.tickSize : 0;
  const stepSize = symbolInfo ? symbolInfo.stepSize : 0;

  const [isDragging, setIsDragging] = useState<number | null>(null); // orderId
  const isDraggingRef = useRef<number | null>(null); 
  // New State: Processing Drag ID to freeze the visual line
  const processingDragRef = useRef<number | null>(null);

  const potentialDragRef = useRef<{ orderId: number, startY: number } | null>(null); // New Ref for drag threshold
  const currentCursorPrice = useRef<number>(0);
  const orderLinesMap = useRef<Map<number, any>>(new Map());
  const positionLinesMap = useRef<Map<string, any>>(new Map()); // Key: 'LONG' | 'SHORT'

  // --- Context Menu & Order Modal States ---
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; price: number } | null>(null);
  const [orderModal, setOrderModal] = useState<{ 
      visible: boolean; 
      side: 'BUY' | 'SELL'; 
      price: number;
      mode: 'NEW' | 'CLOSE';
      size?: number; // For CLOSE mode (total position size)
  } | null>(null);
  const [sliderValue, setSliderValue] = useState(0);
  
  // Overlay Items State
  // We keep the DATA in state, but we will update positions directly via refs for performance
    const [overlaysData, setOverlaysData] = useState<Array<{
    id: string | number;
    type: 'ORDER' | 'POSITION';
    price: number;
    text: string;
    side: 'BUY' | 'SELL' | 'LONG' | 'SHORT';
    pnl?: string;
    roi?: string;
  }>>([]);
  
  const overlayRefs = useRef<Map<string | number, HTMLDivElement>>(new Map());

  // Loading state for actions
  const [processingId, setProcessingId] = useState<string | number | null>(null);
  
  // Timeframe state
  const [selectedTimeframe, setSelectedTimeframe] = useState('1m');
  
  // Price comparison state
  const [priceComparison, setPriceComparison] = useState<{
    startPrice: number;
    currentPrice: number;
    startX: number;
    startY: number;
    mouseX: number;
    mouseY: number;
  } | null>(null);
  const priceComparisonRef = useRef<typeof priceComparison>(null);
  
  // Track Shift key state
  const [isShiftPressed, setIsShiftPressed] = useState(false);
  const isShiftPressedRef = useRef(false);
  
  // Live price for real-time PnL calculation
  const [livePrice, setLivePrice] = useState<number>(0);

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

  // Close context menu on click elsewhere
  useEffect(() => {
    const handleClick = () => setContextMenu(null);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  // Track Shift key for price comparison and ESC to cancel drag
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        console.log('Shift pressed');
        setIsShiftPressed(true);
        isShiftPressedRef.current = true;
      }
      // Cancel drag on ESC
      if (e.key === 'Escape') {
        console.log('ESC pressed, checking drag state:', isDraggingRef.current, potentialDragRef.current);
        if (isDraggingRef.current !== null || potentialDragRef.current !== null) {
          console.log('Drag cancelled with ESC');
          // Reset drag state
          isDraggingRef.current = null;
          potentialDragRef.current = null;
          processingDragRef.current = null;
          setIsDragging(null);
          
          // Re-enable chart scroll
          if (chartRef.current) {
            chartRef.current.applyOptions({
              handleScroll: true,
              handleScale: true,
            });
          }
          
          // Refresh orders to revert visual changes
          fetchOrders();
          toast.info('Drag cancelled');
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        console.log('Shift released');
        setIsShiftPressed(false);
        isShiftPressedRef.current = false;
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [fetchOrders]);

  // Fetch commission rate when symbol changes
  useEffect(() => {
    fetchCommissionRate();
  }, [symbol, fetchCommissionRate]);

  // Update Overlay Positions Helper (Direct DOM Manipulation) with Collision Detection
  const updateOverlayPositions = useCallback(() => {
    if (!seriesRef.current || !chartRef.current || !chartContainerRef.current) return;
    
    const height = chartContainerRef.current.clientHeight || 0;
    const items: { id: string | number, y: number, el: HTMLDivElement }[] = [];

    // 1. Calculate ideal Y positions
    overlayRefs.current.forEach((el, id) => {
        // Find the data for this ID to get the price
        const price = parseFloat(el.dataset.price || "0");
        
        // Check if chart is disposed
        if (!seriesRef.current) return;

        const y = seriesRef.current.priceToCoordinate(price);
        
        if (y !== null && y >= -50 && y <= height + 50) {
             items.push({ id, y, el });
        } else {
            el.style.display = 'none';
        }
    });

    // 2. Sort items by Y position
    items.sort((a, b) => a.y - b.y);

    // 3. Resolve Collisions
    const MIN_DIST = 28; // Height + margin

    for (let i = 1; i < items.length; i++) {
        const prev = items[i - 1];
        const curr = items[i];
        
        if (curr.y - prev.y < MIN_DIST) {
            // Overlap detected: Push the current item down
            curr.y = prev.y + MIN_DIST;
        }
    }

    // 4. Apply positions
    items.forEach(item => {
        item.el.style.display = 'flex';
        item.el.style.top = `${item.y - 12}px`; // Center vertically (assuming ~24px height)
    });
  }, []); 

  const handleCancelOrder = async (e: React.MouseEvent, orderId: number) => {
    e.stopPropagation();
    setProcessingId(orderId);
    try {
        await axios.delete(`/api/order?symbol=${symbol}&orderId=${orderId}`);
        await fetchOrders();
        toast.success('Order Cancelled');
    } catch (error) {
        toast.error('Failed to cancel order');
    } finally {
        setProcessingId(null);
    }
  };

  const handleClosePosition = async (e: React.MouseEvent, pos: any) => {
    e.stopPropagation();
    const side = parseFloat(pos.positionAmt) > 0 ? 'LONG' : 'SHORT';
    setProcessingId(side);
    
    try {
        // Market Close
        await axios.post('/api/order', {
            symbol: symbol,
            side: side === 'LONG' ? 'SELL' : 'BUY',
            type: 'MARKET',
            quantity: Math.abs(parseFloat(pos.positionAmt)),
            reduceOnly: 'true'
        });
        await fetchAccount(); // Refresh positions
        await fetchOrders();
        toast.success('Position Closed');
    } catch (error) {
        toast.error('Failed to close position');
    } finally {
        setProcessingId(null);
    }
  };


  // 1. Initialize Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;
    
    let isDisposed = false;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#101114' },
        textColor: '#D9D9D9',
      },
      grid: {
        vertLines: { color: '#2B2B43' },
        horzLines: { color: '#2B2B43' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      timeScale: {
        borderColor: '#2B2B43',
        timeVisible: true,
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
      priceFormat: {
        type: 'price',
        precision: 5,
        minMove: 0.00001,
      },
    });

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;

    // Load History
    const fetchHistory = async (timeframe = selectedTimeframe) => {
      try {
        const res = await axios.get(`https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=${timeframe}&limit=1000`);
        // Check if chart is still valid before setting data
        if (isDisposed || !chartRef.current || !seriesRef.current) return;
        
        const data = res.data.map((d: any) => ({
          time: (d[0] / 1000) as Time,
          open: parseFloat(d[1]),
          high: parseFloat(d[2]),
          low: parseFloat(d[3]),
          close: parseFloat(d[4]),
        }));
        candlestickSeries.setData(data);
        if (data.length > 0) {
          setLivePrice(data[data.length - 1].close);
        }
      } catch (e) {
        console.error("Failed to load history", e);
      }
    };

    fetchHistory();

    // Resize observer
    const handleResize = () => {
      if (!chartContainerRef.current || !chart) return;
      try {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth || 0 });
        updateOverlayPositions();
      } catch (e) {
        // Chart likely disposed
      }
    };
    window.addEventListener('resize', handleResize);

    // Update Overlays on Chart Move/Zoom
    const timeScale = chart.timeScale();
    const handleVisibleRangeChange = () => {
        // Sync immediately without RAF to prevent frame lag
        updateOverlayPositions();
    };

    timeScale.subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
    timeScale.subscribeVisibleTimeRangeChange(handleVisibleRangeChange);
    
    // Also subscribe to crosshair move to keep them synced if needed (though range change is usually enough)
    // chart.subscribeCrosshairMove(handleVisibleRangeChange);

    // Crosshair move for tracking cursor price
    chart.subscribeCrosshairMove((param) => {
      if (isDisposed || !chartRef.current || !param.point || !seriesRef.current) return;
      
      const price = seriesRef.current.coordinateToPrice(param.point.y);
        
      // Handle Drag Threshold Logic
      if (potentialDragRef.current && param.point) {
        const diff = Math.abs(param.point.y - potentialDragRef.current.startY);
        if (diff > 5) { // 5px threshold to confirm drag
          // CONFIRM DRAG
          const orderId = potentialDragRef.current.orderId;
          setIsDragging(orderId);
          isDraggingRef.current = orderId;
          potentialDragRef.current = null; // Clear potential, now confirmed

          // Cancel price comparison mode
          priceComparisonRef.current = null;
          setPriceComparison(null);

          // Disable chart scroll
          chartRef.current?.applyOptions({
            handleScroll: false,
            handleScale: false,
          });
        }
      }

      if (price) {
        currentCursorPrice.current = price;
        
        // Update price comparison tooltip
        if (priceComparisonRef.current && chartRef.current) {
          const updatedComparison = {
            ...priceComparisonRef.current,
            currentPrice: price,
            mouseX: param.point.x,
            mouseY: param.point.y
          };
          priceComparisonRef.current = updatedComparison;
          setPriceComparison(updatedComparison);
        }
        
        // If dragging, update the line visually
        // BUT: If we are "Processing" a drop (waiting for API), DO NOT move the line.
        if (isDraggingRef.current !== null && processingDragRef.current === null) {
          const line = orderLinesMap.current.get(isDraggingRef.current);
          if (line) {
            // User requested no snapping during drag for smoother experience
            // We will only snap on drop (MouseUp)
            line.applyOptions({ price: price });
            line.applyOptions({ title: `Drag: ${price.toFixed(pricePrecision)}` });
          }
        }
      }
    });

    // Handle Chart Click to set price in input
    chart.subscribeClick((param) => {
        console.log('Chart click', { isShiftPressed: isShiftPressedRef.current, param });
        if (isDisposed || !chartRef.current || !param.point || !seriesRef.current) return;
        
        const price = seriesRef.current.coordinateToPrice(param.point.y);
        if (price) {
            // If shift is pressed, clicking sets the start price
            if (isShiftPressedRef.current) {
                console.log('Setting price comparison', price);
                const newComparison = {
                    startPrice: price,
                    currentPrice: price,
                    startX: param.point.x,
                    startY: param.point.y,
                    mouseX: param.point.x,
                    mouseY: param.point.y
                };
                priceComparisonRef.current = newComparison;
                setPriceComparison(newComparison);
            } else {
                if (priceComparisonRef.current) {
                    priceComparisonRef.current = null;
                    setPriceComparison(null);
                    return;
                }
                // Ensure we don't accidentally set price if we just finished dragging
                if (!isDraggingRef.current && !potentialDragRef.current) {
                     setSelectedPrice(price);
                }
            }
        }
    });

    return () => {
      isDisposed = true;
      window.removeEventListener('resize', handleResize);
      // Clear price comparison before disposing chart
      priceComparisonRef.current = null;
      setPriceComparison(null);
      chartRef.current = null;
      seriesRef.current = null;
      chart.remove();
    };
  }, [symbol, tickSize, updateOverlayPositions, selectedTimeframe]); // Re-create if symbol, tickSize or timeframe changes

  // 2. Listen for Live Updates (Moved inside main effect or separate but careful)
  // Actually, keeping it separate is fine but we need to ensure chartRef is valid
  // Let's just merge the listener logic into the main effect above for cleaner cleanup.
  // ... Wait, the kline-update listener was in a separate useEffect in previous code.
  // I should remove the separate useEffect for kline-update if I merge it, 
  // or keep it separate but check refs.
  
  // Let's fix the separate useEffect for live updates to be safe
  useEffect(() => {
    const handleUpdate = (e: CustomEvent) => {
      if (seriesRef.current && chartRef.current) { // Check chartRef too
        const k = e.detail;
        const closePrice = parseFloat(k.c);
        
        // Update live price for real-time PnL calculation
        setLivePrice(closePrice);
        
        try {
            seriesRef.current.update({
            time: (k.t / 1000) as Time,
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: closePrice,
            });
        } catch(e) {
            // ignore if disposed
        }
      }
    };
    
    window.addEventListener('kline-update' as any, handleUpdate as any);
    return () => window.removeEventListener('kline-update' as any, handleUpdate as any);
  }, []);

  // Sync Overlay Data (React State)
  useEffect(() => {
    const newOverlaysData: any[] = [];
    const currentPos = positions.find(p => p.symbol === symbol);
    
    // 1. Orders
    orders.forEach(order => {
        let pnl: string | undefined = undefined;
        let roi: string | undefined = undefined;

        // Calculate estimated PnL if this is a closing order for the current position
        if (currentPos && parseFloat(currentPos.positionAmt) !== 0) {
            const posAmt = parseFloat(currentPos.positionAmt);
            const isLong = posAmt > 0;
            // Check if order side is opposite to position side
            // LONG position -> SELL order closes it
            // SHORT position -> BUY order closes it
            const isCloseOrder = (isLong && order.side === 'SELL') || (!isLong && order.side === 'BUY');
            
            if (isCloseOrder) {
                const entryPrice = parseFloat(currentPos.entryPrice);
                const orderPrice = parseFloat(order.price);
                const qty = parseFloat(order.origQty);
                
                const rawPnl = isLong 
                    ? (orderPrice - entryPrice) * qty 
                    : (entryPrice - orderPrice) * qty;
                
                pnl = rawPnl.toFixed(2);

                if (leverage) {
                    const initialMargin = (entryPrice * qty) / leverage;
                    if (initialMargin !== 0) {
                        roi = ((rawPnl / initialMargin) * 100).toFixed(2);
                    }
                }
            }
        }

        newOverlaysData.push({
            id: order.orderId,
            type: 'ORDER',
            price: parseFloat(order.price),
            text: `${order.side} ${order.origQty}`,
            side: order.side,
            pnl: pnl,
            roi: roi,
        });
    });

    // 2. Positions
    positions.filter(p => p.symbol === symbol).forEach(pos => {
        const side = parseFloat(pos.positionAmt) > 0 ? 'LONG' : 'SHORT';
        const posAmt = parseFloat(pos.positionAmt);
        const entryPrice = parseFloat(pos.entryPrice);
        
        let pnl: number;
        const uPnL = parseFloat(pos.unRealizedProfit);

        if (livePrice > 0 && posAmt !== 0) {
             // Real-time calculation using Exchange PnL as base
             // impliedMarkPrice = (unRealizedProfit / amt) + entry
             // newPnL = unRealizedProfit + (livePrice - impliedMarkPrice) * amt
             const impliedMarkPrice = (uPnL / posAmt) + entryPrice;
             pnl = uPnL + (livePrice - impliedMarkPrice) * posAmt;
        } else {
            pnl = uPnL;
        }

        let roi = 0;
        if (entryPrice && posAmt && leverage) {
             const initialMargin = (entryPrice * Math.abs(posAmt)) / leverage;
             if (initialMargin !== 0) {
                 roi = (pnl / initialMargin) * 100;
             }
        }
        
        newOverlaysData.push({
            id: side, 
            type: 'POSITION',
            price: entryPrice,
            text: `${side} ${Math.abs(posAmt)}`,
            side: side === 'LONG' ? 'BUY' : 'SELL',
            pnl: pnl.toFixed(2),
            roi: roi.toFixed(2)
        });
    });

    setOverlaysData(newOverlaysData);
    
    // Trigger position update immediately after data change
    // Using setTimeout(0) to ensure the DOM elements are rendered by React before we try to style them
    setTimeout(updateOverlayPositions, 0);

  }, [orders, positions, symbol, updateOverlayPositions, livePrice, commissionRate, leverage]);


  // 3. Render Orders and Positions as Lines
  useEffect(() => {
    if (!seriesRef.current || !chartRef.current) return;

    // --- ORDERS ---
    // Clear old lines
    orderLinesMap.current.forEach((line, orderId) => {
      // Don't remove the line being dragged
      if (isDraggingRef.current !== orderId) {
        seriesRef.current?.removePriceLine(line);
      }
    });
    
    // Clear map except for dragged order
    const draggedLine = isDraggingRef.current ? orderLinesMap.current.get(isDraggingRef.current) : null;
    orderLinesMap.current.clear();
    if (draggedLine && isDraggingRef.current) {
      orderLinesMap.current.set(isDraggingRef.current, draggedLine);
    }

    // Add new lines
    orders.forEach((order) => {
      // Skip if this order is being dragged (keep existing line)
      if (isDraggingRef.current === order.orderId) {
        return;
      }
      
      const color = order.side === 'BUY' ? '#26a69a' : '#ef5350';
      const line = seriesRef.current?.createPriceLine({
        price: parseFloat(order.price),
        color: color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '', // We use overlay for title now to keep it clean, or keep simple title
      });
      orderLinesMap.current.set(order.orderId, line);
    });

    // --- POSITIONS ---
    positionLinesMap.current.forEach((line) => {
        seriesRef.current?.removePriceLine(line);
    });
    positionLinesMap.current.clear();

    positions.filter(p => p.symbol === symbol).forEach(pos => {
        const color = parseFloat(pos.positionAmt) > 0 ? '#26a69a' : '#ef5350';
        const line = seriesRef.current?.createPriceLine({
            price: parseFloat(pos.entryPrice),
            color: color,
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: '',
        });
        const side = parseFloat(pos.positionAmt) > 0 ? 'LONG' : 'SHORT';
        positionLinesMap.current.set(side, line);
    });

  }, [orders, positions, symbol]);


  // 4. Drag Interactions
  const handleMouseDown = (e: React.MouseEvent) => {
    // If clicking on a button or overlay, don't trigger chart drag logic
    // (This is partly handled by stopPropagation on buttons, but good to be safe)
    
    // We need the Y coordinate relative to the chart container
    if (!chartContainerRef.current || !seriesRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const mouseY = e.clientY - rect.top;

    // Find if cursor is close to any order line
    // Use Pixel-based detection instead of Price % for precision
    const hitOrder = orders.find(o => {
      const p = parseFloat(o.price);
      const lineY = seriesRef.current!.priceToCoordinate(p);
      
      if (lineY === null) return false;
      
      // Check if mouse is within 12 pixels of the line (Increased from 6px for easier grabbing)
      const diff = Math.abs(lineY - mouseY);
      return diff <= 12; 
    });

    if (hitOrder) {
      if (hitOrder.type !== 'LIMIT') {
          // toast.error("Only LIMIT orders can be dragged"); 
          // Silently ignore or show toast? Silent is better for UX if they just click around.
          // But if they try to drag, maybe tell them?
          // Let's just ignore dragging for now.
          return;
      }

      // START POTENTIAL DRAG
      // Do not set isDragging yet. Wait for movement.
      potentialDragRef.current = {
        orderId: hitOrder.orderId,
        startY: mouseY
      };
    }
  };

  const handleMouseUp = async () => {
    // If we were just checking for a potential drag but didn't move enough, cancel it.
    if (potentialDragRef.current) {
        potentialDragRef.current = null;
        return; 
    }

    if (isDraggingRef.current !== null) {
      const newPrice = currentCursorPrice.current;
      const order = orders.find(o => o.orderId === isDraggingRef.current);
      
      if (order) {
        // Optimistic update done visually, now actual API call
        const sanitizedPrice = roundToStep(newPrice, tickSize);
        console.log(`Updating order ${order.orderId} to ${sanitizedPrice.toFixed(pricePrecision)}`);
        
        // FREEZE VISUAL
        processingDragRef.current = order.orderId; // Lock the line update logic
        
        // Update the line one last time to the exact drop point to be sure
        const line = orderLinesMap.current.get(order.orderId);
        if (line) {
             line.applyOptions({ price: sanitizedPrice, title: `Updating...` });
        }

        // Parse percent from clientOrderId (format: TT_<percent>_<timestamp>)
        // Only recalculate if no open position exists for this symbol
        let newQuantity = order.origQty;
        const hasOpenPosition = positions.some(p => p.symbol === order.symbol && parseFloat(p.positionAmt) !== 0);
        
        if (!hasOpenPosition && order.clientOrderId && order.clientOrderId.startsWith('TT_')) {
            const parts = order.clientOrderId.split('_');
            if (parts.length >= 2) {
                const percent = parseFloat(parts[1]);
                if (!isNaN(percent) && percent > 0) {
                    // Recalculate quantity based on percent and new price
                    const margin = (balance * percent) / 100;
                    const rawQty = (margin * leverage) / sanitizedPrice;
                    const recalculatedQty = roundDownToStep(rawQty, stepSize);
                    if (recalculatedQty > 0) {
                        newQuantity = recalculatedQty.toFixed(qtyPrecision);
                        console.log(`Recalculated qty from ${percent}%: ${newQuantity}`);
                    }
                }
            }
        }

        try {
            const side = order.side; // Get side from original order object
            await axios.put('/api/order', {
                symbol: order.symbol,
                orderId: order.orderId,
                side: side, // Explicitly include side again if required by API wrapper validation
                quantity: newQuantity,
                price: sanitizedPrice.toFixed(pricePrecision)
            });
            await fetchOrders(); // Refresh
            toast.success('Order Modified');
        } catch(e) {
            console.error("Update failed", e);
            toast.error("Order update failed");
            fetchOrders(); // Revert visual
        } finally {
            processingDragRef.current = null; // Release lock
            setIsDragging(null);
            isDraggingRef.current = null;
            // Re-enable chart scroll
            chartRef.current?.applyOptions({
                handleScroll: true,
                handleScale: true,
            });
            setTimeout(updateOverlayPositions, 0);
        }
      } else {
        // No order found (shouldn't happen), reset safely
        setIsDragging(null);
        isDraggingRef.current = null;
        chartRef.current?.applyOptions({
            handleScroll: true,
            handleScale: true,
        });
      }

    }
  };

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    
    console.log('Right click, checking drag state:', isDraggingRef.current, potentialDragRef.current);
    
    // Cancel drag on right click
    if (isDraggingRef.current !== null || potentialDragRef.current !== null) {
      console.log('Drag cancelled with right click');
      // Reset drag state
      isDraggingRef.current = null;
      potentialDragRef.current = null;
      processingDragRef.current = null;
      setIsDragging(null);
      
      // Re-enable chart scroll
      if (chartRef.current) {
        chartRef.current.applyOptions({
          handleScroll: true,
          handleScale: true,
        });
      }
      
      // Refresh orders to revert visual changes
      fetchOrders();
      toast.info('Drag cancelled');
      return;
    }
    
    if (!chartContainerRef.current || !seriesRef.current) return;

    // Calculate price from Y coordinate
    // We need to use the API correctly. 
    // coordinateToPrice requires the coordinate relative to the series.
    const rect = chartContainerRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top;
    
    const price = seriesRef.current.coordinateToPrice(y);
    
    if (price) {
        const snappedPrice = roundToStep(price, tickSize);
        setContextMenu({
            x: e.clientX,
            y: e.clientY,
            price: snappedPrice
        });
    }
  }, [fetchOrders, tickSize]);

  const openOrderModal = (params: { side: 'BUY' | 'SELL', price: number, mode?: 'NEW' | 'CLOSE', size?: number }) => {
    setOrderModal({
        visible: true,
        side: params.side,
        price: params.price,
        mode: params.mode || 'NEW',
        size: params.size
    });
    setContextMenu(null);
    setSliderValue(0); // Reset slider
  };

  const handleTimeframeChange = (timeframe: string) => {
    setSelectedTimeframe(timeframe);
    onTimeframeChange?.(timeframe); // Notify parent component
    // Chart will be re-created with new timeframe due to dependency change
  };

  const handleQuickOrder = async (percent: number) => {
    if (!orderModal) return;
    
    let finalQty = 0;

    if (orderModal.mode === 'CLOSE' && orderModal.size) {
        // Calculate Qty based on Position Size
        const rawQty = (orderModal.size * percent) / 100;
        finalQty = roundDownToStep(rawQty, stepSize);
    } else {
        // Calculate Qty based on Balance (NEW)
        // Margin = Balance * Percent
        // Qty = (Margin * Leverage) / Price
        const margin = (balance * percent) / 100;
        const rawQty = (margin * leverage) / orderModal.price;
        finalQty = roundDownToStep(rawQty, stepSize);
    }

    if (finalQty <= 0) {
        toast.error('Quantity too small');
        return;
    }

    // Generate clientOrderId with percent encoded: TT_<percent>_<timestamp>
    const clientOrderId = `TT_${percent}_${Date.now()}`;

    // Determine Order Type (Limit vs Stop)
    let orderType = 'LIMIT';
    let orderPrice: string | undefined = orderModal.price.toFixed(pricePrecision);
    let stopPrice: string | undefined = undefined;

    // Check for Stop condition on CLOSE orders to prevent immediate market fill
    if (orderModal.mode === 'CLOSE' && livePrice > 0) {
       const isSell = orderModal.side === 'SELL'; // Closing Long
       const isBuy = orderModal.side === 'BUY';   // Closing Short
       
       // SELL below market -> Stop Loss
       if (isSell && orderModal.price < livePrice) {
           orderType = 'STOP_MARKET';
           stopPrice = orderPrice;
           orderPrice = undefined;
       }
       // BUY above market -> Stop Loss
       else if (isBuy && orderModal.price > livePrice) {
           orderType = 'STOP_MARKET';
           stopPrice = orderPrice;
           orderPrice = undefined;
       }
    }

    try {
        toast.loading('Placing Order...', { id: 'quick-order' });
        
        const payload: any = {
            symbol,
            side: orderModal.side,
            type: orderType,
            quantity: finalQty.toFixed(qtyPrecision),
            timeInForce: 'GTC',
            newClientOrderId: clientOrderId,
            reduceOnly: orderModal.mode === 'CLOSE' ? 'true' : undefined
        };

        if (orderPrice) payload.price = orderPrice;
        if (stopPrice) payload.stopPrice = stopPrice;

        await axios.post('/api/order', payload);

        await fetchOrders();
        await fetchAccount();
        toast.success('Order Placed', { id: 'quick-order' });
        setOrderModal(null);
    } catch (e: any) {
        toast.error(e.response?.data?.error?.msg || 'Order Failed', { id: 'quick-order' });
    }
  };

  return (
    <div 
      className="relative w-full h-full group select-none"
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onContextMenu={handleContextMenu}
    >
      {/* Timeframe Buttons */}
      <div className="absolute top-4 right-20 z-40 flex gap-1">
        {['1m', '3m', '5m', '15m', '1h', '4h', '1d'].map((timeframe) => (
          <button
            key={timeframe}
            onClick={() => handleTimeframeChange(timeframe)}
            className={`px-2 py-1 text-xs font-medium rounded transition-colors border ${
              selectedTimeframe === timeframe
                ? 'bg-[#26a69a] text-white border-[#26a69a]'
                : 'bg-[#1e1e24] text-gray-400 border-[#2B2B43] hover:bg-[#2B2B43] hover:text-white'
            }`}
          >
            {timeframe}
          </button>
        ))}
      </div>

      <div ref={chartContainerRef} className="w-full h-full" />
      
      {/* Context Menu */}
      {contextMenu && (
        <div 
            className="fixed z-50 bg-[#1e1e24] border border-[#2B2B43] rounded shadow-xl py-1 w-48 overflow-hidden"
            style={{ top: contextMenu.y, left: contextMenu.x }}
        >
            <div className="px-3 py-1 text-xs text-gray-500 border-b border-[#2B2B43] mb-1">
                Limit @ {contextMenu.price.toFixed(pricePrecision)}
            </div>
            <button 
                onClick={() => openOrderModal({ side: 'BUY', price: contextMenu.price })}
                className="w-full text-left px-3 py-2 text-sm text-[#26a69a] hover:bg-[#2B2B43] flex items-center gap-2"
            >
                <MousePointerClick size={14} /> Limit Long
            </button>
            <button 
                onClick={() => openOrderModal({ side: 'SELL', price: contextMenu.price })}
                className="w-full text-left px-3 py-2 text-sm text-[#ef5350] hover:bg-[#2B2B43] flex items-center gap-2"
            >
                <MousePointerClick size={14} /> Limit Short
            </button>

            {positions.find(p => p.symbol === symbol) && (
                <>
                    <div className="border-t border-[#2B2B43] my-1"></div>
                    <button 
                        onClick={() => {
                            const pos = positions.find(p => p.symbol === symbol);
                            if (pos) {
                                const side = parseFloat(pos.positionAmt) > 0 ? 'SELL' : 'BUY';
                                openOrderModal({ 
                                    side, 
                                    price: contextMenu.price,
                                    mode: 'CLOSE',
                                    size: Math.abs(parseFloat(pos.positionAmt))
                                });
                            }
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-yellow-500 hover:bg-[#2B2B43] flex items-center gap-2"
                    >
                        <Target size={14} /> Limit Close
                    </button>
                    <button 
                        onClick={(e) => {
                             const pos = positions.find(p => p.symbol === symbol);
                             if (pos) handleClosePosition(e, pos);
                             setContextMenu(null);
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-[#ef5350] hover:bg-[#2B2B43] flex items-center gap-2"
                    >
                        <X size={14} /> Market Close
                    </button>
                </>
            )}
        </div>
      )}

      {/* Order Size Modal */}
      {orderModal && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onMouseDown={(e) => e.stopPropagation()}>
            <div className="bg-[#1e1e24] border border-[#2B2B43] rounded-lg shadow-2xl w-72 p-4 animate-in fade-in zoom-in duration-200">
                <div className="flex justify-between items-center mb-4">
                    <h3 className={`font-bold ${orderModal.side === 'BUY' ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>
                        {orderModal.mode === 'CLOSE' ? 'Close ' : ''}{orderModal.side === 'BUY' ? 'Long' : 'Short'}
                    </h3>
                    <button onClick={() => setOrderModal(null)} className="text-gray-500 hover:text-white"><X size={16}/></button>
                </div>

                <div className="mb-4">
                    <label className="text-xs text-gray-500 mb-1 block">Price</label>
                    <input 
                        type="number"
                        step={tickSize}
                        value={orderModal.price}
                        onChange={(e) => setOrderModal({...orderModal, price: parseFloat(e.target.value)})}
                        className="w-full bg-[#101114] border border-[#2B2B43] rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-[#26a69a] mb-4"
                    />
                </div>
                
                <div className="mb-4">
                    <div className="flex justify-between text-xs text-gray-400 mb-2">
                        <span>{orderModal.mode === 'CLOSE' ? 'Close Size' : 'Size'}</span>
                        <span>{sliderValue}%</span>
                    </div>
                    <input 
                        type="range" 
                        min="1" max="100" 
                        value={sliderValue} 
                        onChange={(e) => setSliderValue(parseInt(e.target.value))}
                        className="w-full accent-[#26a69a] h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer mb-4"
                    />
                    
                    <div className="grid grid-cols-4 gap-2 mb-4">
                        {[25, 50, 75, 100].map(pct => (
                            <button 
                                key={pct}
                                onClick={() => handleQuickOrder(pct)}
                                className="bg-[#2B2B43] hover:bg-[#38384f] text-xs text-white py-1.5 rounded transition-colors"
                            >
                                {pct}%
                            </button>
                        ))}
                    </div>

                    <button 
                        onClick={() => handleQuickOrder(sliderValue)}
                        disabled={sliderValue === 0}
                        className={`w-full py-2 rounded font-bold text-sm flex items-center justify-center gap-2
                            ${orderModal.side === 'BUY' ? 'bg-[#26a69a] hover:bg-[#2bbbad]' : 'bg-[#ef5350] hover:bg-[#e57373]'} 
                            text-white disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                        {orderModal.mode === 'CLOSE' ? 'Close Position' : 'Confirm Order'}
                    </button>
                </div>
            </div>
        </div>
      )}

       {/* Overlays */}
       {overlaysData.map((item) => {
          const isProcessing = processingId === item.id;
          const colorClass = (item.side === 'BUY' || item.side === 'LONG') ? 'text-[#26a69a] border-[#26a69a]' : 'text-[#ef5350] border-[#ef5350]';
          const bgClass = 'bg-[#101114]'; // Solid background to cover the line
          
          // Disable pointer events on overlays while dragging to prevent them from blocking the chart cursor events
          const pointerEventsClass = isDragging ? 'pointer-events-none opacity-50' : 'pointer-events-auto';

          return (
             <div 
                 key={item.id}
                 ref={el => {
                     if (el) overlayRefs.current.set(item.id, el);
                     else overlayRefs.current.delete(item.id);
                 }}
                 data-price={item.price}
                 className={`absolute right-[70px] flex items-center gap-2 px-2 py-0.5 rounded border text-xs font-mono transition-colors ${colorClass} ${bgClass} ${pointerEventsClass}`}
                 style={{ top: 0, zIndex: 50, display: 'none' }} // Initial hidden, set by JS
             >
                 <span className="font-bold">{item.text}</span>
                {item.pnl && (
                    <span className={`${parseFloat(item.pnl) >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>
                        {parseFloat(item.pnl) > 0 ? '+' : ''}{item.pnl}$
                    </span>
                )}
                {item.roi && (
                    <span className={`${parseFloat(item.roi) >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'} ml-1`}>
                        ({parseFloat(item.roi) > 0 ? '+' : ''}{item.roi}%)
                    </span>
                )}
                
                {item.type === 'POSITION' && (
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            // Limit Close Logic
                            const pos = positions.find(p => p.symbol === symbol);
                            if (pos) {
                                const side = parseFloat(pos.positionAmt) > 0 ? 'SELL' : 'BUY';
                                const size = Math.abs(parseFloat(pos.positionAmt));
                                openOrderModal({
                                    side,
                                    price: item.price, // Default to Entry Price
                                    mode: 'CLOSE',
                                    size
                                });
                            }
                        }}
                        className="hover:bg-white/20 rounded p-0.5 ml-1 transition-colors"
                        title="Limit Close"
                    >
                        <Target size={12} />
                    </button>
                )}

                <button 
                    onClick={(e) => {
                        if (item.type === 'ORDER') handleCancelOrder(e, item.id as number);
                        else {
                           // Find actual position object
                           const pos = positions.find(p => p.symbol === symbol);
                           if (pos) handleClosePosition(e, pos);
                        }
                    }}
                    disabled={isProcessing}
                    className="hover:bg-white/20 rounded p-0.5 ml-1 transition-colors"
                    title={item.type === 'POSITION' ? "Market Close" : "Cancel Order"}
                >
                   {isProcessing ? <Loader2 className="animate-spin" size={12}/> : <X size={12} />}
                </button>
            </div>
         );
      })}

      {isDragging && (
        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-yellow-500 text-black px-4 py-1 rounded font-bold z-50 shadow-lg text-sm">
          Dragging Order... Release to Update • ESC or Right Click to Cancel
        </div>
      )}

      {/* Price Comparison Selection Box */}
      {priceComparison && (
        <>
          {/* Selection Rectangle */}
          <div 
            className="absolute pointer-events-none z-[60]"
            style={{ 
              left: Math.min(priceComparison.startX, priceComparison.mouseX),
              top: Math.min(priceComparison.startY, priceComparison.mouseY),
              width: Math.abs(priceComparison.mouseX - priceComparison.startX),
              height: Math.abs(priceComparison.mouseY - priceComparison.startY),
              backgroundColor: priceComparison.currentPrice >= priceComparison.startPrice 
                ? 'rgba(38, 166, 154, 0.1)' 
                : 'rgba(239, 83, 80, 0.1)',
              border: `1px solid ${priceComparison.currentPrice >= priceComparison.startPrice 
                ? 'rgba(38, 166, 154, 0.5)' 
                : 'rgba(239, 83, 80, 0.5)'}`,
            }}
          />
          
          {/* Tooltip */}
          <div 
            className="absolute z-[70] bg-[#1e1e24]/95 backdrop-blur border border-[#2B2B43] rounded shadow-xl px-2 py-1.5 text-xs font-mono pointer-events-none"
            style={{ 
              left: priceComparison.mouseX + 15, 
              top: priceComparison.mouseY - 40,
            }}
          >
            <div className="flex items-center gap-2">
              <span className="text-gray-400">{priceComparison.startPrice.toFixed(pricePrecision)}</span>
              <span className="text-gray-500">→</span>
              <span className={`font-bold ${priceComparison.currentPrice >= priceComparison.startPrice ? 'text-[#26a69a]' : 'text-[#ef5350]'}`}>
                {priceComparison.currentPrice >= priceComparison.startPrice ? '+' : ''}
                {(priceComparison.currentPrice - priceComparison.startPrice).toFixed(pricePrecision)}
                {' '}
                ({((priceComparison.currentPrice - priceComparison.startPrice) / priceComparison.startPrice * 100).toFixed(2)}%)
              </span>
            </div>
          </div>
        </>
      )}

      {/* Shift Key Hint */}
      {isShiftPressed && !priceComparison && (
        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-blue-500/80 text-white px-3 py-1 rounded text-xs z-50 shadow-lg pointer-events-none">
          Click to set start price
        </div>
      )}
    </div>
  );
}

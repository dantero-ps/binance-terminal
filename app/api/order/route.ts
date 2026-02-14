import { NextResponse } from 'next/server';
import { binanceRequest } from '@/lib/binance';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol') || 'BTCUSDT';

  try {
    const orders = await binanceRequest('/fapi/v1/openOrders', 'GET', { symbol });
    return NextResponse.json(orders);
  } catch (error: any) {
    return NextResponse.json({ error }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { tpPrice, slPrice, ...mainOrder } = body;
    
    // 1. Prepare Main Order
    // Note: We cannot rely on response of main order to place TP/SL if we want "Batch" speed
    // But for safety, standard practice without OTO support is to place main order then others.
    // However, Binance Batch Orders allows sending up to 5 orders.
    
    const batchOrders = [];

    // Main Order
    batchOrders.push(mainOrder);

    // Side for TP/SL is opposite of Main Order
    const closeSide = mainOrder.side === 'BUY' ? 'SELL' : 'BUY';

    // 2. Prepare TP
    if (tpPrice && parseFloat(tpPrice) > 0) {
      batchOrders.push({
        symbol: mainOrder.symbol,
        side: closeSide,
        type: 'TAKE_PROFIT_MARKET',
        stopPrice: tpPrice,
        closePosition: 'true', // Use string 'true' for API
        timeInForce: 'GTC'
      });
    }

    // 3. Prepare SL
    if (slPrice && parseFloat(slPrice) > 0) {
      batchOrders.push({
        symbol: mainOrder.symbol,
        side: closeSide,
        type: 'STOP_MARKET',
        stopPrice: slPrice,
        closePosition: 'true',
        timeInForce: 'GTC'
      });
    }

    if (batchOrders.length === 1) {
      // Just main order
      const res = await binanceRequest('/fapi/v1/order', 'POST', mainOrder);
      console.log('Binance Order Response:', res);
      return NextResponse.json(res);
    } else {
      // Batch Orders
      const res = await binanceRequest('/fapi/v1/batchOrders', 'POST', {
        batchOrders: JSON.stringify(batchOrders)
      });
      console.log('Binance Batch Order Response:', res);

      // Check for errors in batch response
      if (Array.isArray(res)) {
        const firstError = res.find((r: any) => r.code && r.code !== 0);
        if (firstError) {
          throw firstError;
        }
      }

      return NextResponse.json(res);
    }

  } catch (error: any) {
    console.error("Order Error:", error);
    return NextResponse.json({ error }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  const orderId = searchParams.get('orderId');

  if (!symbol || !orderId) {
    return NextResponse.json({ error: 'Missing symbol or orderId' }, { status: 400 });
  }

  try {
    const res = await binanceRequest('/fapi/v1/order', 'DELETE', { symbol, orderId });
    console.log('Binance Cancel Order Response:', res);
    return NextResponse.json(res);
  } catch (error: any) {
    return NextResponse.json({ error }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    // PUT /fapi/v1/order to modify order (price/quantity)
    // Needs symbol, orderId, side, quantity, price
    const res = await binanceRequest('/fapi/v1/order', 'PUT', body);
    console.log('Binance Modify Order Response:', res);
    return NextResponse.json(res);
  } catch (error: any) {
    return NextResponse.json({ error }, { status: 500 });
  }
}

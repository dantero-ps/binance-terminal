import { NextResponse } from 'next/server';
import { binanceRequest } from '@/lib/binance';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');

  if (!symbol) {
    return NextResponse.json({ error: 'Symbol required' }, { status: 400 });
  }

  try {
    // Get user trades (filled orders)
    const trades = await binanceRequest('/fapi/v1/userTrades', 'GET', { 
        symbol,
        limit: 50 
    });
    return NextResponse.json(trades);
  } catch (error: any) {
    return NextResponse.json({ error: error.msg || error }, { status: 500 });
  }
}

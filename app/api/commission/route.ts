import { NextResponse } from 'next/server';
import { binanceRequest } from '@/lib/binance';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');

  if (!symbol) {
    return NextResponse.json({ error: 'Symbol required' }, { status: 400 });
  }

  try {
    const res = await binanceRequest('/fapi/v1/commissionRate', 'GET', { symbol });
    return NextResponse.json(res);
  } catch (error: any) {
    console.error('Error in GET /api/commission:', error);
    return NextResponse.json({ error }, { status: 500 });
  }
}

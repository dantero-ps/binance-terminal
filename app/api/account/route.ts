import { NextResponse } from 'next/server';
import { binanceRequest } from '@/lib/binance';

export async function GET() {
  try {
    const accountData = await binanceRequest('/fapi/v2/account', 'GET');
    const positions = await binanceRequest('/fapi/v2/positionRisk', 'GET');
    
    // Filter only active positions and relevant assets
    const activePositions = positions.filter((p: any) => parseFloat(p.positionAmt) !== 0);
    const usdtBalance = accountData.assets.find((a: any) => a.asset === 'USDT');

    return NextResponse.json({
      balance: usdtBalance,
      positions: activePositions,
      // Also return open orders for convenience if needed, but usually separate endpoint
    });
  } catch (error: any) {
    console.error('Error in GET /api/account:', error);
    return NextResponse.json({ error: error.msg || 'Failed to fetch account' }, { status: 500 });
  }
}

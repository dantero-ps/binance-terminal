import { NextResponse } from 'next/server';
import { binanceRequest } from '@/lib/binance';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get('symbol');

    if (!symbol) {
        return NextResponse.json({ error: 'Missing symbol' }, { status: 400 });
    }

    const [positionRisk, leverageBracket] = await Promise.all([
        binanceRequest('/fapi/v2/positionRisk', 'GET', { symbol }),
        binanceRequest('/fapi/v1/leverageBracket', 'GET', { symbol })
    ]);

    const currentLeverage = positionRisk[0]?.leverage || 20;
    
    // Calculate Max Leverage
    // leverageBracket returns [{ symbol: '...', brackets: [...] }]
    const brackets = leverageBracket[0]?.brackets || [];
    // Usually sorted descending, but let's be safe
    const maxLeverage = brackets.reduce((max: number, b: any) => Math.max(max, b.initialLeverage), 20);

    return NextResponse.json({
        leverage: parseInt(currentLeverage),
        maxLeverage: maxLeverage
    });

  } catch (error: any) {
    console.error('Error in GET /api/leverage:', error);
    return NextResponse.json({ error: error.msg || 'Failed to fetch leverage' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { symbol, leverage } = body;

    if (!symbol || !leverage) {
        return NextResponse.json({ error: 'Missing symbol or leverage' }, { status: 400 });
    }

    const res = await binanceRequest('/fapi/v1/leverage', 'POST', {
        symbol,
        leverage
    });

    return NextResponse.json(res);
  } catch (error: any) {
    const errorMessage = error.msg || error.message || 'Failed to update leverage';
    const errorCode = error.code || null;
    return NextResponse.json({ 
      error: errorMessage,
      code: errorCode 
    }, { status: 500 });
  }
}

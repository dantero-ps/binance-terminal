import axios from 'axios';
import crypto from 'crypto';

const IS_TESTNET = process.env.NEXT_PUBLIC_IS_TESTNET === 'true';
const BASE_URL = IS_TESTNET 
  ? 'https://testnet.binancefuture.com' 
  : 'https://fapi.binance.com';

export const getBaseUrl = () => BASE_URL;

const getSignature = (queryString: string, secret: string) => {
  return crypto
    .createHmac('sha256', secret)
    .update(queryString)
    .digest('hex');
};

export const binanceRequest = async (
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  params: Record<string, any> = {}
) => {
  const apiKey = process.env.NEXT_PUBLIC_BINANCE_API_KEY;
  const secret = process.env.BINANCE_API_SECRET;

  if (!apiKey || !secret) {
    throw new Error('API Key or Secret missing');
  }

  const timestamp = Date.now();
  const queryString = Object.keys(params)
    .map((key) => `${key}=${encodeURIComponent(params[key])}`)
    .join('&');
  
  const queryWithTimestamp = queryString 
    ? `${queryString}&timestamp=${timestamp}` 
    : `timestamp=${timestamp}`;

  const signature = getSignature(queryWithTimestamp, secret);
  const finalQuery = `${queryWithTimestamp}&signature=${signature}`;

  const url = `${BASE_URL}${endpoint}?${finalQuery}`;

  try {
    const response = await axios({
      method,
      url,
      headers: {
        'X-MBX-APIKEY': apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    return response.data;
  } catch (error: any) {
    console.error('Binance API Error:', error.response?.data || error.message);
    throw error.response?.data || error;
  }
};

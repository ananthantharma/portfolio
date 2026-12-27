import {NextApiRequest, NextApiResponse} from 'next';
import YahooFinance from 'yahoo-finance2';

import {requireApiUser} from '@/lib/requireUser';

// The Finance page asks for each holding again after every edit: reuse a price for a minute
const PRICE_TTL_MS = 60 * 1000;
const prices = new Map<string, {at: number; price: number | undefined}>();
const TICKER = /^[A-Z0-9.\-^=]{1,15}$/;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireApiUser(req, res, 'financeEnabled');
  if (!session) return;

  const raw = req.query.ticker;
  const ticker = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!TICKER.test(ticker)) {
    return res.status(400).json({error: 'Ticker is required'});
  }

  const hit = prices.get(ticker);
  if (hit && Date.now() - hit.at < PRICE_TTL_MS) return res.status(200).json({price: hit.price});

  try {
    const yahooFinance = new YahooFinance();
    const quote = await yahooFinance.quote(ticker);

    if (!quote) {
      return res.status(404).json({error: 'Ticker not found'});
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const price = (quote as any).regularMarketPrice as number | undefined;
    prices.set(ticker, {at: Date.now(), price});
    if (prices.size > 500) prices.clear();

    return res.status(200).json({price});
  } catch (error) {
    console.error(`Error fetching price for ${ticker}:`, error);
    return res.status(500).json({error: 'Failed to fetch price'});
  }
}

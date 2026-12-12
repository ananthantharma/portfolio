import type {Metadata} from 'next';
import {notFound, redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';

import NoAccess from '@/components/Stocks/NoAccess';
import StockDetail from '@/components/Stocks/StockDetail';
import {authOptions} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export function generateMetadata({params}: {params: {symbol: string}}): Metadata {
  return {title: `${decodeURIComponent(params.symbol).toUpperCase()} · Stocks`, robots: {index: false, follow: false}, themeColor: '#f3f5f8'};
}

export default async function StockPage({params}: {params: {symbol: string}}) {
  const symbol = decodeURIComponent(params.symbol).toUpperCase();
  if (!/^[A-Z0-9.\-^:]{1,15}$/.test(symbol)) notFound();
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect(`/login?callbackUrl=/stocks/${encodeURIComponent(symbol)}`);
  if (!session.user.stocksEnabled) return <NoAccess />;
  return <StockDetail symbol={symbol} />;
}

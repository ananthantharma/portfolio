import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';

import NoAccess from '@/components/Stocks/NoAccess';
import StocksApp from '@/components/Stocks/StocksApp';
import {authOptions} from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title: 'Stocks', robots: {index: false, follow: false}, themeColor: '#070a14'};

export default async function StocksPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect('/login?callbackUrl=/stocks');
  if (!session.user.stocksEnabled) return <NoAccess />;
  return <StocksApp />;
}

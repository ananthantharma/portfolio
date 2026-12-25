import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';

import AccessDenied from '@/components/AccessDenied';
import GreetingsApp from '@/components/Greetings/GreetingsApp';
import {authOptions} from '@/lib/auth';
import {isGreetingsAdmin} from '@/lib/greetingsServer';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title: 'Greetings', robots: {index: false, follow: false}, themeColor: '#f3f5f8'};

export default async function GreetingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect('/login?callbackUrl=/greetings');
  if (!isGreetingsAdmin(session.user.email)) return <AccessDenied message="This page is private." />;
  return <GreetingsApp />;
}

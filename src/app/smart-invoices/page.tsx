import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';

import AccessDenied from '@/components/AccessDenied';
import InvoicesApp from '@/components/Invoices/InvoicesApp';
import {authOptions} from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title: 'Invoices', robots: {index: false, follow: false}, themeColor: '#f3f5f8'};

export default async function SmartInvoicesPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect('/login?callbackUrl=/smart-invoices');
  if (!session.user.invoiceEnabled) {
    return <AccessDenied message="Access Denied. You do not have permission to access Invoices. Please contact Ananthan." />;
  }
  return <InvoicesApp />;
}

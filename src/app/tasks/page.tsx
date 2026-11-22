import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';
import React from 'react';

import StandaloneTasksApp from '@/components/Tasks/Standalone/StandaloneTasksApp';
import {authOptions} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');
  return <StandaloneTasksApp />;
}

import 'tailwindcss/tailwind.css';
import '../globalStyles.scss';

import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';

import {Providers} from './providers';

export const metadata = {
  title: "Ananthan's Site",
  description: 'Personal Finance Manager',
};

export default async function RootLayout({children}: {children: React.ReactNode}) {
  const session = await getServerSession(authOptions);
  return (
    <html lang="en">
      <body>
        <Providers session={session}>{children}</Providers>
      </body>
    </html>
  );
}

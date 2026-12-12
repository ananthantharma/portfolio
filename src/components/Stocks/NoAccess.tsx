import Link from 'next/link';

/** Shown to signed-in users who haven't been given Stocks access in the admin portal. */
export default function NoAccess() {
  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-[#070a14] px-6 font-sans">
      <div className="max-w-sm text-center">
        <h1 className="text-[20px] font-semibold text-white">Stocks isn’t turned on for your account</h1>
        <p className="mt-2 text-[14px] text-slate-400">Ask the site admin to give you Stocks access in the admin portal, then sign in again.</p>
        <Link className="mt-6 inline-flex rounded-xl border border-white/10 px-4 py-2.5 text-[14px] font-semibold text-slate-200 hover:bg-white/[0.06]" href="/">
          Go to the home page
        </Link>
      </div>
    </div>
  );
}

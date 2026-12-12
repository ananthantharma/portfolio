import NextAuth, {DefaultSession} from 'next-auth';

declare module 'next-auth' {
  interface Session {
    error?: string;
    /** True when the user signed in with Google and the token is usable. Never the token itself. */
    googleConnected?: boolean;
    user: {
      id?: string;
      isTrusted?: boolean;
      isCredentialsUser?: boolean;
      googleApiEnabled?: boolean;
      openAiApiEnabled?: boolean;
      notesEnabled?: boolean;
      secureLoginEnabled?: boolean;
      financeEnabled?: boolean;
      invoiceEnabled?: boolean;
      formFillEnabled?: boolean;
      stocksEnabled?: boolean;
    } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    uid?: string;
    provider?: string;
    // Google tokens live in the JWT (httpOnly cookie) only — they are never
    // copied onto the client session. Server code reads them via
    // getGoogleTokensForUser() from the accounts collection.
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
    error?: string;
  }
}

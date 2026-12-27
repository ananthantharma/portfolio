import {MongoDBAdapter} from '@next-auth/mongodb-adapter';
import bcrypt from 'bcryptjs';
import type {MongoClient} from 'mongodb';
import {AuthOptions} from 'next-auth';
import type {Adapter} from 'next-auth/adapters';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';

import clientPromise, {getClientPromise} from './mongodb';

export const ADMIN_EMAIL = 'lankanprinze@gmail.com';

/**
 * Emails that always receive full access with no manual approval needed.
 * Add Google verification / tester accounts here, or set TRUSTED_EMAILS
 * env var as a comma-separated list.
 */
const TRUSTED_EMAILS: Set<string> = new Set([
  ADMIN_EMAIL,
  ...(process.env.TRUSTED_EMAILS
    ? process.env.TRUSTED_EMAILS.split(',').map(e => e.trim().toLowerCase())
    : []),
]);

/** Trusted accounts get every feature, whatever their saved permissions say. */
export const isTrustedEmail = (email: string) => TRUSTED_EMAILS.has(email.trim().toLowerCase());

const ALL_PERMISSIONS = {
  googleApiEnabled: true,
  openAiApiEnabled: true,
  notesEnabled: true,
  secureLoginEnabled: true,
  financeEnabled: true,
  invoiceEnabled: true,
  formFillEnabled: true,
  stocksEnabled: true,
};

/**
 * Brute-force protection for the credentials login. In-memory per serverless
 * instance: 5 failed attempts lock an email for 15 minutes. A persistent
 * store and/or CAPTCHA is the follow-up if abuse is ever seen.
 */
const LOGIN_ATTEMPTS = new Map<string, {count: number; lockedUntil: number}>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

async function fetchPermissions(userId: string) {
  const {ObjectId} = await import('mongodb');
  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  return db.collection('users').findOne({_id: new ObjectId(userId)});
}

const adapterFor = (client: Promise<MongoClient>) =>
  MongoDBAdapter(client, {databaseName: 'qt_portfolio'}) as unknown as Record<string, (...args: unknown[]) => unknown>;

/**
 * An adapter connects to the database as soon as it's made. Made while this file loads, it did so even for a visitor
 * who isn't signed in and is answered at once: the server was then paused in the middle of connecting, and the next
 * request, finding a broken connection, signed its person out. So it's made when a sign-in uses it, which waits for it.
 */
const adapter = Object.fromEntries(
  Object.keys(adapterFor(new Promise(() => undefined))).map(name => [name, (...args: unknown[]) => adapterFor(clientPromise)[name](...args)]),
) as unknown as Adapter;

export const authOptions: AuthOptions = {
  adapter,

  // JWT strategy is required when using CredentialsProvider alongside MongoDBAdapter.
  // OAuth providers (Google) still store users/accounts in DB; only sessions are JWT-based.
  session: {strategy: 'jwt'},

  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      authorization: {
        params: {
          scope:
            'openid email profile https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/calendar',
          prompt: 'consent',
          access_type: 'offline',
          response_type: 'code',
        },
      },
    }),

    CredentialsProvider({
      name: 'Username & Password',
      credentials: {
        email: {label: 'Email / Username', type: 'text'},
        password: {label: 'Password', type: 'password'},
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const loginId = credentials.email.toLowerCase();
        const attempt = LOGIN_ATTEMPTS.get(loginId);
        if (attempt && attempt.lockedUntil > Date.now()) {
          console.log('CredentialsProvider: Account locked (too many failed attempts) for', loginId);
          return null;
        }

        const client = await clientPromise;
        const db = client.db('qt_portfolio');

        const user = await db.collection('users').findOne(
          {
            isCredentialsUser: true,
            $or: [
              {email: loginId},
              {username: loginId},
            ],
          },
          {projection: {password: 1, name: 1, email: 1, image: 1, expiresAt: 1}},
        );

        if (!user) return null;

        if (user.expiresAt && new Date() > new Date(user.expiresAt)) {
          console.log('CredentialsProvider: Account expired for', credentials.email);
          return null;
        }

        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) {
          const next = {count: (attempt?.count || 0) + 1, lockedUntil: 0};
          if (next.count >= MAX_LOGIN_ATTEMPTS) {
            next.lockedUntil = Date.now() + LOGIN_LOCKOUT_MS;
            console.log('CredentialsProvider: Locking account after failed attempts for', loginId);
          }
          LOGIN_ATTEMPTS.set(loginId, next);
          return null;
        }

        LOGIN_ATTEMPTS.delete(loginId);
        await db.collection('users').updateOne({_id: user._id}, {$set: {lastLogin: new Date()}});

        return {
          id: user._id.toString(),
          name: user.name ?? credentials.email,
          email: user.email,
          image: user.image ?? null,
        };
      },
    }),
  ],

  secret: process.env.NEXTAUTH_SECRET,

  callbacks: {
    /**
     * JWT callback — runs on every sign-in and every session access.
     * We store the DB user id, provider, and Google tokens here so the
     * session callback doesn't need extra DB round-trips for token data.
     * The JWT lives in an httpOnly cookie: server-side only, never sent
     * to the browser as readable data.
     */
    async jwt({token, user, account}) {
      // First sign-in: persist user id and provider into the token
      if (user) {
        token.uid = user.id;
      }
      if (account) {
        token.provider = account.provider;
        if (account.provider === 'google') {
          token.accessToken = account.access_token;
          token.refreshToken = account.refresh_token;
          token.expiresAt = account.expires_at; // Unix seconds

          // The DB adapter only stores tokens the first time an account is linked.
          // Server routes read tokens from the accounts collection (see
          // src/lib/googleTokens.ts), so save the fresh ones from every sign-in.
          try {
            const client = await clientPromise;
            const $set: Record<string, unknown> = {
              access_token: account.access_token,
              expires_at: account.expires_at,
              scope: account.scope,
            };
            if (account.refresh_token) $set.refresh_token = account.refresh_token;
            await client
              .db('qt_portfolio')
              .collection('accounts')
              .updateOne({provider: 'google', providerAccountId: account.providerAccountId}, {$set});
          } catch (err) {
            console.error('JWT: Could not save Google tokens on sign-in', err);
          }
        }
      }

      // Refresh Google access token if it has expired
      if (
        token.provider === 'google' &&
        token.expiresAt &&
        typeof token.expiresAt === 'number' &&
        Date.now() / 1000 > token.expiresAt
      ) {
        // Saving the new token and reading the permissions both need the database: connect while Google answers
        if (token.uid) getClientPromise().catch(() => undefined);
        try {
          const url =
            'https://oauth2.googleapis.com/token?' +
            new URLSearchParams({
              client_id: process.env.GOOGLE_CLIENT_ID as string,
              client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
              grant_type: 'refresh_token',
              refresh_token: token.refreshToken as string,
            });

          const response = await fetch(url, {
            method: 'POST',
            headers: {'Content-Type': 'application/x-www-form-urlencoded'},
          });
          const refreshed = await response.json();

          if (!response.ok) throw refreshed;

          token.accessToken = refreshed.access_token;
          token.refreshToken = refreshed.refresh_token ?? token.refreshToken;
          token.expiresAt = Math.floor(Date.now() / 1000 + refreshed.expires_in);
          token.error = undefined;

          // Persist refreshed tokens back to the accounts collection
          if (token.uid) {
            const {ObjectId} = await import('mongodb');
            const client = await clientPromise;
            const db = client.db('qt_portfolio');
            await db.collection('accounts').updateOne(
              {provider: 'google', userId: new ObjectId(token.uid as string)},
              {
                $set: {
                  access_token: token.accessToken,
                  refresh_token: token.refreshToken,
                  expires_at: token.expiresAt,
                },
              },
            );
          }
        } catch (err) {
          console.error('JWT: Failed to refresh Google access token', err);
          token.error = 'RefreshAccessTokenError';
        }
      }

      // On first Google sign-in: auto-provision trusted emails
      if (account?.provider === 'google' && user?.email) {
        const email = user.email.toLowerCase();
        const isTrusted = TRUSTED_EMAILS.has(email);
        if (isTrusted) {
          const dbUser = await fetchPermissions(user.id);
          if (dbUser && !dbUser.secureLoginEnabled) {
            const {ObjectId} = await import('mongodb');
            const client = await clientPromise;
            const db = client.db('qt_portfolio');
            await db
              .collection('users')
              .updateOne({_id: new ObjectId(user.id)}, {$set: {...ALL_PERMISSIONS, lastLogin: new Date()}});
          }
        }
      }

      return token;
    },

    /**
     * Session callback — shape the session object that the client receives.
     * With JWT strategy, `token` holds everything; `user` is always undefined here.
     *
     * SECURITY: Google access/refresh tokens are NOT attached to the session.
     * They stay server-side (in the JWT httpOnly cookie and the accounts
     * collection). Server routes that need them use getGoogleTokensForUser()
     * from @/lib/googleTokens instead.
     */
    async session({session, token}) {
      const userId = token.uid as string | undefined;
      if (!userId) return session;

      if (token.error) session.error = token.error;
      // A yes/no flag only — lets the UI show "connected" without the token itself
      session.googleConnected = token.provider === 'google' && !!token.accessToken && token.error !== 'RefreshAccessTokenError';

      // Fetch current permissions from DB (cheap single query)
      const dbUser = await fetchPermissions(userId);

      if (dbUser) {
        const email = (dbUser.email ?? '').toLowerCase();
        const isTrusted = TRUSTED_EMAILS.has(email);

        const permissions = isTrusted
          ? ALL_PERMISSIONS
          : {
              googleApiEnabled: dbUser.googleApiEnabled || false,
              openAiApiEnabled: dbUser.openAiApiEnabled || false,
              notesEnabled: dbUser.notesEnabled || false,
              secureLoginEnabled: dbUser.secureLoginEnabled || false,
              financeEnabled: dbUser.financeEnabled || false,
              invoiceEnabled: dbUser.invoiceEnabled || false,
              formFillEnabled: dbUser.formFillEnabled || false,
              stocksEnabled: dbUser.stocksEnabled || false,
            };

        session.user = {
          ...session.user,
          ...permissions,
          id: userId,
          isTrusted,
          isCredentialsUser: dbUser.isCredentialsUser || false,
        };
      }

      return session;
    },
  },

  pages: {
    signIn: '/login',
  },
};

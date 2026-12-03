import { NextAuthOptions, getServerSession } from 'next-auth'
import { accountEmailWhere } from '@/lib/email-identity'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { prisma } from './db'
import { clearRateLimit, rateLimit } from './rate-limit'
import type { SystemRole } from '@prisma/client'

// Extend the built-in session types
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name?: string | null
      image?: string | null
      systemRole: SystemRole
    }
  }
  interface User {
    systemRole?: SystemRole
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
    systemRole?: SystemRole
  }
}

export const authOptions: NextAuthOptions = {
  // Note: No adapter for Credentials provider - we handle user lookup manually
  session: {
    strategy: 'jwt', // Use JWT so middleware works on edge runtime
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email and password required')
        }

        // Brute-force protection: bound login attempts per IP and per
        // IP+account before touching the database or bcrypt. Best-effort
        // (in-memory per instance) but raises the cost of credential
        // stuffing substantially.
        const fwd = req?.headers?.['x-forwarded-for']
        const ip = (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') || 'unknown'
        const accountKey = `login-acct:${ip}:${credentials.email.toLowerCase()}`
        const perIp = rateLimit(`login-ip:${ip}`, 30, 15 * 60_000)
        const perAccount = rateLimit(accountKey, 10, 15 * 60_000)
        if (!perIp.ok || !perAccount.ok) {
          throw new Error('Too many login attempts. Please wait 15 minutes and try again.')
        }

        const user = await prisma.user.findFirst({
          where: { email: accountEmailWhere(credentials.email) },
        })

        if (!user || !user.password) {
          throw new Error('Invalid email or password')
        }

        const isValid = await bcrypt.compare(credentials.password, user.password)

        if (!isValid) {
          throw new Error('Invalid email or password')
        }

        // Only failures should count towards the lockout, so release the
        // account bucket this attempt consumed now the password has checked
        // out. The per-IP bucket still counts every attempt.
        clearRateLimit(accountKey)

        // Record the successful sign-in for the admin users list. Kept off the
        // critical path — a failed stamp must never block a valid login.
        await prisma.user
          .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
          .catch(() => null)

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          systemRole: user.systemRole,
        }
      },
    }),
  ],
  pages: {
    signIn: '/login',
    verifyRequest: '/verify',
    newUser: '/onboarding',
  },
  callbacks: {
    async jwt({ token, user }) {
      // On initial sign in, add user data to token
      if (user) {
        token.id = user.id
        token.systemRole = user.systemRole || 'USER'
      }
      // Throttled "last active": stamp at most once per 5 min per user, off the
      // critical path. The jwt callback runs whenever the session token is read
      // (page loads and client session polls), so this tracks genuine ongoing
      // use rather than only the last full sign-in.
      const now = Date.now()
      const lastWrite = (token.lastActiveWrite as number | undefined) ?? 0
      if (token.id && now - lastWrite > 5 * 60 * 1000) {
        token.lastActiveWrite = now
        prisma.user
          .update({ where: { id: token.id as string }, data: { lastActiveAt: new Date() } })
          .catch(() => null)
      }
      return token
    },
    async session({ session, token }) {
      // Add user id and role to session from JWT
      if (token) {
        session.user.id = token.id as string
        session.user.systemRole = (token.systemRole as SystemRole) || 'USER'
      }
      return session
    },
    async redirect({ url, baseUrl }) {
      // After sign in, redirect to home or the intended page
      if (url.startsWith(baseUrl)) return url
      if (url.startsWith('/')) return `${baseUrl}${url}`
      return baseUrl
    },
  },
}

export const getAuth = () => getServerSession(authOptions)

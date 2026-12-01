import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { IP_ADDRESS_OPTIONS } from "./client-ip";
import { EVENT } from "./event";
import { env } from "./env";
import { consumeInvite } from "./invites";
import { sendInBackground } from "./mail";

/** Display names: one line, no control characters, at most 100 characters. */
export const cleanName = (name: string) => name.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 100);

export const auth = betterAuth({
  appName: EVENT.name,
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.BETTER_AUTH_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      rateLimit: schema.rateLimit,
    },
  }),

  // Accounts are created only by the join Server Action (src/app/(auth)/join/[token]/actions.ts).
  // It never takes a password: the account gets one through the emailed set-password link,
  // which also proves the address. A password chosen before that would let whoever typed
  // someone else's address keep a working login once the real owner activates the account.
  // Nothing in the app edits profiles, so /update-user is off as well.
  disabledPaths: ["/sign-up/email", "/send-verification-email", "/verify-email", "/update-user"],

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // No names in emails: before activation, the name is whatever the person using the invite typed.
    sendResetPassword: async ({ user, url }) => {
      sendInBackground(
        user.emailVerified
          ? {
              to: user.email,
              subject: `Reset your password – ${EVENT.name}`,
              text: `Hi,\n\nUse the link below to choose a new password. It expires in one hour.\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
            }
          : {
              to: user.email,
              subject: `Activate your account – ${EVENT.name}`,
              text: `Hi,\n\nUse the link below to choose a password and activate your ${EVENT.name} account. It expires in one hour.\n\n${url}\n\nIf you did not create an account, you can ignore this email.`,
            },
      );
    },
    // The link reached this mailbox, so following it proves the address.
    onPasswordReset: async ({ user }) => {
      if (!user.emailVerified) {
        await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id));
      }
    },
  },

  user: {
    changeEmail: { enabled: false },
    deleteUser: { enabled: false },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60 * 10, max: 3 },
      "/forget-password": { window: 60 * 10, max: 3 },
      "/reset-password": { window: 60 * 10, max: 5 },
    },
  },

  advanced: {
    useSecureCookies: env.NODE_ENV === "production",
    cookiePrefix: "symposium",
    ipAddress: IP_ADDRESS_OPTIONS,
  },

  databaseHooks: {
    user: {
      create: {
        // Accounts can only be created through sign-up with a valid invite link.
        // The token travels in a header; using it up is one atomic UPDATE.
        before: async (user, ctx) => {
          const token = ctx?.headers?.get("x-invite-token") ?? "";
          if (ctx?.path !== "/sign-up/email" || !(await consumeInvite(db, token))) {
            throw new APIError("BAD_REQUEST", {
              code: "INVALID_INVITE",
              message: "This invite link is invalid or has expired.",
            });
          }
          return {
            data: { ...user, email: user.email.trim().toLowerCase(), name: cleanName(user.name), image: null },
          };
        },
      },
    },
  },

  plugins: [nextCookies()],
});

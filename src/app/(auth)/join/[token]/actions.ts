"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { auth, cleanName } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { isInviteUsable } from "@/lib/invites";
import { RULES, registerAttempt } from "@/lib/throttle";

export type JoinResult = { ok: true; email: string } | { ok: false; message: string };

const INVALID_INVITE = "This invite link is invalid or has expired. Ask the organisers for a new one.";

const JoinInput = z.object({
  token: z.string().max(64),
  name: z.string().max(1000).transform(cleanName).pipe(z.string().min(1)),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});

/**
 * Creates an account from an invite link. It never takes a password: the address
 * gets a link to choose one, and following that link is what activates the account.
 * The reply is the same whether or not the address already has an account.
 */
export async function join(token: string, fd: FormData): Promise<JoinResult> {
  // Better Auth's rate limiter only sees HTTP requests to /api/auth, not these server-side calls.
  if (!(await registerAttempt(db, `join:${clientIp(await headers())}`, RULES.join))) {
    return { ok: false, message: "Too many attempts. Please wait a few minutes and try again." };
  }

  const input = JoinInput.safeParse({ token, name: fd.get("name") ?? "", email: fd.get("email") ?? "" });
  if (!input.success) return { ok: false, message: "Enter your name and a valid email address." };
  const { name, email } = input.data;

  if (!(await isInviteUsable(db, input.data.token))) return { ok: false, message: INVALID_INVITE };

  try {
    await auth.api.signUpEmail({
      // Random and never shown or stored anywhere else: nobody can sign in until a password is set through the link.
      body: { name, email, password: randomBytes(32).toString("base64url") },
      headers: new Headers({ "x-invite-token": input.data.token }),
    });
  } catch (error) {
    // The invite ran out between the check above and the atomic use in the account hook.
    if (isAPIError(error) && error.body?.code === "INVALID_INVITE") return { ok: false, message: INVALID_INVITE };
    throw error;
  }

  // New account: an activation link. Existing account: a reset link, so the reply reveals nothing.
  await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
  return { ok: true, email };
}

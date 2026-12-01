import { getIP } from "better-auth/api";

/**
 * Only X-Real-Ip is trusted: Traefik on the GEWIS cluster (and Vercel) overwrite it
 * with the address of the connecting client. X-Forwarded-For is never read, because
 * a client can put anything in it and many proxies append to it rather than replace it.
 * Better Auth's rate limiter and our own throttles use these same options.
 */
export const IP_ADDRESS_OPTIONS = { ipAddressHeaders: ["x-real-ip"] };

/**
 * The client address exactly as Better Auth's rate limiter resolves it: validated,
 * and IPv6 grouped per /64 so one host cannot rotate through its own subnet.
 * "unknown" (one shared bucket) when the proxy did not set a valid X-Real-Ip.
 */
export function clientIp(headers: Headers): string {
  return getIP(headers, { advanced: { ipAddress: IP_ADDRESS_OPTIONS } }) ?? "unknown";
}

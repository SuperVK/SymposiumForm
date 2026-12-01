ALTER TABLE "admin_login_attempt" RENAME TO "throttle";--> statement-breakpoint
ALTER TABLE "throttle" RENAME CONSTRAINT "admin_login_attempt_pkey" TO "throttle_pkey";

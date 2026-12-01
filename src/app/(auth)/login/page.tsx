import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccess } from "@/lib/dal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const access = await getAccess();
  if (access.status === "ok") redirect("/");

  return <LoginForm />;
}

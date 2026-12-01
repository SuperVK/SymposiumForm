"use client";

import { Button, FieldError, Form, Input, Label, TextField } from "@heroui/react";
import { useState } from "react";
import { AuthCard, FormAlert, TextLink } from "@/components/auth-ui";
import { join } from "./actions";

export function JoinForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setPending(true);
    setError(null);

    try {
      const result = await join(token, data);
      if (result.ok) setSentTo(result.email);
      else setError(result.message);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <AuthCard
        title="Check your inbox"
        footer={<TextLink href="/login">Back to sign in</TextLink>}
      >
        <p className="text-sm leading-relaxed">
          We sent an email to <span className="font-semibold [overflow-wrap:anywhere]">{sentTo}</span>. Follow
          the link in it within an hour to choose your password and activate your account.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create account"
      description="We'll email you a link to choose your password."
      footer={
        <>
          Already have an account? <TextLink href="/login">Sign in</TextLink>
        </>
      }
    >
      <Form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error && <FormAlert>{error}</FormAlert>}

        <TextField isRequired name="name" autoComplete="name" maxLength={100}>
          <Label>Full name</Label>
          <Input />
          <FieldError />
        </TextField>

        <TextField isRequired name="email" type="email" autoComplete="email" maxLength={254}>
          <Label>Email</Label>
          <Input />
          <FieldError />
        </TextField>

        <Button type="submit" fullWidth isPending={pending} className="mt-2">
          Create account
        </Button>
      </Form>
    </AuthCard>
  );
}

import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Koya Talent Proposals" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-8">
      <Card className="py-6">
        <CardContent className="flex flex-col gap-6 px-6">
          <div>
            <h1 className="text-xl font-semibold">Sign in</h1>
            <p className="text-muted-foreground">Koya Talent Proposals</p>
          </div>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}

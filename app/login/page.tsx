import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import LoginScreen from "@/components/LoginScreen";
import { getCurrentUser } from "@/lib/auth/dal";

export const metadata: Metadata = {
  title: "Sign in",
};

async function LoginGate() {
  const user = await getCurrentUser();
  if (user) redirect("/");
  return <LoginScreen />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="login-screen" />}>
      <LoginGate />
    </Suspense>
  );
}

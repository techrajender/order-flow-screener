import { Suspense } from "react";
import Terminal from "@/components/Terminal";
import { requireUser } from "@/lib/auth/dal";

async function AuthenticatedTerminal() {
  const user = await requireUser();
  return <Terminal username={user.username} />;
}

export default function Page() {
  return (
    <Suspense fallback={<main className="login-screen" />}>
      <AuthenticatedTerminal />
    </Suspense>
  );
}

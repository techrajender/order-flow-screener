import { Suspense } from "react";
import Terminal from "@/components/Terminal";
import { requireUser } from "@/lib/auth/dal";
import { findTerminalLock } from "@/lib/db/usersDb";

async function AuthenticatedTerminal() {
  const user = await requireUser();
  const lock = await findTerminalLock(user.id);
  return <Terminal username={user.username} role={user.role} initialLock={lock} />;
}

export default function Page() {
  return (
    <Suspense fallback={<main className="login-screen" />}>
      <AuthenticatedTerminal />
    </Suspense>
  );
}

import { AuthScreen } from "../../components/auth-screen";
import { ConsoleShell } from "../../components/console-shell";
import { SignInRedirect } from "../../components/sign-in-redirect";
import { Button } from "../../components/ui";
import { getAdminGate } from "../../lib/auth";
import { getCatalogDatabase } from "../../lib/db";
import { loadConsoleAccount } from "../../lib/orgs";
import { signOut } from "../sign-in/actions";

export const dynamic = "force-dynamic";

function SignOutForm() {
  return (
    <form action={signOut}>
      <Button type="submit" variant="secondary" className="w-full">
        Sign out
      </Button>
    </form>
  );
}

export default async function ConsoleLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const gate = await getAdminGate();
  // The page itself is never rendered for a signed-out visitor.
  if (gate.status === "identity-required") return <SignInRedirect />;
  if (gate.status === "unavailable") {
    return (
      <AuthScreen
        title="Workspace is not connected"
        description="The catalog database is not available. Check the local D1 setup and migrations, or the admin Worker bindings."
      />
    );
  }
  if (gate.status === "not-provisioned") {
    return (
      <AuthScreen
        title="Your account needs a role"
        description={`${gate.email} isn't on the ConPaws Admin team. Ask an owner to invite you.`}
      >
        <SignOutForm />
      </AuthScreen>
    );
  }
  if (gate.status === "disabled") {
    return (
      <AuthScreen
        title="Admin access is paused"
        description={`${gate.email} is disabled on the ConPaws Admin team. Ask an owner to turn it back on.`}
      >
        <SignOutForm />
      </AuthScreen>
    );
  }

  // What the shell shows (nav, badge). The pages' own gates decide access.
  const account = await loadConsoleAccount(
    await getCatalogDatabase(),
    gate.session,
  );
  if (!account) {
    return (
      <AuthScreen
        title="You're not on a convention team"
        description={`${gate.session.email} isn't on a convention team right now. Ask the team's org owner to invite you again.`}
      >
        <SignOutForm />
      </AuthScreen>
    );
  }

  return (
    <ConsoleShell session={gate.session} account={account}>
      {children}
    </ConsoleShell>
  );
}

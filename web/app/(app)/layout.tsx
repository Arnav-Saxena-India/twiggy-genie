import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppProvider } from "../../components/AppProvider";
import { Shell } from "../../components/Shell";
import { getToken } from "../../lib/session";

// The pages you need to be logged in for.
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await getToken())) redirect("/login");
  return (
    <AppProvider>
      <Shell>{children}</Shell>
    </AppProvider>
  );
}

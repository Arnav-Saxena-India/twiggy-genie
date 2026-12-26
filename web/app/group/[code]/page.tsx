import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthForm } from "../../../components/AuthForm";
import { GroupOrder } from "../../../components/GroupOrder";
import { getToken } from "../../../lib/session";

// the link is a secret, so keep it out of search engines and referrers
export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };

export default async function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[\w-]{32}$/.test(code)) notFound();
  if (await getToken()) return <GroupOrder code={code} />;

  return (
    <main className="page">
      <h1>Join the group order</h1>
      <p>Tell us what you can't eat, and we'll check every dish you add.</p>
      <AuthForm action="guest" groupCode={code} />
      <p>
        Have an account? <Link href={`/login?group=${code}`}>Log in</Link>
      </p>
    </main>
  );
}

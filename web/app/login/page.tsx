import Link from "next/link";
import { AuthForm } from "../../components/AuthForm";

type Props = { searchParams: Promise<{ group?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { group } = await searchParams; // set when someone came from a group link
  return (
    <main className="page">
      <h1>Log in to Genie</h1>
      <AuthForm action="login" groupCode={group} />
      <p>
        New here? <Link href="/signup">Create an account</Link>
      </p>
    </main>
  );
}

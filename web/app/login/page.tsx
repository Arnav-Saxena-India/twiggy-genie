import Link from "next/link";
import { AuthForm } from "../../components/AuthForm";
import { AuthPage } from "../../components/AuthPage";

type Props = { searchParams: Promise<{ group?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { group } = await searchParams; // set when someone came from a group link
  return (
    <AuthPage title="Log in to order">
      <AuthForm action="login" groupCode={group} />
      <p>
        New here? <Link href="/signup">Create an account</Link>
      </p>
    </AuthPage>
  );
}

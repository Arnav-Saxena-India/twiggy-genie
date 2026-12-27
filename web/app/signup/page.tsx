import Link from "next/link";
import { AuthForm } from "../../components/AuthForm";
import { AuthPage } from "../../components/AuthPage";

export default function SignupPage() {
  return (
    <AuthPage title="Create your account">
      <p>Genie uses your diet and allergies to keep unsafe dishes out of every order.</p>
      <AuthForm action="signup" />
      <p>
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </AuthPage>
  );
}

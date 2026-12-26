import Link from "next/link";
import { AuthForm } from "../../components/AuthForm";

export default function SignupPage() {
  return (
    <main className="page">
      <h1>Create your account</h1>
      <p>Genie uses your diet and allergies to keep unsafe dishes out of every order.</p>
      <AuthForm action="signup" />
      <p>
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </main>
  );
}

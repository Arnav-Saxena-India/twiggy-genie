import { redirect } from "next/navigation";
import { Chat } from "../components/Chat";
import { getToken } from "../lib/session";

export default async function HomePage() {
  if (!(await getToken())) redirect("/login");
  return <Chat voice={process.env.ENABLE_VOICE === "true"} />;
}

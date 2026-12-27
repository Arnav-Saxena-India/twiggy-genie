import { Chat } from "../../../components/Chat";

export default function GeniePage() {
  return <Chat voice={process.env.ENABLE_VOICE === "true"} />;
}

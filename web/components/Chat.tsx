"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart } from "ai";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { pendingPreview } from "../lib/pendingPreview";
import { speak, stopSpeaking } from "../lib/speech";
import { useLiveEvents } from "../lib/useLiveEvents";
import { CartPanel } from "./CartPanel";
import { OrderTracker } from "./OrderTracker";
import { PreviewCard } from "./PreviewCard";
import { ToolCard } from "./ToolCard";
import { VoiceControls } from "./VoiceControls";

const CART_TOOLS = ["add_to_cart", "remove_from_cart", "view_cart", "preview_order", "place_order"];
const IDEAS = ["Something spicy under ₹300", "A light lunch, no onion", "My usual"];

export function Chat({ voice }: { voice: boolean }) {
  const [readAloud, setReadAloud] = useState(true);
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onFinish: ({ message, isAbort, isError }) => {
      if (!voice || !readAloud || isAbort || isError) return;
      speak(message.parts.map((part) => (part.type === "text" ? part.text : "")).join("\n"));
    },
  });
  const busy = status === "submitted" || status === "streaming";
  const { orders, groupNews } = useLiveEvents();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, groupNews]);

  const preview = pendingPreview(messages);

  // goes up every time a cart tool finishes, which makes the bill load again
  const finishedCartTools = messages
    .flatMap((message) => message.parts)
    .filter((part) => isToolUIPart(part) && part.state === "output-available" && CART_TOOLS.includes(getToolName(part)))
    .length;

  function send(text: string) {
    if (busy || !text.trim()) return;
    if (voice) stopSpeaking();
    sendMessage({ text });
    setInput("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  async function logOut() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="layout">
      <header>
        <h1>Genie</h1>
        <nav>
          <Link href="/profile">Profile</Link>
          <button className="plain" onClick={logOut}>
            Log out
          </button>
        </nav>
      </header>

      <main className="chat">
        <div className="log">
          {messages.length === 0 && (
            <div className="start">
              <p>What do you feel like eating?</p>
              {IDEAS.map((idea) => (
                <button key={idea} className="idea" onClick={() => send(idea)}>
                  {idea}
                </button>
              ))}
            </div>
          )}
          {messages.map((message) => (
            <div key={message.id} className={`message ${message.role}`}>
              {message.parts.map((part, index) => {
                if (part.type === "text") return <p key={index}>{part.text}</p>;
                if (isToolUIPart(part)) return <ToolCard key={part.toolCallId} part={part} />;
                return null;
              })}
            </div>
          ))}
          {status === "submitted" && <p className="waiting">Genie is thinking</p>}
          {error && (
            <p className="error" role="alert">
              Genie stopped before finishing. Check your bill, then send your message again.
            </p>
          )}
          <div role="status">
            {groupNews.map((news, index) => (
              <p key={index} className="news">
                {news}
              </p>
            ))}
          </div>
          <OrderTracker orders={orders} />
          <div ref={end} />
        </div>

        {preview && <PreviewCard preview={preview} />}
        {voice && (
          <VoiceControls
            busy={busy}
            readAloud={readAloud}
            onReadAloudChange={(on) => {
              setReadAloud(on);
              if (!on) stopSpeaking();
            }}
            onHear={setInput}
            onDone={send}
          />
        )}
        <form className="ask" onSubmit={submit}>
          <input
            aria-label="Message to Genie"
            placeholder="Ask for food"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          {busy ? (
            <button type="button" onClick={() => stop()}>
              Stop
            </button>
          ) : (
            <button>Send</button>
          )}
        </form>
      </main>

      <CartPanel refreshKey={finishedCartTools + groupNews.length} />
    </div>
  );
}

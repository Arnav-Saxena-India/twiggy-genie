"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart } from "ai";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { dishPicks, nextSteps } from "../lib/nextSteps";
import { pendingPreview } from "../lib/pendingPreview";
import { speak, stopSpeaking } from "../lib/speech";
import { useLiveEvents } from "../lib/useLiveEvents";
import { Activity } from "./Activity";
import { CartPanel } from "./CartPanel";
import { DishCards } from "./DishCards";
import { FoodRules } from "./FoodRules";
import { OrderTracker } from "./OrderTracker";
import { PreviewCard } from "./PreviewCard";
import { ThemeToggle } from "./ThemeToggle";
import { ToolCard } from "./ToolCard";
import { VoiceControls } from "./VoiceControls";

const CART_TOOLS = ["add_to_cart", "remove_from_cart", "view_cart", "preview_order", "place_order"];
const IDEAS = [
  { hindi: "तीखा", text: "Something spicy under ₹300" },
  { hindi: "हल्का", text: "A light lunch, no onion" },
  { hindi: "हमेशा वाला", text: "My usual" },
];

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
  const lastOrder = orders.at(-1);
  const loadedOrders = orders.filter((order) => order.details).length; // the tracker grows when details arrive
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, groupNews, busy, orders.length, loadedOrders]);

  const preview = pendingPreview(messages);
  // tools show their own progress and text shows itself, so this is only for the gaps in between
  const lastPart = messages.at(-1)?.parts.at(-1);
  const thinking =
    status === "submitted" ||
    (status === "streaming" &&
      lastPart?.type !== "text" &&
      !(lastPart && isToolUIPart(lastPart) && !lastPart.state.startsWith("output")));
  const steps = busy ? [] : nextSteps(messages, lastOrder?.status);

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
        <FoodRules />
        <nav>
          <ThemeToggle />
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
              <h2>What do you feel like eating?</h2>
              {IDEAS.map(({ hindi, text }) => (
                <button key={text} onClick={() => send(text)}>
                  <span className="hindi" lang="hi" aria-hidden="true">
                    {hindi}
                  </span>
                  {text}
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
          {!busy && !preview && (
            <DishCards
              dishes={dishPicks(messages)}
              onAdd={(dish) => send(`Add one ${dish.name} from ${dish.restaurant}`)}
            />
          )}
          {thinking && <Activity key={messages.at(-1)?.parts.length} />}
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

        {preview && (
          <PreviewCard
            preview={preview}
            busy={busy}
            onConfirm={() => send("Yes, place the order")}
            onChange={() => field.current?.focus()}
          />
        )}
        {steps.length > 0 && (
          <div className="steps">
            {steps.map((step) => (
              <button key={step} className="quiet" onClick={() => send(step)}>
                {step}
              </button>
            ))}
          </div>
        )}
        <form className="ask" onSubmit={submit}>
          <div className="field">
            <input
              ref={field}
              aria-label="Message to Genie"
              placeholder={preview ? "What to change?" : "Ask for food"}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            {voice && <VoiceControls busy={busy} onHear={setInput} onDone={send} />}
          </div>
          {busy ? (
            <button type="button" onClick={() => stop()}>
              Stop
            </button>
          ) : (
            <button>Send</button>
          )}
        </form>
        {voice && (
          <label className="check aloud">
            <input
              type="checkbox"
              checked={readAloud}
              onChange={(event) => {
                setReadAloud(event.target.checked);
                if (!event.target.checked) stopSpeaking();
              }}
            />
            Read replies aloud
          </label>
        )}
      </main>

      <CartPanel refreshKey={finishedCartTools + groupNews.length} lastOrder={lastOrder} />
    </div>
  );
}

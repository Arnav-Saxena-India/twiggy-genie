"use client";

import { useChat } from "@ai-sdk/react";
import { isToolUIPart } from "ai";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { IDEAS } from "../lib/food";
import { dishPicks, nextSteps } from "../lib/nextSteps";
import { pendingPreview } from "../lib/pendingPreview";
import { speak, stopSpeaking } from "../lib/speech";
import { rupees } from "../lib/toolSummary";
import { Activity } from "./Activity";
import { useApp } from "./AppProvider";
import { CartPanel } from "./CartPanel";
import { DishCards } from "./DishCards";
import { FoodRules } from "./FoodRules";
import { OrderTracker } from "./OrderTracker";
import { Photo } from "./Photo";
import { PreviewCard } from "./PreviewCard";
import { ToolCard } from "./ToolCard";
import { VoiceControls } from "./VoiceControls";

export function Chat({ voice }: { voice: boolean }) {
  const [readAloud, setReadAloud] = useState(true);
  const [input, setInput] = useState("");
  const { chat, orders, groupNews, profile } = useApp();
  const { messages, sendMessage, status, stop, error } = useChat({ chat });
  const busy = status === "submitted" || status === "streaming";
  const lastOrder = orders.at(-1);
  const loadedOrders = orders.filter((order) => order.details).length; // the tracker grows when details arrive
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: "end" });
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

  // read the reply aloud once it's complete, but not when it was stopped, failed or already there
  const wasBusy = useRef(false);
  const stopped = useRef(false);
  useEffect(() => {
    if (wasBusy.current && status === "ready" && !stopped.current && voice && readAloud) {
      speak((messages.at(-1)?.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join("\n"));
    }
    if (status === "submitted") stopped.current = false;
    wasBusy.current = busy;
  }, [status]);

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

  const active = orders.filter(({ status }) => status !== "DELIVERED" && status !== "CANCELLED");

  return (
    <main className="with-bill genie">
      <div className="chat">
        <div className="log">
          {messages.length === 0 && (
            <>
              <OrderTracker orders={active} />
              <div className="start">
                <h1>Tell Genie what you want</h1>
                <p>Name a dish, a mood or a budget. Genie checks your diet and allergies, then asks before it orders.</p>
                {IDEAS.map(({ text, photo }) => (
                  <button key={text} onClick={() => send(text)}>
                    <Photo src={photo} eager />
                    {text}
                  </button>
                ))}
              </div>
            </>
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
              // some menus have the same dish name twice, so the price says which one
              onAdd={(dish) => send(`Add one ${dish.name} (${rupees(dish.price)}) from ${dish.restaurant}`)}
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
          {messages.length > 0 && <OrderTracker orders={orders} />}
          <div ref={end} />
        </div>

        {preview && (
          <PreviewCard
            preview={preview}
            budget={profile?.defaultBudget}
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
            <button type="button" onClick={() => {
                stopped.current = true;
                stop();
              }}>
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
      </div>
      <CartPanel />
    </main>
  );
}

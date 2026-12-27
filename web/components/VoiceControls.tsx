"use client";

import { useEffect, useRef, useState } from "react";
import { createRecognition, speechError, stopSpeaking } from "../lib/speech";

type Props = {
  busy: boolean;
  onHear: (text: string) => void; // while the user is still talking
  onDone: (text: string) => void; // the final text
};

// Only turns speech into text. What happens with that text is the same as if it was typed.
export function VoiceControls({ busy, onHear, onDone }: Props) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");
  const recognition = useRef<ReturnType<typeof createRecognition>>(undefined);

  useEffect(() => {
    setSupported(Boolean(createRecognition()));
    return () => {
      recognition.current?.abort();
      stopSpeaking();
    };
  }, []);

  // a message was sent some other way, so drop what we were hearing
  useEffect(() => {
    if (busy) recognition.current?.abort();
  }, [busy]);

  function listen() {
    stopSpeaking(); // or Genie would hear itself
    setProblem("");
    const current = createRecognition();
    if (!current) return;
    recognition.current = current;
    current.lang = "en-IN"; // also writes Hinglish in English letters
    current.interimResults = true;

    let finalText = "";
    current.onresult = ({ results }) => {
      const all = Array.from(results);
      finalText = all.filter((result) => result.isFinal).map((result) => result[0].transcript).join("");
      onHear(all.map((result) => result[0].transcript).join(""));
    };
    current.onerror = ({ error }) => {
      finalText = "";
      if (error !== "aborted") setProblem(speechError(error));
    };
    // runs after errors too. Half-heard text is never sent, it just stays in the input.
    current.onend = () => {
      setListening(false);
      if (finalText.trim()) onDone(finalText);
    };
    current.start();
    setListening(true);
  }

  return (
    <>
      {supported && (
        <button
          type="button"
          className="mic"
          disabled={busy}
          aria-pressed={listening}
          onClick={() => (listening ? recognition.current?.stop() : listen())}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {listening ? "Listening, tap to finish" : "Speak"}
        </button>
      )}
      <p className="voice-note" role="status">
        {supported ? problem : "To talk to Genie, open this page in Chrome"}
      </p>
    </>
  );
}

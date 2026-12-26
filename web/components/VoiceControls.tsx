"use client";

import { useEffect, useRef, useState } from "react";
import { createRecognition, speechError, stopSpeaking } from "../lib/speech";

type Props = {
  busy: boolean;
  readAloud: boolean;
  onReadAloudChange: (on: boolean) => void;
  onHear: (text: string) => void; // while the user is still talking
  onDone: (text: string) => void; // the final text
};

// Only turns speech into text. What happens with that text is the same as if it was typed.
export function VoiceControls({ busy, readAloud, onReadAloudChange, onHear, onDone }: Props) {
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
    <div className="voice">
      {supported ? (
        <button
          type="button"
          disabled={busy}
          aria-pressed={listening}
          onClick={() => (listening ? recognition.current?.stop() : listen())}
        >
          {listening ? "Listening, tap to finish" : "Speak"}
        </button>
      ) : (
        <span>To talk to Genie, open this page in Chrome</span>
      )}
      <label className="check">
        <input type="checkbox" checked={readAloud} onChange={(event) => onReadAloudChange(event.target.checked)} />
        Read replies aloud
      </label>
      <span role="status">{problem}</span>
    </div>
  );
}

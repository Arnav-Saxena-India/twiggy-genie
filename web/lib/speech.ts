// TypeScript doesn't have types for this yet, so these are the parts we use.
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

// undefined in browsers without speech-to-text, like Firefox
export function createRecognition() {
  const { SpeechRecognition, webkitSpeechRecognition } = window as any;
  const Recognition = SpeechRecognition ?? webkitSpeechRecognition;
  return Recognition ? (new Recognition() as Recognition) : undefined;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Allow the microphone in your browser settings to talk to Genie",
  "audio-capture": "No microphone found",
  "no-speech": "Didn't hear anything, try again",
  network: "Speech-to-text needs an internet connection",
};
export const speechError = (code: string) => ERRORS[code] ?? "Voice didn't work, try again or type instead";

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}

export function speak(text: string) {
  stopSpeaking();
  // one sentence at a time, Chrome can cut off long text
  for (const sentence of text.split(/(?<=[.?!।])\s+|\n+/)) {
    if (!sentence.trim()) continue;
    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.lang = /[\u0900-\u097F]/.test(sentence) ? "hi-IN" : "en-IN"; // Devanagari letters
    window.speechSynthesis?.speak(utterance);
  }
}

import { type DynamicToolUIPart, getToolName, type ToolUIPart } from "ai";
import { summariseTool, WORKING } from "../lib/toolSummary";

export function ToolCard({ part }: { part: ToolUIPart | DynamicToolUIPart }) {
  const name = getToolName(part);
  let summary = WORKING[name] ?? "Working";
  let notes: string[] = [];
  let flags: string[] = [];
  if (part.state === "output-available") ({ summary, notes, flags } = summariseTool(name, part.output));
  if (part.state === "output-error") {
    summary = "Failed";
    flags = [part.errorText];
  }
  const working = part.state !== "output-available" && part.state !== "output-error";

  return (
    <details className={working ? "tool working" : "tool"}>
      <summary>
        {summary}
        {notes.map((note) => (
          <span key={note} className="note">
            {note}
          </span>
        ))}
        {flags.map((flag) => (
          <span key={flag} className="flag">
            {flag}
          </span>
        ))}
      </summary>
      <p>
        Tool: <code>{name}</code>
      </p>
      <p>Sent</p>
      <pre>{JSON.stringify(part.input ?? {}, null, 2)}</pre>
      {part.state === "output-available" && (
        <>
          <p>Returned</p>
          <pre>{JSON.stringify((part.output as any).structuredContent ?? part.output, null, 2)}</pre>
        </>
      )}
    </details>
  );
}

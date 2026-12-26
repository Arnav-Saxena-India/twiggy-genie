import { type DynamicToolUIPart, getToolName, type ToolUIPart } from "ai";
import { summariseTool } from "../lib/toolSummary";

export function ToolCard({ part }: { part: ToolUIPart | DynamicToolUIPart }) {
  const name = getToolName(part);
  let summary = "Working";
  let flags: string[] = [];
  if (part.state === "output-available") ({ summary, flags } = summariseTool(name, part.output));
  if (part.state === "output-error") {
    summary = "Failed";
    flags = [part.errorText];
  }

  return (
    <details className="tool">
      <summary>
        <code>{name}</code> {summary}
        {flags.map((flag) => (
          <span key={flag} className="flag">
            {flag}
          </span>
        ))}
      </summary>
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

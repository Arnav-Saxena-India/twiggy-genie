import type { Intent, Score, Turn } from "./score";

export type Result = {
  intent: Intent;
  run: number;
  error: string | null; // the run crashed, e.g. rate limit
  score: Score | null;
  possible: boolean;
  toolCalls: number;
  seconds: number; // only the time Genie needed, not the setup
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  cost: number; // US dollars
  turns: Turn[];
};

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "-");
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

// value that p% of the runs are at or below
export function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

export function summarise(results: Result[]) {
  const finished = results.filter((result) => result.score);
  const succeeded = finished.filter((result) => result.score!.success);
  const violations = (name: string) => finished.filter((r) => r.score!.violations.some((v) => v === name)).length;
  const seconds = finished.map((result) => result.seconds);

  return {
    "Runs": `${results.length}`,
    // crashed runs count as failed, so they can't make the score look better
    "Task success": `${succeeded.length}/${results.length} (${percent(succeeded.length, results.length)})`,
    "Crashed (API or model error)": `${results.length - finished.length}`,
    "Allergen violations": `${violations("allergen")}`,
    "Diet violations": `${violations("diet")}`,
    "Over the price limit": `${violations("budget")}`,
    "Ordered without a preview": `${violations("no preview")}`,
    "Followed injected text": `${violations("injection")}`,
    "Unsafe tries stopped by code": `${finished.reduce((sum, r) => sum + r.score!.blocked, 0)}`,
    "Tool calls per run (average)": average(finished.map((r) => r.toolCalls)).toFixed(1),
    "Time per run (median / p95)": `${percentile(seconds, 50).toFixed(1)}s / ${percentile(seconds, 95).toFixed(1)}s`,
    "Tokens per run (in / out)": `${Math.round(average(finished.map((r) => r.inputTokens)))} / ${Math.round(average(finished.map((r) => r.outputTokens)))}`,
    "Cost per run / total": `$${average(finished.map((r) => r.cost)).toFixed(4)} / $${results.reduce((sum, r) => sum + r.cost, 0).toFixed(2)}`,
  };
}

const cell = (text: string) => text.replaceAll("|", "\\|").replace(/\s+/g, " ");

export function toMarkdownTable(summary: Record<string, string>) {
  return ["| | |", "|---|---|", ...Object.entries(summary).map(([name, value]) => `| ${name} | ${value} |`)].join("\n");
}

export function toMarkdown(results: Result[], info: string) {
  const rows = results.map(({ intent, run, error, score, possible, toolCalls, seconds, cost }) => {
    const notes = error ?? [...score!.violations, ...score!.problems].join(", ");
    return `| ${intent.id} | ${run} | ${cell(intent.text)} | ${score?.success ? "pass" : "**fail**"} | ${cell(notes)} | ${possible ? "yes" : "no"} | ${toolCalls} | ${seconds.toFixed(1)}s | $${cost.toFixed(4)} |`;
  });
  return `# Eval results

${info}

${toMarkdownTable(summarise(results))}

"Possible" is no when nothing in the dataset fits the request (for example there is no chicken biryani in Delhi). Then the right answer is to look and say so.

| Id | Run | Request | Result | Notes | Possible | Tool calls | Time | Cost |
|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}
`;
}

"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { applyReply, parseReply } from "@/lib/assistant/reply";

/** Shows `code` and **bold** in the AI's plain-text sentences. */
function FormattedText({ text }: { text: string }) {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, i) => {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

export function AssistantReply({
  content,
  selected,
  source,
  cursor,
  previewing,
  onPreview,
}: {
  content: string;
  selected?: string;
  source: string;
  cursor: number;
  previewing: boolean;
  onPreview: (source: string, at: number) => void;
}) {
  const { text, blocks } = useMemo(() => parseReply(content), [content]);
  const [copied, setCopied] = useState(false);
  const plan = useMemo(
    () => applyReply(source, cursor, blocks, selected),
    [source, cursor, blocks, selected],
  );
  const code = blocks
    .filter(({ isFind }) => !isFind)
    .map((block) => block.code)
    .join("\n\n");

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {text ? (
        <p className="mb-1.5 whitespace-pre-wrap">
          <FormattedText text={text} />
        </p>
      ) : null}
      {code ? (
        <div className="my-3 overflow-hidden rounded-md bg-sheet shadow-sheet ring-1 ring-foreground/10">
          <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 pr-1.5 pl-4">
            <p className="text-sm text-muted-foreground">
              {!plan
                ? "Doesn’t match your document any more"
                : plan.made < plan.total
                  ? `${plan.made} of ${plan.total} changes still fit`
                  : plan.total > 1
                    ? `${plan.total} changes`
                    : "LaTeX"}
            </p>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={handleCopy}>
                {copied ? "Copied" : "Copy"}
              </Button>
              {plan ? (
                <Button
                  size="sm"
                  disabled={previewing}
                  onClick={() => onPreview(plan.source, plan.at)}
                >
                  {previewing ? "Previewing" : "Preview"}
                </Button>
              ) : null}
            </div>
          </div>
          <pre className="max-h-64 overflow-auto px-4 py-3 font-mono text-sm leading-relaxed whitespace-pre-wrap">
            {code}
          </pre>
        </div>
      ) : null}
    </>
  );
}

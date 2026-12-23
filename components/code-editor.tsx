"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type Ref,
} from "react";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  rectangularSelection,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  isolateHistory,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  searchKeymap,
  highlightSelectionMatches,
  openSearchPanel,
} from "@codemirror/search";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  CompletionContext,
} from "@codemirror/autocomplete";
import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { stex } from "@codemirror/legacy-modes/mode/stex";

function latexCompletions(context: CompletionContext) {
  const word = context.matchBefore(/\\[a-zA-Z]*/);
  if (!word) return null;
  if (word.from === word.to && !context.explicit) return null;

  return {
    from: word.from,
    options: [
      { label: "\\alpha", type: "variable", info: "Greek letter alpha" },
      { label: "\\beta", type: "variable", info: "Greek letter beta" },
      { label: "\\gamma", type: "variable", info: "Greek letter gamma" },
      { label: "\\theta", type: "variable", info: "Greek letter theta" },
      { label: "\\pi", type: "variable", info: "Greek letter pi" },
      { label: "\\sum", type: "keyword", info: "Summation symbol" },
      { label: "\\int", type: "keyword", info: "Integral symbol" },
      {
        label: "\\frac{}{}",
        type: "function",
        info: "Fraction \\frac{num}{den}",
      },
      { label: "\\begin{document}", type: "keyword", info: "Starts document" },
      {
        label: "\\begin{equation}",
        type: "keyword",
        info: "Math equation block",
      },
      { label: "\\item", type: "keyword", info: "List item" },
      { label: "\\section{}", type: "function", info: "Section header" },
      { label: "\\subsection{}", type: "function", info: "Subsection header" },
      { label: "\\textbf{}", type: "function", info: "Bold text" },
      { label: "\\textit{}", type: "function", info: "Italic text" },
      { label: "\\underline{}", type: "function", info: "Underline text" },
    ],
  };
}

interface Change {
  from: number;
  to: number;
  text: string;
}

export interface CodeEditorHandle {
  /** Makes a change, with any others it needs, which one undo takes back. */
  edit: (change: Change, others?: Change[]) => void;
  /** Puts the cursor on a line, counted from 1. */
  goToLine: (line: number) => void;
}

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Where the cursor or selection is. */
  onSelect?: (selection: { from: number; to: number }) => void;
  ref?: Ref<CodeEditorHandle>;
}

// Ink on paper, like the rest of the app. Commands are in red pen, and maths
// and environment names in blue.
const paperTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--foreground)",
    fontSize: "14px",
    height: "100%",
  },
  ".cm-content": {
    padding: "4px 16px 24px 0",
    lineHeight: "1.75",
    caretColor: "var(--pen)",
  },
  ".cm-line": { paddingLeft: "14px" },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--pen)",
    borderLeftWidth: "2px",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--muted-foreground)",
    border: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 6px 0 0",
    minWidth: "40px",
    fontSize: "12px",
    // The height of a line of source, so the numbers line up with it.
    lineHeight: "24.5px",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in oklab, var(--foreground) 4%, transparent)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--foreground)",
  },
  "& .cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground":
    {
      backgroundColor: "color-mix(in oklab, var(--pen) 18%, transparent)",
    },
  ".cm-selectionMatch": {
    backgroundColor: "color-mix(in oklab, var(--foreground) 10%, transparent)",
  },
  ".cm-searchMatch": { backgroundColor: "oklch(0.9 0.12 95)" },
  ".cm-searchMatch.cm-searchMatch-selected": {
    backgroundColor: "oklch(0.83 0.15 85)",
  },
  ".cm-panels": {
    backgroundColor: "var(--desk)",
    color: "var(--foreground)",
  },
  ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--border)" },
  ".cm-panel input, .cm-panel button": {
    color: "var(--foreground)",
    background: "var(--sheet)",
    border: "1px solid var(--input)",
    borderRadius: "6px",
    padding: "4px 8px",
    fontSize: "13px",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--sheet)",
    color: "var(--foreground)",
    border: "1px solid var(--border)",
    borderRadius: "6px",
    boxShadow: "var(--shadow-sheet)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--desk)",
    color: "var(--foreground)",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
  },
});

const penHighlighting = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword], color: "var(--pen)" },
  {
    tag: [
      tags.atom,
      tags.number,
      tags.special(tags.variableName),
      tags.standard(tags.variableName),
    ],
    color: "oklch(0.44 0.12 255)",
  },
  { tag: tags.bracket, color: "var(--muted-foreground)" },
  { tag: tags.comment, color: "var(--muted-foreground)", fontStyle: "italic" },
]);

export default function CodeEditor({
  value,
  onChange,
  onSelect,
  ref,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onChangeRef.current = onChange;
    onSelectRef.current = onSelect;
  }, [onChange, onSelect]);

  useImperativeHandle(
    ref,
    () => ({
      edit(change, others = []) {
        const view = viewRef.current;
        if (!view) return;
        const changes = view.state.changes(
          [change, ...others].map(({ from, to, text }) => ({
            from,
            to,
            insert: text,
          })),
        );
        const end = changes.mapPos(change.to, 1);
        view.dispatch({
          changes,
          selection: { anchor: end },
          annotations: isolateHistory.of("full"),
          effects: EditorView.scrollIntoView(end - change.text.length, {
            y: "center",
          }),
        });
        // On a phone, focusing would bring up the keyboard.
        if (window.matchMedia("(pointer: fine)").matches) view.focus();
      },
      goToLine(number) {
        const view = viewRef.current;
        if (!view) return;
        const { doc } = view.state;
        const line = doc.line(Math.min(doc.lines, Math.max(1, number)));
        view.dispatch({
          selection: { anchor: line.to },
          effects: EditorView.scrollIntoView(line.from, { y: "center" }),
        });
        if (window.matchMedia("(pointer: fine)").matches) view.focus();
      },
    }),
    [],
  );

  const openFind = useCallback(() => {
    if (viewRef.current) {
      openSearchPanel(viewRef.current);
    }
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        drawSelection(),
        rectangularSelection(),
        highlightSelectionMatches(),
        history(),
        closeBrackets(),
        autocompletion({ override: [latexCompletions] }),
        StreamLanguage.define(stex),
        syntaxHighlighting(penHighlighting),
        paperTheme,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.docChanged || update.selectionSet) {
            const { from, to } = update.state.selection.main;
            onSelectRef.current?.({ from, to });
          }
        }),
        EditorView.lineWrapping,
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentValue = view.state.doc.toString();
    if (value !== currentValue) {
      view.dispatch({
        changes: {
          from: 0,
          to: currentValue.length,
          insert: value,
        },
      });
    }
  }, [value]);

  // Expose openFind to parent
  useEffect(() => {
    const el = containerRef.current;
    if (el) {
      (el as HTMLDivElement & { openFind?: () => void }).openFind = openFind;
    }
  }, [openFind]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full [&_.cm-editor]:h-full [&_.cm-editor]:outline-none"
    />
  );
}

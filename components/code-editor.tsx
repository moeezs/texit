"use client";

import { useEffect, useRef, useCallback } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, rectangularSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from "@codemirror/search";
import { autocompletion, closeBrackets, closeBracketsKeymap, CompletionContext } from "@codemirror/autocomplete";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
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
      { label: "\\frac{}{}", type: "function", info: "Fraction \\frac{num}{den}" },
      { label: "\\begin{document}", type: "keyword", info: "Starts document" },
      { label: "\\begin{equation}", type: "keyword", info: "Math equation block" },
      { label: "\\item", type: "keyword", info: "List item" },
      { label: "\\section{}", type: "function", info: "Section header" },
      { label: "\\subsection{}", type: "function", info: "Subsection header" },
      { label: "\\textbf{}", type: "function", info: "Bold text" },
      { label: "\\textit{}", type: "function", info: "Italic text" },
      { label: "\\underline{}", type: "function", info: "Underline text" }
    ]
  };
}

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
}

// White ink on a black sheet, like the demo on the landing page.
const inkTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "transparent",
      color: "oklch(0.96 0.003 260)",
      fontSize: "14px",
      height: "100%",
    },
    ".cm-content": {
      padding: "12px 0",
      lineHeight: "1.7",
      caretColor: "white",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "white",
      borderLeftWidth: "2px",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "oklch(0.6 0.01 260)",
      border: "none",
      paddingLeft: "8px",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      padding: "0 10px 0 4px",
      minWidth: "32px",
    },
    ".cm-activeLine": { backgroundColor: "oklch(1 0 0 / 5%)" },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "white",
    },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
      backgroundColor: "oklch(0.51 0.19 27 / 55%) !important",
    },
    ".cm-selectionMatch": { backgroundColor: "oklch(1 0 0 / 14%)" },
    ".cm-searchMatch": {
      backgroundColor: "oklch(0.8 0.15 80 / 30%)",
      outline: "1px solid oklch(0.8 0.15 80 / 50%)",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: "oklch(0.8 0.15 80 / 50%)",
    },
    ".cm-panels": {
      backgroundColor: "oklch(0.27 0.008 260)",
      color: "white",
      border: "none",
    },
    ".cm-panel input, .cm-panel button": {
      color: "white",
      background: "oklch(0.2 0.008 260)",
      border: "1px solid oklch(1 0 0 / 25%)",
      borderRadius: "6px",
      padding: "4px 8px",
      fontSize: "13px",
    },
    ".cm-tooltip": {
      backgroundColor: "oklch(0.27 0.008 260)",
      color: "white",
      border: "1px solid oklch(1 0 0 / 20%)",
      borderRadius: "6px",
    },
    ".cm-tooltip-autocomplete ul li[aria-selected]": {
      backgroundColor: "oklch(0.51 0.19 27)",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
    },
  },
  { dark: true }
);

const inkHighlighting = HighlightStyle.define([
  { tag: [tags.tagName, tags.keyword], color: "oklch(0.78 0.12 27)" },
  {
    tag: [
      tags.atom,
      tags.number,
      tags.special(tags.variableName),
      tags.standard(tags.variableName),
    ],
    color: "oklch(0.84 0.08 220)",
  },
  { tag: tags.bracket, color: "oklch(0.72 0.01 260)" },
  { tag: tags.comment, color: "oklch(0.64 0.01 260)", fontStyle: "italic" },
]);

export default function CodeEditor({ value, onChange }: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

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
        syntaxHighlighting(inkHighlighting),
        inkTheme,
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

"use client";

import {
  useState,
  useCallback,
  useRef,
  useEffect,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  useMemo,
} from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import SnippetPreview from "@/components/snippet-preview";
import PdfView from "@/components/pdf-view";
import CodeEditor, { type CodeEditorHandle } from "@/components/code-editor";
import {
  ArrowUp,
  Loader2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  X,
} from "lucide-react";
import {
  parseReply,
  planEdit,
  type Edit,
} from "@/lib/assistant/reply";
import { newFigures } from "@/lib/assistant/clean";
import { compileLatex } from "@/lib/tex/compiler";
import { usePdf } from "@/lib/tex/use-pdf";
import { isBlank } from "@/lib/tex/document";
import type { TexProblem } from "@/lib/tex/errors";
import { addPackages, missingPackages } from "@/lib/tex/packages";
import { useAutosave, type SaveStatus } from "@/lib/use-autosave";
import { WELCOME_MESSAGE } from "@/lib/editor-defaults";
import { pdfToImages } from "@/lib/pdf-to-images";
import { saveThumbnail } from "@/lib/thumbnails";
import { resizeImage } from "@/lib/resize-image";
import {
  ACCEPTED_FILES,
  MAX_ATTACHMENTS,
  resolveMimeType,
} from "@/lib/uploads";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  metadata?: {
    attachments?: { id?: string; name: string; type: string; url?: string }[];
    replaces?: string;
  };
}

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

const EDIT_LABELS: Record<Edit["kind"], [string, string]> = {
  insert: ["Insert", "Inserted"],
  replace: ["Replace", "Replaced"],
  selection: ["Replace selection", "Replaced"],
  document: ["Replace document", "Replaced"],
};

interface Range {
  from: number;
  to: number;
}

function SnippetBox({
  code,
  find,
  source,
  selection,
  userText,
  canCompile,
  onCheck,
  onEdit,
  onAsk,
}: {
  code: string;
  find?: string;
  source: string;
  selection: Range;
  userText: string;
  canCompile: boolean;
  onCheck: (edit: Edit) => Promise<TexProblem | null>;
  onEdit: (edit: Edit) => void;
  onAsk: (prompt: string) => void;
}) {
  const edit = useMemo(
    () => planEdit(source, selection, code, find),
    [source, selection, code, find],
  );
  const [done, setDone] = useState("");
  const [checking, setChecking] = useState(false);
  const [breaks, setBreaks] = useState<TexProblem | null>(null);
  // Only for rewrites, and only as it was before the change went in.
  const [figures] = useState(() =>
    edit?.kind === "replace" || edit?.kind === "selection"
      ? newFigures(code, `${source}\n${userText}`)
      : [],
  );

  // The document may change while the edit is being checked.
  const latest = useRef({ edit, onEdit });
  useEffect(() => {
    latest.current = { edit, onEdit };
  });

  const handleEdit = async (check: boolean) => {
    if (!edit) return;
    if (check) {
      setChecking(true);
      const problem = await onCheck(edit);
      setChecking(false);
      setBreaks(problem);
      if (problem) return;
    }
    setBreaks(null);
    if (!latest.current.edit) return;
    latest.current.onEdit(latest.current.edit);
    setDone(EDIT_LABELS[edit.kind][1]);
    setTimeout(() => setDone(""), 2000);
  };

  const [view, setView] = useState<"code" | "render">("render");
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-3 overflow-hidden rounded-md bg-sheet shadow-sheet ring-1 ring-foreground/10">
      <div className="flex items-center justify-between border-b border-border px-1.5 py-1.5">
        <Segments
          label="Show"
          value={view}
          onChange={setView}
          options={[
            ["render", "Typeset"],
            ["code", "Source"],
          ]}
        />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={handleCopy}>
            {copied ? "Copied" : "Copy"}
          </Button>
          {edit || done ? (
            <Button
              size="sm"
              onClick={() => void handleEdit(true)}
              disabled={Boolean(done) || checking}
            >
              {checking
                ? "Checking…"
                : done || (edit && EDIT_LABELS[edit.kind][0])}
            </Button>
          ) : null}
        </div>
      </div>
      {breaks ? (
        <div role="alert" className="border-b border-border px-4 py-3 text-sm">
          <p>
            <span className="font-medium text-destructive">
              Not added, because it would break your document.
            </span>{" "}
            {breaks.message}
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              onClick={() =>
                onAsk(
                  `Your last LaTeX doesn't compile in my document. The error is: ${breaks.message} Please fix it.`,
                )
              }
            >
              Ask for a fix
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleEdit(false)}
            >
              Add anyway
            </Button>
          </div>
        </div>
      ) : null}
      {figures.length ? (
        <p role="note" className="border-b border-border px-4 py-2.5 text-sm">
          <span className="font-medium text-destructive">Check these:</span>{" "}
          {figures.join(", ")}. {figures.length > 1 ? "They aren’t" : "It isn’t"}{" "}
          in your document, so the AI may have made{" "}
          {figures.length > 1 ? "them" : "it"} up.
        </p>
      ) : null}
      <div className="overflow-x-auto px-4 py-3">
        {view === "code" ? (
          <pre className="font-mono text-sm leading-relaxed whitespace-pre-wrap">
            {code}
          </pre>
        ) : (
          <SnippetPreview
            code={code}
            source={source}
            edit={edit}
            canCompile={canCompile}
          />
        )}
      </div>
    </div>
  );
}

function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex rounded-lg bg-foreground/7 p-0.5 ${className}`}
    >
      {options.map(([option, text]) => (
        <button
          key={option}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className="flex-1 rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-sheet aria-pressed:text-foreground aria-pressed:shadow-sheet"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus;
  onRetry: () => void;
}) {
  return (
    <span role="status" className="text-sm whitespace-nowrap">
      {status === "error" ? (
        <button onClick={onRetry} className="text-destructive hover:underline">
          Not saved. Retry
        </button>
      ) : (
        <span className="hidden text-muted-foreground sm:inline">
          {status === "saved" ? "Saved" : "Saving…"}
        </span>
      )}
    </span>
  );
}

const DEFAULT_PAGE_WIDTH = 816;
const CHECK_MS = 10_000;

function ProblemBar({
  problem,
  stale,
  onShow,
  onAddPackage,
}: {
  problem: TexProblem;
  stale: boolean;
  onShow: (line: number) => void;
  onAddPackage?: () => void;
}) {
  const { line, message } = problem;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-sheet px-4 py-2.5 text-sm"
    >
      <p className="min-w-52 flex-1">
        {line ? (
          <span className="font-medium text-destructive">Line {line}. </span>
        ) : null}
        {message}
        {stale ? (
          <span className="text-muted-foreground">
            {" "}
            Showing the last version that worked.
          </span>
        ) : null}
      </p>
      <div className="flex gap-2">
        {line ? (
          <Button variant="outline" size="sm" onClick={() => onShow(line)}>
            Go to line
          </Button>
        ) : null}
        {onAddPackage ? (
          <Button size="sm" onClick={onAddPackage}>
            Add package
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export default function EditorPage() {
  const params = useParams<{ id: string | string[] }>();
  const router = useRouter();
  const routeProjectId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [prompt, setPrompt] = useState("");
  const [latexCode, setLatexCode] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [chosenZoom, setChosenZoom] = useState<number | null>(null);
  const [paneWidth, setPaneWidth] = useState(0);
  const [pageWidth, setPageWidth] = useState(DEFAULT_PAGE_WIDTH);
  const pdfZoom =
    chosenZoom ?? (paneWidth ? Math.min(1, paneWidth / pageWidth) : 1);
  const [mobilePane, setMobilePane] = useState<"write" | "page">("write");
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const [projectId, setProjectId] = useState(
    routeProjectId && routeProjectId !== "new" ? routeProjectId : "",
  );
  const [projectTitle, setProjectTitle] = useState("Untitled document");
  const [loadingProject, setLoadingProject] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [threads, setThreads] = useState<
    { id: string; title: string; updated_at: string }[]
  >([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: WELCOME_MESSAGE,
    },
  ]);
  const { saveStatus, saveNow, markSaved } = useAutosave(projectId, latexCode);
  const { pdf, problem, offline, busy, compile } = usePdf(
    latexCode,
    !loadingProject && paneWidth > 0,
  );
  const [exporting, setExporting] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<CodeEditorHandle>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<Range>({ from: 0, to: 0 });
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [verticalSplitRatio, setVerticalSplitRatio] = useState(0.4);
  const isDraggingHoriz = useRef(false);
  const isDraggingVert = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const leftPaneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, generating]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapProject() {
      if (!routeProjectId) {
        return;
      }

      setLoadingProject(true);
      setErrorMessage("");

      if (routeProjectId === "new") {
        const createResponse = await fetch("/api/projects", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        });

        if (createResponse.status === 401) {
          if (!cancelled) router.replace("/login");
          return;
        }

        const createPayload = (await createResponse
          .json()
          .catch(() => null)) as {
          error?: string;
          project?: { id: string };
        } | null;

        if (!createResponse.ok || !createPayload?.project) {
          if (!cancelled) {
            setErrorMessage(
              createPayload?.error ?? "Failed to create project.",
            );
            setLoadingProject(false);
          }
          return;
        }

        if (!cancelled) {
          router.replace(`/editor/${createPayload.project.id}`);
        }
        return;
      }

      const response = await fetch(`/api/projects/${routeProjectId}`, {
        credentials: "include",
      });

      if (response.status === 401) {
        if (!cancelled) router.replace("/login");
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        project?: {
          id: string;
          title: string;
          latexContent: string;
          threadId: string | null;
          threads: { id: string; title: string; updated_at: string }[];
          messages: ChatMessage[];
        };
      } | null;

      if (!response.ok || !payload?.project) {
        if (!cancelled) {
          setErrorMessage(payload?.error ?? "Failed to load project.");
          setLoadingProject(false);
        }
        return;
      }

      if (!cancelled) {
        setProjectId(payload.project.id);
        setProjectTitle(payload.project.title);
        setLatexCode(payload.project.latexContent || "");
        markSaved(payload.project.latexContent || "");
        setThreads(payload.project.threads || []);
        setActiveThreadId(payload.project.threadId);
        setMessages(
          payload.project.messages.length
            ? payload.project.messages
            : [
                {
                  id: "welcome",
                  role: "assistant",
                  content: WELCOME_MESSAGE,
                },
              ],
        );
        setLoadingProject(false);
      }
    }

    void bootstrapProject();

    return () => {
      cancelled = true;
    };
  }, [routeProjectId, router, markSaved]);

  const handleGenerate = useCallback(async () => {
    if ((!prompt.trim() && pendingFiles.length === 0) || !projectId) return;
    // Enter still works while a reply is on its way, and would use up another.
    if (generating) return;

    const currentPrompt = prompt;
    const currentFiles = [...pendingFiles];

    setPrompt("");
    setPendingFiles([]);
    setGenerating(true);
    setErrorMessage("");

    const optimisticTempId = `temp-${Date.now()}`;
    const optimisticMessage: ChatMessage = {
      id: optimisticTempId,
      role: "user",
      content: currentPrompt,
      metadata: {
        attachments: currentFiles.map((f) => ({
          id: `temp-asset-${Math.random()}`,
          name: f.name,
          type: f.type,
          url: URL.createObjectURL(f),
        })),
      },
    };

    setMessages((prev) => [...prev, optimisticMessage]);

    try {
      const attachmentsMeta: {
        id?: string;
        name: string;
        type: string;
        url?: string;
      }[] = [];

      for (const file of currentFiles) {
        const formData = new FormData();
        formData.append("file", await resizeImage(file));

        const uploadRes = await fetch(
          `/api/projects/${projectId}/attachments`,
          {
            method: "POST",
            body: formData,
          },
        );

        const uploadPayload = (await uploadRes.json().catch(() => null)) as {
          error?: string;
          asset?: { id: string };
        } | null;
        if (!uploadRes.ok || !uploadPayload?.asset?.id) {
          throw new Error(
            uploadPayload?.error || `Failed to upload ${file.name}`,
          );
        }
        attachmentsMeta.push({
          id: uploadPayload.asset.id,
          name: file.name,
          type: file.type,
        });
      }

      const response = await fetch(`/api/projects/${projectId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: currentPrompt,
          threadId: activeThreadId || "new",
          attachmentIds: attachmentsMeta.map((a) => a.id),
          document: {
            source: latexCode,
            ...selection,
            ...(problem && {
              problem: `${problem.line ? `Line ${problem.line}: ` : ""}${problem.message}`,
            }),
          },
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        threadId?: string;
        messages?: ChatMessage[];
      } | null;
      const returnedMessages = payload?.messages;

      if (!response.ok || !returnedMessages) {
        throw new Error(payload?.error ?? "Failed to send message.");
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticTempId),
        ...returnedMessages,
      ]);

      if (payload?.threadId && payload.threadId !== activeThreadId) {
        setActiveThreadId(payload.threadId);
        setThreads((prev) => {
          if (prev.find((t) => t.id === payload.threadId)) return prev;
          return [
            {
              id: payload.threadId!,
              title: "Project Assistant",
              updated_at: new Date().toISOString(),
            },
            ...prev,
          ];
        });
      }
    } catch (err: unknown) {
      const error = err as Error;
      setMessages((prev) => prev.filter((m) => m.id !== optimisticTempId));
      setPrompt(currentPrompt);
      setPendingFiles(currentFiles);
      setErrorMessage(error.message || "An error occurred");
    } finally {
      setGenerating(false);
    }
  }, [
    projectId,
    prompt,
    pendingFiles,
    activeThreadId,
    generating,
    latexCode,
    selection,
    problem,
  ]);

  const addFiles = async (files: File[]) => {
    if (!projectId || files.length === 0) return;
    setErrorMessage("");

    const slots = MAX_ATTACHMENTS - pendingFiles.length;
    const added: File[] = [];
    for (const file of files) {
      if (added.length >= slots) {
        setErrorMessage(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        break;
      }
      if (file.type === "application/pdf") {
        try {
          const { images, pageCount } = await pdfToImages(
            file,
            slots - added.length,
          );
          added.push(...images);
          if (pageCount > images.length) {
            setErrorMessage(
              `Only the first ${images.length} of ${pageCount} pages were attached.`,
            );
          }
        } catch {
          setErrorMessage("Couldn't open that PDF.");
        }
      } else if (resolveMimeType(file.name, file.type)) {
        added.push(file);
      } else {
        setErrorMessage(
          "Only PNG, JPEG, WebP, PDF and text files are supported.",
        );
      }
    }
    setPendingFiles((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENTS));
  };

  const handlePaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    // Text copied from Word or Excel comes with a picture of itself.
    if (!files.length || event.clipboardData.getData("text/plain")) return;
    event.preventDefault();
    void addFiles(files);
  };

  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setDraggingFiles(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setDraggingFiles(false);
      }
    },
    onDrop: (event: DragEvent) => {
      setDraggingFiles(false);
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      void addFiles([...event.dataTransfer.files]);
    },
  };

  const handleThreadSwitch = async (threadId: string) => {
    if (threadId === activeThreadId) return;

    if (threadId === "new") {
      setActiveThreadId(null);
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: WELCOME_MESSAGE,
        },
      ]);
      return;
    }

    setActiveThreadId(threadId);
    setLoadingThread(true);
    setErrorMessage("");

    const res = await fetch(
      `/api/projects/${projectId}/messages?threadId=${threadId}`,
    );
    const payload = (await res.json().catch(() => null)) as {
      error?: string;
      messages?: ChatMessage[];
    } | null;

    setLoadingThread(false);

    if (!res.ok || !payload?.messages) {
      setErrorMessage(payload?.error ?? "Failed to load chat history.");
      return;
    }

    setMessages(
      payload.messages.length
        ? payload.messages
        : [{ id: "welcome", role: "assistant", content: WELCOME_MESSAGE }],
    );
  };

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(latexCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [latexCode]);

  const handleSaveTitle = useCallback(async () => {
    if (!projectId || !projectTitle.trim()) return;

    const response = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: projectTitle.trim(),
      }),
    }).catch(() => null);

    if (!response?.ok) {
      setErrorMessage("Failed to save project title.");
    }
  }, [projectId, projectTitle]);

  useEffect(() => {
    const pane = previewPaneRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(pane);
      const room =
        pane.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      setPaneWidth(Math.max(0, room));
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  const keepThumbnail = useCallback(
    (page: HTMLCanvasElement) =>
      void saveThumbnail(projectId, page).catch(() => {}),
    [projectId],
  );

  const handleDownload = useCallback(async () => {
    setExporting(true);
    const data = await compile();
    setExporting(false);
    if (!data) {
      setMobilePane("page");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([data], { type: "application/pdf" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${projectTitle.trim().replace(/[\\/:*?"<>|]+/g, "-") || "Untitled document"}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, [compile, projectTitle]);

  // The browser would print the editor, not the document.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "p" || !(event.metaKey || event.ctrlKey)) return;
      if (event.shiftKey || event.altKey) return;
      event.preventDefault();
      void handleDownload();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleDownload]);

  const handleShowLine = (line: number) => {
    setMobilePane("write");
    setShowLeftPanel(true);
    requestAnimationFrame(() => editorRef.current?.goToLine(line));
  };

  const packagesFor = (edit: Edit) => {
    const packages =
      edit.kind === "document"
        ? null
        : addPackages(latexCode, missingPackages(latexCode, edit.text));
    return packages && (packages.from < edit.from || packages.from > edit.to)
      ? [packages]
      : [];
  };

  const handleEdit = (edit: Edit) =>
    editorRef.current?.edit(edit, packagesFor(edit));

  /** What would go wrong, if the document compiles now and wouldn't after. */
  const checkEdit = async (edit: Edit) => {
    if (!pdf || problem || offline) return null;
    const edited = [edit, ...packagesFor(edit)]
      .toSorted((a, b) => b.from - a.from)
      .reduce(
        (text, change) =>
          text.slice(0, change.from) + change.text + text.slice(change.to),
        latexCode,
      );
    const outcome = await Promise.race([
      compileLatex(edited).catch(() => null),
      new Promise<null>((resolve) => setTimeout(resolve, CHECK_MS, null)),
    ]);
    return outcome && "problem" in outcome ? outcome.problem : null;
  };

  const askFor = (text: string) => {
    setPrompt(text);
    promptRef.current?.focus();
  };

  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");

  const missingPackage = problem?.addPackage
    ? addPackages(latexCode, [problem.addPackage])
    : null;

  const changeZoom = (step: number) =>
    setChosenZoom(
      Math.min(3, Math.max(0.25, Math.round((pdfZoom + step) * 4) / 4)),
    );

  const handleMouseUpGlobal = useCallback(() => {
    isDraggingHoriz.current = false;
    isDraggingVert.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  const handleMouseMoveGlobal = useCallback((e: globalThis.MouseEvent) => {
    if (isDraggingHoriz.current && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const ratio = x / rect.width;
      setSplitRatio(Math.min(0.75, Math.max(0.25, ratio)));
    } else if (isDraggingVert.current && leftPaneRef.current) {
      const rect = leftPaneRef.current.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const ratio = y / rect.height;
      setVerticalSplitRatio(Math.min(0.8, Math.max(0.2, ratio)));
    }
  }, []);

  useEffect(() => {
    document.addEventListener("mousemove", handleMouseMoveGlobal);
    document.addEventListener("mouseup", handleMouseUpGlobal);
    return () => {
      document.removeEventListener("mousemove", handleMouseMoveGlobal);
      document.removeEventListener("mouseup", handleMouseUpGlobal);
    };
  }, [handleMouseMoveGlobal, handleMouseUpGlobal]);

  const handleMouseDownHoriz = (e: ReactMouseEvent) => {
    e.preventDefault();
    isDraggingHoriz.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleMouseDownVert = (e: ReactMouseEvent) => {
    e.preventDefault();
    isDraggingVert.current = true;
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  };

  const renderReply = ({ content, metadata }: ChatMessage) =>
    parseReply(content).map((part, index) =>
      part.type === "code" ? (
        <SnippetBox
          key={index}
          code={part.code}
          find={part.find ?? metadata?.replaces}
          source={latexCode}
          selection={selection}
          userText={userText}
          canCompile={!offline && Boolean(pdf || problem)}
          onCheck={checkEdit}
          onEdit={handleEdit}
          onAsk={askFor}
        />
      ) : (
        <p key={index} className="mb-1.5 whitespace-pre-wrap">
          <FormattedText text={part.text} />
        </p>
      ),
    );

  const selectedLines =
    selection.to > selection.from
      ? latexCode.slice(selection.from, selection.to).trim().split("\n").length
      : 0;

  return (
    <div className="grain flex h-dvh flex-col bg-background">
      <header className="shrink-0 border-b border-border">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Link
              href="/dashboard"
              aria-label="Your documents"
              className="shrink-0"
            >
              <Logo className="size-8" />
            </Link>
            <input
              type="text"
              aria-label="Document name"
              className="font-tex field-sizing-content max-w-md min-w-20 truncate rounded-sm bg-transparent px-1.5 py-1 text-xl outline-none hover:bg-foreground/5 focus:bg-sheet focus:ring-1 focus:ring-ring"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              onBlur={() => void handleSaveTitle()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder="Untitled document"
            />
            {!loadingProject && projectId ? (
              <SaveIndicator status={saveStatus} onRetry={saveNow} />
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 md:flex">
              <div className="flex items-center text-sm">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Zoom out"
                  onClick={() => changeZoom(-0.25)}
                >
                  <Minus />
                </Button>
                <button
                  onClick={() => setChosenZoom(null)}
                  title="Fit to width"
                  className="w-11 text-center tabular-nums"
                >
                  {Math.round(pdfZoom * 100)}%
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Zoom in"
                  onClick={() => changeZoom(0.25)}
                >
                  <Plus />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-9"
                onClick={() => setShowLeftPanel(!showLeftPanel)}
                aria-label={showLeftPanel ? "Hide editor" : "Show editor"}
                title={showLeftPanel ? "Hide editor" : "Show editor"}
              >
                {showLeftPanel ? <PanelLeftClose /> : <PanelLeftOpen />}
              </Button>
            </div>
            <Button
              variant="pen"
              className="h-9 px-3"
              onClick={() => void handleDownload()}
              disabled={loadingProject || exporting || isBlank(latexCode)}
            >
              {exporting ? <Loader2 className="animate-spin" /> : null}
              <span className="hidden sm:inline">Download PDF</span>
              <span className="sm:hidden">PDF</span>
            </Button>
          </div>
        </div>

        <Segments
          label="View"
          className="mx-3 mb-2.5 md:hidden"
          value={mobilePane}
          onChange={setMobilePane}
          options={[
            ["write", "Write"],
            ["page", "Preview"],
          ]}
        />
      </header>

      <div
        className="relative flex flex-1 overflow-hidden"
        ref={containerRef}
        style={{ "--split": `${splitRatio * 100}%` } as CSSProperties}
      >
        <div
          ref={leftPaneRef}
          className={`w-full min-w-0 flex-col md:w-[var(--split)] ${
            mobilePane === "write" ? "flex" : "hidden"
          } ${showLeftPanel ? "md:flex" : "md:hidden"}`}
        >
          <section
            aria-label="Assistant"
            className="relative flex min-h-0 flex-col"
            {...dropHandlers}
            style={{ height: `${verticalSplitRatio * 100}%` }}
          >
            {draggingFiles ? (
              <p className="font-tex pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-pen bg-sheet/95 text-xl">
                Drop it here
              </p>
            ) : null}
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <h2 className="font-tex text-lg">Assistant</h2>
              <select
                aria-label="Chat"
                className="max-w-40 cursor-pointer truncate rounded-sm bg-transparent text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={activeThreadId || "new"}
                onChange={(e) => void handleThreadSwitch(e.target.value)}
              >
                <option value="new">New chat</option>
                {threads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {new Date(t.updated_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    chat
                  </option>
                ))}
              </select>
            </div>
            {errorMessage ? (
              <p role="alert" className="px-4 pb-1 text-sm text-destructive">
                {errorMessage}
              </p>
            ) : null}

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-2 text-[0.9375rem] leading-relaxed">
              {loadingThread ? (
                <Loader2 className="mx-auto my-6 size-5 animate-spin text-muted-foreground" />
              ) : (
                messages.map((msg) =>
                  msg.role === "assistant" ? (
                    <div key={msg.id}>{renderReply(msg)}</div>
                  ) : (
                    <div
                      key={msg.id}
                      className="ml-auto w-fit max-w-[85%] rounded-lg bg-desk px-4 py-2.5"
                    >
                      {msg.metadata?.attachments?.length ? (
                        <div className="mb-2 flex flex-wrap gap-2">
                          {msg.metadata.attachments.map((att, i) =>
                            att.type?.startsWith("image/") ? (
                              <img
                                key={i}
                                src={
                                  att.url ||
                                  `/api/projects/${projectId}/attachments/${att.id}`
                                }
                                alt={att.name}
                                className="max-h-40 max-w-48 rounded-sm object-cover"
                              />
                            ) : (
                              <span
                                key={i}
                                className="flex max-w-48 items-center gap-1 text-sm"
                              >
                                <Paperclip className="size-3.5 shrink-0" />
                                <span className="truncate">{att.name}</span>
                              </span>
                            ),
                          )}
                        </div>
                      ) : null}
                      <span className="whitespace-pre-wrap">{msg.content}</span>
                    </div>
                  ),
                )
              )}
              {generating ? (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Writing
                </p>
              ) : null}
              <div ref={chatEndRef} />
            </div>

            <div className="px-3 pt-1 pb-3">
              {pendingFiles.length > 0 ? (
                <div className="mb-2 flex gap-2 px-1">
                  {pendingFiles.map((file, i) => (
                    <div key={i} className="relative size-14">
                      <div className="size-full overflow-hidden rounded-sm border border-border bg-sheet">
                        {file.type.startsWith("image/") ? (
                          <img
                            src={URL.createObjectURL(file)}
                            alt={file.name}
                            className="size-full object-cover"
                          />
                        ) : (
                          <span className="block p-1 text-xs leading-tight break-all">
                            {file.name.length > 15
                              ? `${file.name.slice(0, 12)}...`
                              : file.name}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() =>
                          setPendingFiles((prev) =>
                            prev.filter((_, index) => index !== i),
                          )
                        }
                        className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-foreground text-background"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="flex items-end gap-1 rounded-lg border border-input bg-sheet p-1.5 transition-colors focus-within:border-foreground">
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  multiple
                  accept={ACCEPTED_FILES}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    // So that picking the same file again still counts.
                    e.target.value = "";
                    void addFiles(files);
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 text-muted-foreground"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach an image, PDF or text file"
                  title="Attach an image, PDF or text file"
                >
                  <Paperclip />
                </Button>
                <Textarea
                  ref={promptRef}
                  id="ai-prompt"
                  aria-label="Ask the assistant"
                  placeholder="Ask for a table, a matrix, a proof layout"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onPaste={handlePaste}
                  className="max-h-[120px] min-h-9 flex-1 resize-none border-0 px-1.5 py-1.5 focus-visible:ring-0 md:text-[0.9375rem]"
                  rows={1}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleGenerate();
                    }
                  }}
                />
                <Button
                  size="icon"
                  className="size-9"
                  aria-label="Send"
                  onClick={() => void handleGenerate()}
                  disabled={
                    loadingProject ||
                    generating ||
                    (!prompt.trim() && pendingFiles.length === 0)
                  }
                >
                  <ArrowUp />
                </Button>
              </div>
              <p className="mt-1.5 px-1 text-xs text-muted-foreground">
                {selectedLines
                  ? `Asking about the ${selectedLines === 1 ? "line" : `${selectedLines} lines`} you selected. `
                  : ""}
                Your document is sent to Groq’s AI with each message.
              </p>
            </div>
          </section>

          <div
            className="z-10 -my-1 hidden h-2 shrink-0 cursor-row-resize transition-colors hover:bg-pen/50 active:bg-pen md:block"
            onMouseDown={handleMouseDownVert}
          />

          <section
            aria-label="LaTeX source"
            className="flex min-h-0 flex-1 flex-col border-t border-border bg-sheet"
          >
            <div className="flex shrink-0 items-center justify-between py-1.5 pr-2 pl-4 text-sm text-muted-foreground">
              <span>
                {latexCode.split("\n").length}{" "}
                {latexCode.includes("\n") ? "lines" : "line"}
              </span>
              <button
                onClick={handleCopy}
                className="rounded-md px-2.5 py-1 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {copied ? "Copied" : "Copy source"}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {loadingProject ? (
                <p className="flex items-center gap-2 px-4 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Opening your
                  document
                </p>
              ) : (
                <CodeEditor
                  ref={editorRef}
                  value={latexCode}
                  onChange={setLatexCode}
                  onSelect={setSelection}
                />
              )}
            </div>
          </section>
        </div>

        {showLeftPanel ? (
          <div
            className="z-10 -mx-1 hidden w-2 shrink-0 cursor-col-resize transition-colors hover:bg-pen/50 active:bg-pen md:block"
            onMouseDown={handleMouseDownHoriz}
          />
        ) : null}

        <div
          className={`min-w-0 flex-1 flex-col bg-desk md:flex ${
            mobilePane === "page" ? "flex" : "hidden"
          }`}
        >
          {problem ? (
            <ProblemBar
              problem={problem}
              stale={Boolean(pdf)}
              onShow={handleShowLine}
              onAddPackage={
                missingPackage
                  ? () => editorRef.current?.edit(missingPackage)
                  : undefined
              }
            />
          ) : null}
          {offline ? (
            <div
              role="alert"
              className="flex items-center gap-4 border-b border-border bg-sheet px-4 py-2.5 text-sm"
            >
              <p className="flex-1">
                Couldn’t load LaTeX. Check your connection. Your writing is
                still being saved.
              </p>
              <Button size="sm" onClick={() => void compile()}>
                Try again
              </Button>
            </div>
          ) : null}
          <div
            ref={previewPaneRef}
            aria-label="Page"
            aria-busy={busy}
            className="grain min-h-0 flex-1 overflow-auto p-4 sm:p-8"
          >
            <div className="w-max min-w-full">
              {pdf ? (
                <PdfView
                  data={pdf}
                  zoom={pdfZoom}
                  onPageWidth={setPageWidth}
                  onFirstPage={keepThumbnail}
                />
              ) : (
                <div
                  className="mx-auto bg-white p-[8%] text-muted-foreground shadow-lifted"
                  style={{
                    width: DEFAULT_PAGE_WIDTH * pdfZoom,
                    aspectRatio: "8.5 / 11",
                  }}
                >
                  {loadingProject || problem || offline ? null : isBlank(
                      latexCode,
                    ) ? (
                    <p>This page is blank. Type some LaTeX to fill it.</p>
                  ) : (
                    <p className="flex items-start gap-2">
                      <Loader2 className="mt-1 size-4 shrink-0 animate-spin" />
                      Setting up LaTeX. The first time can take a little while.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

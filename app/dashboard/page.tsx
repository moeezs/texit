"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { AppHeader } from "@/components/app-header";
import LatexRenderer from "@/components/latex-renderer";
import { Button } from "@/components/ui/button";
import { Loader2, MoreHorizontal, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  clearThumbnails,
  deleteThumbnail,
  loadThumbnails,
} from "@/lib/thumbnails";

interface ProjectCard {
  id: string;
  title: string;
  snippet: string;
  updatedAt: string;
}

function Thumbnail({ project, src }: { project: ProjectCard; src?: string }) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className="size-full bg-white object-cover object-top p-0!"
      />
    );
  }
  const onlyPreamble =
    project.snippet.includes("\\documentclass") &&
    !project.snippet.includes("\\begin{document}");
  return (
    <div inert>
      {onlyPreamble ? (
        <p className="font-tex text-center text-[6cqw]">{project.title}</p>
      ) : (
        <LatexRenderer content={project.snippet} />
      )}
    </div>
  );
}

function formatRelativeDate(value: string) {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) {
    return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;

  const diffWeeks = Math.floor(diffDays / 7);
  return `${diffWeeks} week${diffWeeks === 1 ? "" : "s"} ago`;
}

export default function DashboardPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [renameProject, setRenameProject] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [renameNewTitle, setRenameNewTitle] = useState("");
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects() {
      setLoadingProjects(true);
      setErrorMessage("");

      const response = await fetch("/api/projects", {
        credentials: "include",
      });

      if (response.status === 401) {
        if (!cancelled) router.push("/login");
        return;
      }
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        projects?: ProjectCard[];
      } | null;

      if (!response.ok) {
        if (!cancelled) {
          setErrorMessage(payload?.error ?? "Failed to load your documents.");
          setLoadingProjects(false);
        }
        return;
      }

      if (!cancelled) {
        const loaded = payload?.projects ?? [];
        const pictures = await loadThumbnails(loaded.map((p) => p.id)).catch(
          () => ({}),
        );
        if (cancelled) return;
        setThumbnails(pictures);
        setProjects(loaded);
        setLoadingProjects(false);
      }
    }

    void loadProjects();

    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(
    () => () => Object.values(thumbnails).forEach(URL.revokeObjectURL),
    [thumbnails],
  );

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter(
      (project) =>
        project.title.toLowerCase().includes(q) ||
        project.snippet.toLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const handleCreateProject = async () => {
    setActionLoading(true);
    setErrorMessage("");

    const response = await fetch("/api/projects", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      project?: { id: string };
    } | null;

    if (!response.ok || !payload?.project) {
      setActionLoading(false);
      setErrorMessage(payload?.error ?? "Failed to create a document.");
      return;
    }

    router.push(`/editor/${payload.project.id}`);
  };

  const handleSignOut = async () => {
    setActionLoading(true);
    setErrorMessage("");

    const { error } = await authClient.signOut();

    setActionLoading(false);

    if (error) {
      setErrorMessage(error.message ?? "Failed to sign out.");
      return;
    }

    await clearThumbnails();
    router.push("/login");
  };

  const executeRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameProject) return;
    const { id, title: currentTitle } = renameProject;
    const newTitle = renameNewTitle.trim();
    if (!newTitle || newTitle === currentTitle) {
      setRenameProject(null);
      return;
    }

    setActionLoading(true);
    const response = await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle }),
    });

    setActionLoading(false);
    if (response.ok) {
      setProjects(
        projects.map((p) => (p.id === id ? { ...p, title: newTitle } : p)),
      );
      setRenameProject(null);
    } else {
      setErrorMessage("Failed to rename the document.");
    }
  };

  const handleDuplicate = async (id: string) => {
    setActionLoading(true);
    const response = await fetch(`/api/projects/${id}`, { method: "POST" });
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
      project?: { id: string };
    } | null;
    setActionLoading(false);

    if (response.ok && payload?.project) {
      router.push(`/editor/${payload.project.id}`);
    } else {
      setErrorMessage(payload?.error || "Failed to duplicate the document.");
    }
  };

  const executeDelete = async () => {
    if (!deleteProjectId) return;
    const id = deleteProjectId;

    setActionLoading(true);
    const response = await fetch(`/api/projects/${id}`, { method: "DELETE" });
    setActionLoading(false);

    if (response.ok) {
      void deleteThumbnail(id);
      setProjects(projects.filter((p) => p.id !== id));
      setDeleteProjectId(null);
    } else {
      setErrorMessage("Failed to delete the document.");
    }
  };

  return (
    <div className="grain flex min-h-screen flex-col bg-desk">
      <AppHeader home="/dashboard">
        <Button variant="ghost" className="h-10 px-3" asChild>
          <Link href="/profile">Profile</Link>
        </Button>
        <Button
          variant="ghost"
          className="h-10 px-3"
          onClick={handleSignOut}
          disabled={actionLoading}
        >
          Sign out
        </Button>
      </AppHeader>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <div className="mb-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <h1 className="font-tex text-4xl leading-tight sm:text-5xl">
            Your documents
          </h1>
          <div className="flex items-center gap-3">
            {projects.length > 0 ? (
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Search documents"
                  placeholder="Search"
                  className="h-11 bg-sheet pl-9 sm:w-56"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            ) : null}
            <Button
              variant="pen"
              className="h-11 px-4 text-base"
              onClick={handleCreateProject}
              disabled={actionLoading}
            >
              New document
            </Button>
          </div>
        </div>

        {errorMessage ? (
          <p className="mb-6 text-sm text-destructive">{errorMessage}</p>
        ) : null}

        {loadingProjects ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading your documents
          </p>
        ) : projects.length === 0 ? (
          <button
            onClick={handleCreateProject}
            disabled={actionLoading}
            className="flex aspect-[17/22] w-full max-w-64 flex-col items-center justify-center gap-2 border border-dashed border-input bg-sheet/60 p-6 text-center transition-colors hover:border-foreground hover:bg-sheet"
          >
            <span className="font-tex text-2xl">Your first page</span>
            <span className="text-sm text-muted-foreground">
              Starts with a short sample you can edit
            </span>
          </button>
        ) : filteredProjects.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
            <p>Nothing matches “{searchQuery}”.</p>
            <Button variant="outline" onClick={() => setSearchQuery("")}>
              Clear search
            </Button>
          </div>
        ) : (
          <MotionConfig reducedMotion="user">
            <ul className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-4">
              <AnimatePresence>
                {filteredProjects.map((project, i) => (
                  <motion.li
                    key={project.id}
                    layout
                    initial={{ opacity: 0, y: 16 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: { delay: Math.min(i, 8) * 0.04 },
                    }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="min-w-0"
                  >
                    <Link
                      href={`/editor/${project.id}`}
                      aria-label={`Open ${project.title}`}
                      className="page-thumbnail block aspect-[17/20] overflow-hidden border border-border bg-sheet shadow-sheet transition-transform duration-300 ease-out outline-none hover:-translate-y-1.5 hover:-rotate-1 focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transform-none"
                    >
                      <Thumbnail
                        project={project}
                        src={thumbnails[project.id]}
                      />
                    </Link>
                    <div className="mt-3 flex items-start gap-1">
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate font-medium"
                          title={project.title}
                        >
                          {project.title}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {formatRelativeDate(project.updatedAt)}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Options for ${project.title}`}
                            className="-mr-1 size-9 text-muted-foreground"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setRenameProject({
                                id: project.id,
                                title: project.title,
                              });
                              setRenameNewTitle(project.title);
                            }}
                          >
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDuplicate(project.id)}
                          >
                            Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDeleteProjectId(project.id)}
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </MotionConfig>
        )}
      </main>
      <Dialog
        open={!!renameProject}
        onOpenChange={(open) => !open && setRenameProject(null)}
      >
        <DialogContent>
          <form onSubmit={executeRename}>
            <DialogHeader>
              <DialogTitle>Rename document</DialogTitle>
              <DialogDescription>
                Pick a new name for this document.
              </DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Input
                value={renameNewTitle}
                onChange={(e) => setRenameNewTitle(e.target.value)}
                placeholder="Document name"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameProject(null)}
                disabled={actionLoading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={actionLoading || !renameNewTitle.trim()}
              >
                {actionLoading && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteProjectId}
        onOpenChange={(open) => !open && setDeleteProjectId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              Its chats and uploaded files are deleted too. You can’t undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoading}>
              Cancel
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={executeDelete}
              disabled={actionLoading}
            >
              {actionLoading && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

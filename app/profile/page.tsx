"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { clearThumbnails } from "@/lib/thumbnails";
import { MONTHLY_AI_LIMIT } from "@/lib/limits";

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string;
  created_at: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [fullName, setFullName] = useState("");
  const [aiRequestsCount, setAiRequestsCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      const response = await fetch("/api/profile", {
        credentials: "include",
      });

      if (response.status === 401) {
        if (!cancelled) router.push("/login");
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        profile?: UserProfile;
        aiRequestsCount?: number;
      } | null;

      if (!response.ok) {
        if (!cancelled) {
          setErrorMessage(payload?.error ?? "Failed to load profile.");
          setLoading(false);
        }
        return;
      }

      if (!cancelled) {
        setProfile(payload?.profile ?? null);
        setFullName(payload?.profile?.full_name ?? "");
        setAiRequestsCount(payload?.aiRequestsCount ?? 0);
        setLoading(false);
      }
    }

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage("");
    setSuccessMessage("");

    const response = await fetch("/api/profile", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ full_name: fullName }),
    });

    const payload = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;

    setSaving(false);

    if (!response.ok) {
      setErrorMessage(payload?.error ?? "Failed to save profile.");
      return;
    }

    setSuccessMessage("Name saved.");

    // Update local profile state
    if (profile) {
      setProfile({
        ...profile,
        full_name: fullName,
      });
    }
  };

  const handleSignOut = async () => {
    setSaving(true);
    const { error } = await authClient.signOut();
    if (error) {
      setSaving(false);
      setErrorMessage(error.message ?? "Failed to sign out.");
      return;
    }

    await clearThumbnails();
    router.push("/login");
  };

  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";

  const initial =
    profile?.full_name?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    "U";

  return (
    <div className="grain flex min-h-screen flex-col bg-desk">
      <AppHeader home="/dashboard">
        <Button variant="ghost" className="h-10 px-3" asChild>
          <Link href="/dashboard">Documents</Link>
        </Button>
        <Button
          variant="ghost"
          className="h-10 px-3"
          onClick={handleSignOut}
          disabled={saving}
        >
          Sign out
        </Button>
      </AppHeader>

      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <h1 className="font-tex mb-10 text-4xl leading-tight sm:text-5xl">
          Profile
        </h1>

        {loading ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading your profile
          </p>
        ) : !profile ? (
          <p className="text-destructive">
            {errorMessage || "Profile not found."}
          </p>
        ) : (
          <div className="border border-border bg-sheet px-6 py-9 shadow-sheet sm:px-12 sm:py-12">
            <div className="flex items-center gap-5">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt=""
                  className="size-16 rounded-full object-cover"
                />
              ) : (
                <span className="font-tex flex size-16 shrink-0 items-center justify-center rounded-full bg-desk text-2xl">
                  {initial}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-lg font-medium">{profile.email}</p>
                <p className="text-sm text-muted-foreground">
                  Joined {memberSince}
                </p>
              </div>
            </div>

            <div className="mt-9">
              <p className="flex justify-between gap-4">
                <span>Assistant requests this month</span>
                <span>
                  {aiRequestsCount} of {MONTHLY_AI_LIMIT}
                </span>
              </p>
              <div className="mt-2 h-1.5 bg-desk">
                <div
                  className="h-full bg-pen"
                  style={{
                    width: `${Math.min(100, (aiRequestsCount / MONTHLY_AI_LIMIT) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <form onSubmit={handleSave} className="mt-9">
              <Label htmlFor="fullName" className="text-base font-normal">
                Your name
              </Label>
              <div className="mt-2 flex gap-3">
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11"
                />
                <Button type="submit" className="h-11 px-5" disabled={saving}>
                  {saving && <Loader2 className="animate-spin" />}
                  Save
                </Button>
              </div>
              <p role="status" className="mt-3 min-h-5 text-sm">
                {errorMessage ? (
                  <span className="text-destructive">{errorMessage}</span>
                ) : (
                  successMessage
                )}
              </p>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}

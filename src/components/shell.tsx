"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import {
  Compass,
  Bookmark,
  LayoutDashboard,
  MessagesSquare,
  ScanSearch,
  ChartNoAxesColumn,
  Database,
  Settings2,
  Search,
  ChevronRight,
  ChevronsUpDown,
  MessageSquare,
  LockKeyhole,
  Menu,
  Layers3,
  Code2,
  Activity,
  SquarePen,
  UserRound,
} from "lucide-react";
import { api } from "./workspace";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
  SheetDescription,
} from "./ui/sheet";
import { seekerText } from "./product";
const seeker = [
  { url: "/", name: "Overview", icon: LayoutDashboard },
  { url: "/discover", name: "Discover jobs", icon: Compass },
  { url: "/agent", name: "Career agent", icon: MessagesSquare },
  { url: "/interested", name: "Interested jobs", icon: Bookmark },
  { url: "/preferences", name: "Preferences", icon: Settings2 },
];
const studio = [
  { url: "/playground", name: "Search Playground", icon: ScanSearch },
  { url: "/evaluation", name: "Evaluation Lab", icon: ChartNoAxesColumn },
  { url: "/index-monitor", name: "Index Monitor", icon: Database },
  { url: "/diagnostics", name: "Execution diagnostics", icon: Activity },
];
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter(),
    technical = studio.some((r) => r.url === path),
    routes = technical ? studio : seeker,
    name = technical ? "Developer Studio" : "Job seeker workspace";
  const [open, O] = useState(false),
    [q, Q] = useState(""),
    [threads, T] = useState<{ id: string; title: string }[]>([]),
    [active, A] = useState(""),
    [err, E] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    function refresh(event?: Event) {
      api<typeof threads>("threads")
        .then((v) => {
          if (live) T(v);
        })
        .catch(() => {
          if (live) T([]);
        });
      A(
        (event as CustomEvent | undefined)?.detail?.thread ??
          new URL(location.href).searchParams.get("thread") ??
          "",
      );
    }
    refresh();
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("workspace-change", refresh);
    window.addEventListener("popstate", refresh);
    window.addEventListener("keydown", keys);
    return () => {
      live = false;
      window.removeEventListener("workspace-change", refresh);
      window.removeEventListener("popstate", refresh);
      window.removeEventListener("keydown", keys);
    };
  }, [path]);
  const go = (url: string) => {
    O(false);
    router.push(url);
  };
  const sidebar = (
    <>
      <Link href="/" className="brand" onClick={() => O(false)}>
        <Image src="/mark.svg" width={31} height={31} alt="" />
        MatchEngine
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="switcher">
            {technical ? <Code2 /> : <Layers3 />}
            {name}
            <ChevronsUpDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => go("/")}>
            Job seeker workspace
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => go("/playground")}>
            Developer Studio
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <nav>
        {routes.map(({ url, name, icon: I }) => (
          <Link
            key={url}
            href={url}
            onClick={() => {
              O(false);
              if (url === "/agent") A("");
            }}
            className={url === path ? "selected" : ""}
            aria-current={url === path ? "page" : undefined}
          >
            <I size={18} />
            {name}
          </Link>
        ))}
      </nav>
      {!technical && (
        <section className="history">
          <div className="navgroup">Conversations</div>
          <Button
            variant="outline"
            onClick={() => {
              A("");
              go("/agent?new=" + Date.now());
            }}
          >
            <SquarePen />
            New conversation
          </Button>
          <div className="threadlist">
            {threads.map((t) => (
              <Link
                key={t.id}
                className={
                  active === t.id && path === "/agent" ? "currentThread" : ""
                }
                href={"/agent?thread=" + t.id}
                onClick={() => {
                  A(t.id);
                  O(false);
                }}
              >
                <MessageSquare size={14} />
                <span>{seekerText(t.title || "Untitled conversation")}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div className="sidebarbottom">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="account">
              <span className="avatar">
                <UserRound size={17} />
              </span>
              Personal account
              <ChevronsUpDown size={14} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => go("/preferences")}>
              Preferences
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={async () => {
                try {
                  await api("logout", "POST", {});
                  window.location.reload();
                } catch {
                  E("Could not lock workspace. Try again.");
                }
              }}
            >
              <LockKeyhole size={14} />
              Lock workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p role="alert">{err}</p>
      </div>
    </>
  );
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside>{sidebar}</aside>
      <div className="shellbody">
        <div className="topbar">
          <Sheet open={open} onOpenChange={O}>
            <SheetTrigger asChild>
              <Button className="mobileMenu" aria-label="Open navigation">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="mobileNav">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SheetDescription className="sr-only">
                Choose a workspace or conversation
              </SheetDescription>
              {sidebar}
            </SheetContent>
          </Sheet>
          <div className="crumb">
            {name}
            <ChevronRight size={14} />
            <strong>{routes.find((r) => r.url === path)?.name}</strong>
          </div>
          <form
            className="global"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) {
                go(
                  (technical ? "/playground" : "/discover") +
                    "?q=" +
                    encodeURIComponent(q.trim()),
                );
                Q("");
              }
            }}
          >
            <Search size={16} />
            <input
              ref={input}
              aria-label="Global job search"
              placeholder="Find a role or skill…"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            {q ? <button>Search</button> : <kbd>Ctrl K</kbd>}
          </form>
        </div>
        <main id="main">{children}</main>
      </div>
    </>
  );
}

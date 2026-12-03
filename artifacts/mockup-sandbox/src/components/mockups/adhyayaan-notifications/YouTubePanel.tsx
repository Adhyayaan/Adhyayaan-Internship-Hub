import { useState } from "react";
import { Bell, BookOpen, Check, CheckCheck, Clock3, FileText, MessageCircle, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import "./_group.css";

type Notification = { id: string; title: string; body: string; time: string; dateTime: string; read: boolean; type: "learning" | "guide" | "project" | "admin" };
const starterRows: Notification[] = [
  { id: "p1", title: "Your Guide shared feedback", body: "Add one example from your second field visit before Friday.", time: "12 min ago", dateTime: "2025-04-16T10:48:00+05:30", read: false, type: "guide" },
  { id: "p2", title: "পরের পাঠ প্রস্তুত", body: "Community needs assessment — আপনার Study Book-এ দেখুন।", time: "1 hr ago", dateTime: "2025-04-16T10:00:00+05:30", read: false, type: "learning" },
  { id: "p3", title: "Project review scheduled", body: "Your check-in with Ananya Sen is Thursday at 3:30 pm.", time: "Yesterday", dateTime: "2025-04-15T15:30:00+05:30", read: false, type: "project" },
  { id: "p4", title: "Internship hours approved", body: "Your 4.5 hours for the school outreach visit are approved.", time: "Yesterday", dateTime: "2025-04-15T12:12:00+05:30", read: true, type: "admin" },
  { id: "p5", title: "A new reflection prompt", body: "What changed in your understanding after the community visit?", time: "2 days ago", dateTime: "2025-04-14T09:20:00+05:30", read: true, type: "learning" },
];

function RowIcon({ type }: { type: Notification["type"] }) {
  const icon = type === "learning" ? <BookOpen /> : type === "guide" ? <MessageCircle /> : type === "project" ? <FileText /> : <Check />;
  return <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${type === "guide" ? "bg-[hsl(178_30%_90%)] text-[hsl(178_42%_25%)]" : "bg-secondary text-primary"} [&_svg]:h-[17px] [&_svg]:w-[17px]`} aria-hidden="true">{icon}</span>;
}

export function YouTubePanel() {
  const [notifications, setNotifications] = useState(starterRows);
  const [open, setOpen] = useState(true);
  const unread = notifications.filter((item) => !item.read).length;
  const markRead = (id: string) => setNotifications((rows) => rows.map((row) => row.id === id ? { ...row, read: true } : row));

  return (
    <main className="adhyayaan-notifications min-h-[100dvh] overflow-hidden bg-background text-foreground">
      <header className="flex h-[68px] items-center justify-between border-b border-border bg-background px-4 sm:px-7">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground"><BookOpen className="h-5 w-5" /></span>
          <div className="leading-tight"><p className="font-bold tracking-tight text-primary">Adhyayaan</p><p className="text-[11px] text-muted-foreground">Your learning space</p></div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:inline-flex">Student</span>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild><button type="button" aria-label={`Notifications, ${unread} unread`} aria-haspopup="dialog" className="relative grid h-11 w-11 place-items-center rounded-xl border border-border bg-card text-primary transition-colors hover:bg-secondary"><Bell className="h-[19px] w-[19px]" />{unread > 0 && <span className="absolute -right-1 -top-1 grid h-[19px] min-w-[19px] place-items-center rounded-full border-2 border-background bg-accent px-1 text-[10px] font-bold text-accent-foreground">{unread}</span>}</button></PopoverTrigger>
            <PopoverContent align="end" side="bottom" sideOffset={8} className="adhyayaan-notifications z-50 w-[min(388px,calc(100vw-16px))] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-[0_18px_52px_-24px_hsl(232_55%_18%/0.36)]">
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground"><Bell className="h-4 w-4" /></span><div><h2 className="text-[15px] font-bold leading-5">Notifications</h2><p className="mt-0.5 text-xs text-muted-foreground">{unread} unread updates</p></div></div>
                <button type="button" disabled={!unread} onClick={() => setNotifications((rows) => rows.map((row) => ({ ...row, read: true })))} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45"><CheckCheck className="h-4 w-4" /><span className="hidden min-[370px]:inline">Mark all read</span><span className="min-[370px]:hidden">All read</span></button>
              </div>
              <div className="max-h-[min(62dvh,440px)] overflow-y-auto py-1.5">
                <ol aria-label="Recent notifications">
                  {notifications.map((item) => (
                    <li key={item.id} className={`group relative flex min-w-0 items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary/60 sm:px-5 ${!item.read ? "bg-[hsl(39_75%_94%)]" : ""}`}>
                      {!item.read && <span className="absolute bottom-3 left-1.5 top-3 w-[3px] rounded-r bg-accent sm:left-2" aria-hidden="true" />}
                      <RowIcon type={item.type} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2"><p className={`min-w-0 break-words text-[13px] leading-[1.35rem] ${item.read ? "font-semibold text-foreground" : "font-bold text-primary"}`}>{item.title}</p><time dateTime={item.dateTime} className="shrink-0 pt-0.5 text-[11px] leading-4 text-muted-foreground">{item.time}</time></div>
                        <p className="mt-1 break-words text-xs leading-[1.15rem] text-muted-foreground">{item.body}</p>
                        {!item.read && <span className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-accent"><span className="h-1.5 w-1.5 rounded-full bg-accent" />New</span>}
                      </div>
                      {!item.read && <button type="button" aria-label={`Mark ${item.title} as read`} title="Mark as read" onClick={() => markRead(item.id)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground opacity-100 hover:bg-background hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"><Check className="h-4 w-4" /></button>}
                    </li>
                  ))}
                </ol>
                {notifications.length === 0 && <div className="px-6 py-10 text-center"><Sparkles className="mx-auto h-5 w-5 text-accent" /><p className="mt-2 text-sm font-semibold">Nothing new for now</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Study book, project and Guide updates will appear here.</p></div>}
              </div>
              <div className="border-t border-border bg-background/70 p-2.5">
                <a href="#all-notifications" onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-secondary/70 px-4 text-sm font-bold text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span>View all notifications</span><span aria-hidden="true">→</span></a>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>
      <section className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-accent"><span className="h-px w-6 bg-accent" />FIELD LEARNING · WEST BENGAL</p>
        <h1 className="mt-3 max-w-xl text-3xl font-bold tracking-tight text-primary sm:text-4xl">Learn by doing.<br />Grow with guidance.</h1>
        <p className="mt-3 max-w-lg leading-7 text-muted-foreground">Your study book, fieldwork and Guide feedback — together, in one place.</p>
        <div className="mt-9 max-w-xl border-l-[3px] border-accent bg-card px-5 py-5 sm:px-7">
          <p className="text-sm font-semibold text-muted-foreground">TODAY’S STUDY</p><h2 className="mt-2 text-xl font-bold">Community needs assessment</h2><p className="mt-2 leading-6 text-muted-foreground">Notice what people say, record what you learn, then reflect with your Guide.</p>
          <button type="button" className="mt-5 min-h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:brightness-110">Continue learning</button>
        </div>
        <p className="mt-8 flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Notifications stay close while you work.</p>
      </section>
    </main>
  );
}

import { useState } from "react";
import { Bell, BellRing, BookOpen, Check, CheckCheck, Clock3 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import "./_group.css";

type Notification = { id: string; title: string; body: string; time: string; dateTime: string; read: boolean };

const initialNotifications: Notification[] = [
  { id: "n1", title: "Your Guide shared feedback", body: "Your field observation notes are clear. Add one example from the second visit before Friday.", time: "12 minutes ago", dateTime: "2025-04-16T10:48:00+05:30", read: false },
  { id: "n2", title: "Next lesson is ready", body: "পরের পাঠ: Community needs assessment. Your study book is ready when you are.", time: "1 hour ago", dateTime: "2025-04-16T10:00:00+05:30", read: false },
  { id: "n3", title: "Project review scheduled", body: "Your project check-in with Ananya Sen is set for Thursday at 3:30 pm.", time: "Yesterday", dateTime: "2025-04-15T15:30:00+05:30", read: false },
  { id: "n4", title: "Internship hours approved", body: "The 4.5 hours you logged for the school outreach visit have been approved.", time: "Yesterday", dateTime: "2025-04-15T12:12:00+05:30", read: true },
  { id: "n5", title: "A new reflection prompt", body: "What changed in your understanding after speaking with the community team?", time: "2 days ago", dateTime: "2025-04-14T09:20:00+05:30", read: true },
];

export function Current() {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [open, setOpen] = useState(true);
  const unreadCount = notifications.filter((item) => !item.read).length;
  const markOne = (id: string) => setNotifications((items) => items.map((item) => item.id === id ? { ...item, read: true } : item));

  return (
    <main className="adhyayaan-notifications min-h-[100dvh] bg-background text-foreground">
      <header className="flex h-[68px] items-center justify-between border-b border-border bg-background px-4 sm:px-7">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground"><BookOpen className="h-5 w-5" /></span>
          <div className="leading-tight"><p className="font-bold tracking-tight text-primary">Adhyayaan</p><p className="text-[11px] text-muted-foreground">Internship learning</p></div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="hidden rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground sm:inline-flex">Student workspace</span>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><button type="button" aria-label={`Notifications, ${unreadCount} unread`} className="relative grid h-11 w-11 place-items-center rounded-xl border border-border bg-card text-primary transition-colors hover:bg-secondary"><Bell className="h-[19px] w-[19px]" />{unreadCount > 0 && <span className="absolute -right-1 -top-1 grid h-[19px] min-w-[19px] place-items-center rounded-full border-2 border-background bg-accent px-1 text-[10px] font-bold text-accent-foreground">{unreadCount}</span>}</button></DialogTrigger>
            <DialogContent className="adhyayaan-notifications max-h-[min(88dvh,44rem)] w-[calc(100vw-1rem)] max-w-xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl border-border bg-background p-0 sm:w-[calc(100vw-3rem)]">
              <DialogHeader className="border-b border-border px-4 pb-4 pt-5 pr-14 text-left sm:px-6 sm:pt-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><DialogTitle className="text-xl font-bold text-foreground">Notifications</DialogTitle><DialogDescription className="mt-1 leading-5">Updates about your learning, projects and people supporting your progress.</DialogDescription></div>
                  <span aria-live="polite" className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary">{unreadCount} unread</span>
                </div>
              </DialogHeader>
              <div className="min-h-0 max-h-[calc(88dvh-10rem)] overflow-y-auto px-3 py-3 sm:px-5">
                <ol aria-label="Recent notifications" className="space-y-2">
                  {notifications.map((item) => (
                    <li key={item.id} className={`flex min-w-0 items-start gap-1 rounded-xl border p-3 ${!item.read ? "border-accent/30 bg-card" : "border-border bg-card/70"}`}>
                      <div className="flex min-w-0 flex-1 gap-3 text-left">
                        <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${!item.read ? "bg-accent/10 text-accent" : "bg-muted text-muted-foreground"}`} aria-hidden="true">{!item.read ? <BellRing className="h-4 w-4" /> : <Check className="h-4 w-4" />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="break-words font-semibold leading-5 text-foreground">{item.title}</span>{!item.read && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">Unread</span>}</span>
                          <span className="mt-1 block whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">{item.body}</span>
                          <span className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" /><time dateTime={item.dateTime}>{item.time}</time></span>
                        </span>
                      </div>
                      {!item.read && <button type="button" aria-label={`Mark ${item.title} as read`} title="Mark as read" onClick={() => markOne(item.id)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><Check className="h-4 w-4" /></button>}
                    </li>
                  ))}
                </ol>
              </div>
              <footer className="flex flex-col-reverse gap-2 border-t border-border bg-card/70 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <a href="#all-notifications" onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-semibold text-primary hover:bg-secondary">View all notifications</a>
                <button type="button" disabled={!unreadCount} onClick={() => setNotifications((items) => items.map((item) => ({ ...item, read: true })))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"><CheckCheck className="h-4 w-4" />Mark all as read</button>
              </footer>
            </DialogContent>
          </Dialog>
        </div>
      </header>
      <section className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <p className="text-sm font-semibold text-accent">LEARNING SPACE · BENGALI FIRST</p>
        <h1 className="mt-3 max-w-xl text-3xl font-bold tracking-tight text-primary sm:text-4xl">Your internship, one step at a time.</h1>
        <p className="mt-3 max-w-lg leading-7 text-muted-foreground">Keep your study book, project work and Guide feedback close as you learn.</p>
        <div className="mt-9 max-w-xl rounded-2xl border border-border bg-card p-5 sm:p-7">
          <p className="text-sm font-semibold text-muted-foreground">UP NEXT</p><h2 className="mt-2 text-xl font-bold">Community needs assessment</h2><p className="mt-2 leading-6 text-muted-foreground">Listen, record what you hear, then reflect on what the community needs most.</p>
          <button type="button" className="mt-5 min-h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:brightness-110">Open study book</button>
        </div>
      </section>
    </main>
  );
}

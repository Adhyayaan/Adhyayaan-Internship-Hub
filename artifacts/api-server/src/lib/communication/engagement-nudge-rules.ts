/*
 * The daily "come back to the app" nudge for students: when it goes out and what it says.
 * Messages are encouragement only: they never claim a streak, score or progress the learner does not have.
 */

const IST_OFFSET_MS = 330 * 60_000;
/** Sent from 17:00 IST (after college hours). A sweep that first runs after 21:00 skips the day rather than nudge late at night. */
export const NUDGE_FROM_HOUR_IST = 17;
export const NUDGE_UNTIL_HOUR_IST = 21;

export const NUDGES: { title: string; body: string; href: string }[] = [
  { title: "🌇 Good evening, {name}!", body: "Your course is waiting where you left it. Ten focused minutes today keeps your project moving.", href: "/my-learning" },
  { title: "📘 One chapter tonight?", body: "{name}, open your study book and read one short section. Small steps every day add up.", href: "/my-learning" },
  { title: "🧠 Quick brain workout", body: "Try a practice round in Adhyayaan and see what you remember. It only takes a few minutes.", href: "/practice" },
  { title: "📝 What did you learn today?", body: "{name}, write two lines in your logbook. Your guide can see your progress and help you better.", href: "/logbook" },
  { title: "🚀 Your project needs you", body: "Add one small piece to your project today. Real work, one step at a time.", href: "/projects" },
  { title: "🤖 Stuck on something?", body: "Ask the AI studio to explain a topic in simple words, then try it yourself.", href: "/ai" },
  { title: "🎯 Keep your pace, {name}", body: "Students who open their course a little every day finish on time. Pick up from your last module.", href: "/my-learning" },
  { title: "🎬 Learn in 60 seconds", body: "Watch a short reel on a topic from your field, then try what you learned.", href: "/reels" },
  { title: "💼 New job notices", body: "Check JobHunt for the latest official notices that match your qualifications.", href: "/jobhunt" },
  { title: "🤝 Talk to your guide", body: "{name}, have a question about your course? Send your guide a message in Mentorship.", href: "/mentorship" },
  { title: "✨ A fresh start tonight", body: "Open Adhyayaan, pick one task, finish it. That is a good day of learning.", href: "/" },
  { title: "📚 Explore something new", body: "Browse courses and projects in your area and see what you could build next.", href: "/explore" },
  { title: "🔁 Revise and remember", body: "A short practice set today helps you remember this week's topics for longer.", href: "/practice" },
  { title: "🌟 You've got this, {name}!", body: "Every expert started as a beginner. Spend a few minutes on your course today.", href: "/my-learning" },
];

/** The India date (YYYY-MM-DD) whose nudge is due now, or null outside the sending window. */
export function nudgeDay(now: Date): string | null {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const hour = ist.getUTCHours();
  return hour >= NUDGE_FROM_HOUR_IST && hour < NUDGE_UNTIL_HOUR_IST ? ist.toISOString().slice(0, 10) : null;
}

/** The day's message for one student: everyone gets the same message on a day, in their own name. */
export function nudgeFor(day: string, name: string) {
  const index = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % NUDGES.length;
  const first = name.trim().split(/\s+/)[0] || "there";
  const fill = (text: string) => text.replaceAll("{name}", first);
  const nudge = NUDGES[index];
  return { title: fill(nudge.title), body: fill(nudge.body), href: nudge.href };
}

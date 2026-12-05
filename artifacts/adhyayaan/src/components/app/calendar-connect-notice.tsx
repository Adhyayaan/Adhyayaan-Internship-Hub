import { useEffect } from 'react';
import { toast } from '@/hooks/use-toast';

type Message = { title: string; description: string; variant?: 'destructive' };
const IN_USE: Message = { title: 'That Google account is already linked', description: 'It belongs to another Adhyayaan account. Choose your own Google account.', variant: 'destructive' };

/** Outcomes the API reports after a signed-in user goes to Google and back. */
const MESSAGES: Record<'calendar' | 'google_link', Record<string, Message>> = {
  calendar: {
    connected: { title: 'Google Calendar connected', description: 'You can now create Google Meet sessions for your learners from Mentorship.' },
    declined: { title: 'Google Calendar not connected', description: 'You can still share Meet links by hand, or connect your calendar later from your profile.' },
    in_use: IN_USE,
  },
  google_link: {
    connected: { title: 'Google account connected', description: 'You can now sign in with Google as well as your email and password.' },
    cancelled: { title: 'Google account not connected', description: 'Nothing was changed. You can connect it any time from your profile.' },
    in_use: IN_USE,
  },
};

/** Shows the outcome once, then removes the parameter from the address bar. */
export function CalendarConnectNotice() {
  useEffect(() => {
    const url = new URL(window.location.href);
    let found = false;
    for (const key of ['calendar', 'google_link'] as const) {
      const outcome = url.searchParams.get(key);
      if (!outcome) continue;
      found = true;
      const message = MESSAGES[key][outcome];
      if (message) toast(message);
      url.searchParams.delete(key);
    }
    if (found) window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);
  return null;
}

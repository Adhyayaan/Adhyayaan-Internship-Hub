import { identityV1 } from "@workspace/contracts";
import { CalendarNotConnectedError } from "./google-calendar-errors";
import { meetEventBody, meetUrlOf, type GoogleEvent, type MeetEventRequest } from "./google-meet-event";
import { rpc } from "./rpc/client";
import { externalSideEffectsOff } from "./side-effects";

export { CalendarNotConnectedError };

/**
 * Creates Google Calendar events with Meet links on a user's own calendar (Communication). Identity holds the
 * Google grant and hands out a short-lived access token for the user.
 */

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

async function calendarAccessToken(userId: string): Promise<string> {
  // Creating an event invites real attendees by email.
  if (externalSideEffectsOff()) throw new CalendarNotConnectedError("Google Calendar is switched off in local development (EXTERNAL_SIDE_EFFECTS=off).");
  const reply = await rpc("communication", "identity", identityV1.CalendarService).getCalendarAccessToken({ learnerId: userId });
  if (!reply.connected) throw new CalendarNotConnectedError(reply.message || "Connect Google Calendar first.");
  return reply.accessToken;
}

async function calendarFetch(token: string, url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 401 || response.status === 403) {
    const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(`Google Calendar refused the request (HTTP ${response.status}): ${body.error?.message ?? "no detail"}`);
  }
  if (!response.ok) throw new Error(`Google Calendar request failed (HTTP ${response.status}).`);
  return response.json() as Promise<GoogleEvent>;
}

/** Creates the event, invites the attendees by email and returns its Meet link. */
export async function createMeetEvent(userId: string, request: MeetEventRequest) {
  const token = await calendarAccessToken(userId);
  const params = new URLSearchParams({ conferenceDataVersion: "1", sendUpdates: "all" });
  let event = await calendarFetch(token, `${EVENTS_URL}?${params}`, {
    method: "POST",
    body: JSON.stringify(meetEventBody(request)),
  });
  // Meet links are usually ready at once; if Google is still creating one, check again briefly.
  for (let attempt = 0; !meetUrlOf(event) && attempt < 3; attempt += 1) {
    if (event.conferenceData?.createRequest?.status?.statusCode === "failure") break;
    await new Promise((resolve) => setTimeout(resolve, 700));
    event = await calendarFetch(token, `${EVENTS_URL}/${encodeURIComponent(event.id)}`);
  }
  const meetingUrl = meetUrlOf(event);
  if (!meetingUrl) throw new Error("Google Calendar created the event without a Meet link.");
  return { meetingUrl, eventUrl: event.htmlLink ?? "https://calendar.google.com/calendar", eventId: event.id };
}

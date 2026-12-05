import { randomUUID } from "node:crypto";

/** Builds Google Calendar event requests with a Meet conference, and reads the Meet link back. */

export interface MeetEventRequest {
  summary: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  attendees: { email: string; displayName?: string }[];
}

export function meetEventBody(request: MeetEventRequest, requestId = randomUUID()) {
  const end = new Date(request.startsAt.getTime() + request.durationMinutes * 60_000);
  return {
    summary: request.summary.slice(0, 250),
    description: request.description.slice(0, 4000),
    start: { dateTime: request.startsAt.toISOString() },
    end: { dateTime: end.toISOString() },
    attendees: request.attendees,
    guestsCanModify: false,
    reminders: { useDefault: true },
    conferenceData: {
      createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } },
    },
  };
}

export interface GoogleEvent {
  id: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: {
    createRequest?: { status?: { statusCode?: string } };
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

export function meetUrlOf(event: GoogleEvent): string | null {
  const video = event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === "video")?.uri;
  return event.hangoutLink ?? video ?? null;
}

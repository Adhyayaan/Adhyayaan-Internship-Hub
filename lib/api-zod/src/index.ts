export * from "./generated/api";
export * from "./generated/types";
// orval names both the path-parameter schema and the query-parameter type of GET /reels/{id}/comments
// "ListReelCommentsParams" (and likewise for GET /mentorship/threads/{enrollmentId}/messages); the server uses the Zod schema, so it wins here.
export { ListMentorshipMessagesParams, ListReelCommentsParams } from "./generated/api";

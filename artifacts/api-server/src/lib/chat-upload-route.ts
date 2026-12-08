import { raw, type Request, type RequestHandler } from "express";
import type { Learner } from "@workspace/db";
import {
  localChatStorageEnabled,
  localChatUploadBodySize,
  MAX_CHAT_UPLOAD_BYTES,
  saveLocalChatUpload,
  verifyMentorshipUploadToken,
  type MentorshipUploadClaims,
} from "./mentorship-storage";

export function chatUploadOrigin(req: Request) {
  // The app validates the browser's Origin against the request host before routing.
  return req.get("origin") ?? `${req.protocol}://${req.get("host")}`;
}

const parseUpload = raw({ type: () => true, limit: MAX_CHAT_UPLOAD_BYTES, inflate: false });

export function localChatUpload(
  encrypted: boolean,
  canUpload: (id: string, user: Learner) => Promise<boolean>,
): RequestHandler<{ conversationId: string }>[] {
  return [
    async (req, res, next) => {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      const user = req.learner!;
      const enrollmentId = req.params.conversationId;
      const claims = verifyMentorshipUploadToken(token, { enrollmentId, userId: user.id, encrypted });
      if (!localChatStorageEnabled() || !claims?.local
        || req.get("content-type")?.trim().toLowerCase() !== claims.contentType
        || !await canUpload(enrollmentId, user)) {
        res.status(403).json({ error: "Invalid upload authorization." });
        return;
      }
      res.locals.chatUpload = claims;
      const part = req.query.part;
      const partNumber = typeof part === "string" && /^(0|[1-9][0-9]*)$/.test(part) ? Number(part) : undefined;
      const bodySize = part !== undefined && partNumber === undefined ? null : localChatUploadBodySize(claims, partNumber);
      if (bodySize === null) {
        res.status(400).json({ error: "Invalid upload part." });
        return;
      }
      res.locals.chatUploadPart = partNumber;
      res.locals.chatUploadBodySize = bodySize;
      next();
    },
    parseUpload,
    async (req, res) => {
      const claims = res.locals.chatUpload as MentorshipUploadClaims;
      if (!Buffer.isBuffer(req.body) || req.body.length !== res.locals.chatUploadBodySize) {
        res.status(400).json({ error: "Invalid upload content." });
        return;
      }
      try {
        await saveLocalChatUpload(claims, req.body, res.locals.chatUploadPart as number | undefined);
        res.status(204).end();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
          res.status(409).json({ error: "This upload was already received." });
          return;
        }
        req.log.error({ err: error }, "Could not store chat attachment");
        res.status(503).json({ error: "File uploads are temporarily unavailable. Please try again." });
      }
    },
  ];
}

import { rateLimit } from "express-rate-limit";
import { sharedStore } from "./shared-limits";

export { oneAtATime } from "./shared-limits";

export const aiLimit = rateLimit({ store: sharedStore("ai"), windowMs: 60_000, limit: 8, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Please wait a minute before requesting more AI assistance." } });

import { createServer } from "node:http";
import app from "./app";
import { logger } from "./lib/logger";
import { startChatRealtime } from "./lib/chat-realtime";
import { initializeJobhuntSources, startJobhuntIndexer } from "./lib/jobhunt-indexer";
import { startNoticeReader } from "./lib/jobhunt-notice-reader";
import { startNotificationScheduler } from "./lib/notification-scheduler";

const rawPort = process.env["API_PORT"] ?? process.env["PORT"] ?? "3000";

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = createServer(app);
const stopChatRealtime = startChatRealtime(server);
let stopJobhuntIndexer = () => {};
let stopNoticeReader = () => {};
let stopNotificationScheduler = () => {};
server.on("close", () => {
  stopChatRealtime();
  stopJobhuntIndexer();
  stopNoticeReader();
  stopNotificationScheduler();
});
server.listen(port, () => {
  logger.info({ port }, "Server listening");
  stopNotificationScheduler = startNotificationScheduler();
  void initializeJobhuntSources()
    .then(() => {
      stopJobhuntIndexer = startJobhuntIndexer();
      stopNoticeReader = startNoticeReader();
    })
    .catch((error) => logger.error({ error: error instanceof Error ? error.message : String(error) }, "JobHunt source setup failed"));
});

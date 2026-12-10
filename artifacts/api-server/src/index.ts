import { createServer } from "node:http";
import { logger } from "./lib/logger";
import { loadContentFromDatabase } from "./lib/content-loader";

// Routes read the catalogue and question banks when they load, so fill the content store first.
logger.info({ documents: await loadContentFromDatabase() }, "Content loaded from the database");
const [{ default: app }, { startChatRealtime }, { initializeJobhuntSources, startJobhuntIndexer }, { startNoticeReader }, { startNotificationScheduler }] = await Promise.all([
  import("./app"), import("./lib/chat-realtime"), import("./lib/jobhunt-indexer"), import("./lib/jobhunt-notice-reader"), import("./lib/notification-scheduler"),
]);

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

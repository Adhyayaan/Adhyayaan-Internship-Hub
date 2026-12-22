import pino from "pino";
import { traceIds } from "./tracing";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  // Every line carries the trace it belongs to, so logs and Tempo traces join up.
  mixin: () => traceIds(),
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "req.headers['x-adhyayaan-assertion']",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});

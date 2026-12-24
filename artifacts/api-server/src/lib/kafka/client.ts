import { readFileSync } from "node:fs";
import path from "node:path";
import { KafkaJS } from "@confluentinc/kafka-javascript";
import { kafkaUser } from "../../services/messaging";
import { logger } from "../logger";
import { runtime, primarySigner } from "../runtime";

/**
 * Kafka connection settings, from the environment:
 *   KAFKA_BROKERS             comma-separated host:port list; unset means events wait in the outbox
 *   KAFKA_USERNAME            SASL/SCRAM user (default svc-<service>, or svc-monolith in SERVICE=all)
 *   KAFKA_PASSWORD[_FILE]     its password, or KAFKA_PASSWORDS_DIR holding <user>.password
 *   KAFKA_TLS=on              TLS to the brokers; KAFKA_TLS_CA is the CA bundle to trust
 */
export function kafkaConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.KAFKA_BROKERS?.trim());
}

export function kafkaSettings(env: NodeJS.ProcessEnv = process.env) {
  const brokers = (env.KAFKA_BROKERS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!brokers.length) throw new Error("KAFKA_BROKERS is not set");
  const username = env.KAFKA_USERNAME || kafkaUser(runtime.mode === "all" ? "monolith" : primarySigner());
  // KAFKA_PASSWORDS_DIR (provision.mjs --secrets-dir layout) lets every unit on a host share one setting.
  const passwordFile = env.KAFKA_PASSWORD_FILE ?? (env.KAFKA_PASSWORDS_DIR ? path.join(env.KAFKA_PASSWORDS_DIR, `${username}.password`) : undefined);
  const password = passwordFile ? readFileSync(passwordFile, "utf8").trim() : env.KAFKA_PASSWORD ?? "";
  if (!password) throw new Error("KAFKA_PASSWORD (or KAFKA_PASSWORD_FILE) is not set");
  return { brokers, username, password, tls: env.KAFKA_TLS === "on", ca: env.KAFKA_TLS_CA };
}

const LEVELS = { error: "error", warn: "warn", info: "debug", debug: "debug" } as const;
function clientLogger(bindings: Record<string, unknown>): KafkaJS.Logger {
  const child = logger.child({ kafka: true, ...bindings });
  const log = (level: keyof typeof LEVELS) => (message: string, extra?: object) => child[LEVELS[level]]({ ...extra }, message);
  return {
    info: log("info"), error: log("error"), warn: log("warn"), debug: log("debug"),
    namespace: (namespace: string) => clientLogger({ ...bindings, namespace }),
    setLogLevel: () => {},
  };
}

export type KafkaSettings = ReturnType<typeof kafkaSettings>;

export function createKafka(settings: KafkaSettings, clientId = `adhyayaan-${runtime.mode === "all" ? "monolith" : primarySigner()}`): KafkaJS.Kafka {
  return new KafkaJS.Kafka({
    ...(settings.ca && { "ssl.ca.location": settings.ca }),
    kafkaJS: {
      brokers: settings.brokers,
      clientId,
      ssl: settings.tls,
      sasl: { mechanism: "scram-sha-512", username: settings.username, password: settings.password },
      logger: clientLogger({}),
      logLevel: KafkaJS.logLevel.WARN,
    },
  });
}

let client: KafkaJS.Kafka | null = null;
/** The process's Kafka client, with its own credentials. */
export function kafka(): KafkaJS.Kafka {
  client ??= createKafka(kafkaSettings());
  return client;
}

let producer: Promise<KafkaJS.Producer> | null = null;
/**
 * The process's one producer. Idempotent with acks=all: a retried send is never duplicated or reordered
 * within a partition, so the outbox order of a partition key is the order consumers see.
 */
export function sharedProducer(): Promise<KafkaJS.Producer> {
  producer ??= (async () => {
    const next = kafka().producer({
      "linger.ms": 5,
      kafkaJS: { idempotent: true, acks: -1, maxInFlightRequests: 5, allowAutoTopicCreation: false },
    });
    await next.connect();
    return next;
  })().catch((error) => { producer = null; throw error; });
  return producer;
}

export async function closeProducer(): Promise<void> {
  const current = producer;
  producer = null;
  if (current) await current.then((item) => item.disconnect()).catch(() => {});
}

export type Headers = Record<string, string>;
export const header = (headers: KafkaJS.IHeaders | undefined, name: string): string => {
  const value = headers?.[name];
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined ? "" : first.toString();
};

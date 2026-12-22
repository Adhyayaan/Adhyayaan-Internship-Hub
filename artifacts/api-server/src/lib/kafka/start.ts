import { CONSUMER_GROUPS, SUBSCRIPTIONS } from "../../services/messaging";
import { SERVICES } from "../../services/registry";
import { logger } from "../logger";
import { owns } from "../runtime";
import { closeProducer, kafkaConfigured } from "./client";
import { startEventConsumer } from "./consumer";
import { CONSUMER_HANDLERS } from "./handlers";
import { startOutboxRelay } from "./relay";

type Scheduled = (name: string, start: () => () => void) => void;

/**
 * Kafka for this process: one outbox relay per owned producer, run through `scheduled` (a lease, so one
 * process relays each producer, in order), and the consumer groups of the services it owns (Kafka
 * shares their partitions among instances). Without KAFKA_BROKERS events wait in the outbox and nothing
 * is consumed; requests are still served. Returns what to stop on shutdown.
 */
export async function startMessaging(scheduled: Scheduled, own: (service: (typeof SERVICES)[number]) => boolean = owns): Promise<(() => void | Promise<void>)[]> {
  if (!kafkaConfigured()) { logger.warn("KAFKA_BROKERS is not set: events stay in the outbox until Kafka is configured"); return []; }
  for (const producer of SERVICES.filter((service) => own(service))) scheduled(`outbox-relay:${producer}`, () => startOutboxRelay(producer));
  const stops: (() => void | Promise<void>)[] = [];
  for (const group of CONSUMER_GROUPS) {
    if (own(SUBSCRIPTIONS[group].owner)) stops.push(startEventConsumer(group, await CONSUMER_HANDLERS[group]()));
  }
  stops.push(closeProducer);
  return stops;
}

/**
 * Prints the Kafka layout the code expects, as JSON: topics with their settings, one SCRAM user per
 * process, and the ACLs that confine each user to its own topics and groups. deploy/kafka/provision.mjs
 * applies it. Derived from src/services/messaging.ts, so a new consumer group or producer cannot be
 * deployed without its topics and permissions.
 *
 *   node --experimental-strip-types --import ./test/ts-resolve.mjs tools/kafka-manifest.mts
 *
 * With KAFKA_NAMESPACE set (tests: "test"), every topic and group name carries that prefix.
 */
import {
  CONSUMER_GROUPS, dlqTopic, eventTopic, groupId, kafkaUser, PARTITIONS, retryGroup, retryTopic, SUBSCRIPTIONS,
} from "../src/services/messaging.ts";
import { SERVICES, type ServiceName } from "../src/services/registry.ts";

type Acl = { user: string; resource: "topic" | "group" | "cluster"; name: string; operations: string[] };
const DAY_MS = 24 * 60 * 60_000;

export function kafkaManifest() {
  const topics = [
    ...SERVICES.map((service) => ({ name: eventTopic(service), partitions: PARTITIONS, config: { "retention.ms": String(7 * DAY_MS) } })),
    ...CONSUMER_GROUPS.flatMap((group) => [
      { name: retryTopic(group), partitions: PARTITIONS, config: { "retention.ms": String(7 * DAY_MS) } },
      // Dead letters wait for an operator, so they are kept far longer.
      { name: dlqTopic(group), partitions: PARTITIONS, config: { "retention.ms": String(90 * DAY_MS) } },
    ]),
  ];
  const aclsFor = (user: string, owned: (ServiceName)[]): Acl[] => {
    const acls: Acl[] = [{ user, resource: "cluster", name: "kafka-cluster", operations: ["IdempotentWrite"] }];
    for (const service of owned) acls.push({ user, resource: "topic", name: eventTopic(service), operations: ["Write", "Describe"] });
    for (const group of CONSUMER_GROUPS) {
      const subscription = SUBSCRIPTIONS[group];
      if (!owned.includes(subscription.owner)) continue;
      for (const producer of subscription.producers) acls.push({ user, resource: "topic", name: eventTopic(producer), operations: ["Read", "Describe"] });
      acls.push({ user, resource: "topic", name: retryTopic(group), operations: ["Read", "Write", "Describe"] });
      acls.push({ user, resource: "topic", name: dlqTopic(group), operations: ["Write", "Describe"] });
      acls.push({ user, resource: "group", name: groupId(group), operations: ["Read", "Describe"] });
      acls.push({ user, resource: "group", name: retryGroup(group), operations: ["Read", "Describe"] });
    }
    return acls;
  };
  const users = [...SERVICES.map((service) => kafkaUser(service)), kafkaUser("monolith")];
  const acls = [
    ...SERVICES.flatMap((service) => aclsFor(kafkaUser(service), [service])),
    // The single process (SERVICE=all, the rollback target) owns every producer and group.
    ...aclsFor(kafkaUser("monolith"), [...SERVICES]),
  ];
  return { topics, users, acls };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(kafkaManifest(), null, 2));

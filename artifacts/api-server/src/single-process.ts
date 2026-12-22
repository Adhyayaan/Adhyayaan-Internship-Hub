import { loadContent } from "./lib/content-loader";
import { useLocalRegistrations } from "./lib/rpc/client";
import { loadServiceIdentity } from "./lib/service-identity";
import { RPC_REGISTRATIONS } from "./rpc";

/**
 * Starts the platform in one process (SERVICE unset): in-memory service keys, every gRPC service in
 * memory, the catalogue fetched through Courses' RPC. What src/index.ts does before listening; the
 * integration tests call it before importing the app.
 */
export async function startSingleProcess(): Promise<void> {
  loadServiceIdentity();
  useLocalRegistrations(RPC_REGISTRATIONS);
  await loadContent();
}

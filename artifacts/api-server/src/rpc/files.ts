import type { ServiceName } from "../services/registry";

/** Implementation files per owner, for tools/service-data-access.mts. */
export const RPC_FILES: Partial<Record<ServiceName, string[]>> = {
  identity: ["src/rpc/identity.ts"],
  courses: ["src/rpc/courses.ts"],
  learning: ["src/rpc/learning.ts"],
  profile: ["src/rpc/profile.ts"],
  communication: ["src/rpc/communication.ts"],
  jobhunt: ["src/rpc/jobhunt.ts"],
};

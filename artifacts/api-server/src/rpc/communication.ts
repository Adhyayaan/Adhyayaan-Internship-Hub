import { communicationV1 } from "@workspace/contracts";
import { publishChatSessionRevocation } from "../lib/chat-realtime";
import { defineRpc } from "../lib/rpc/define";

export const communicationRpc = defineRpc({
  owner: "communication",
  service: communicationV1.RealtimeService,
  callers: {
    // Only Identity ends sessions.
    revokeUserSessions: ["identity"],
  },
  impl: {
    async revokeUserSessions({ learnerId }) {
      if (learnerId) await publishChatSessionRevocation(learnerId);
      return {};
    },
  },
});

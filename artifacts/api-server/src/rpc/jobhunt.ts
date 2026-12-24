import { Code, ConnectError } from "@connectrpc/connect";
import { jobhuntV1 } from "@workspace/contracts";
import { myJobhuntFor, searchJobsFor } from "../lib/jobhunt-agent-tools";
import { defineRpc } from "../lib/rpc/define";

export const careerRpc = defineRpc({
  owner: "jobhunt",
  service: jobhuntV1.CareerService,
  callers: {
    // The Adhya agent (AI) looks up jobs for the signed-in student.
    searchJobs: ["ai"],
    getMyJobhunt: ["ai"],
  },
  impl: {
    async searchJobs({ learnerId, query, openOnly, limit }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      return searchJobsFor(learnerId, query, openOnly, Math.min(Math.max(limit || 8, 1), 25));
    },
    async getMyJobhunt({ learnerId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      return myJobhuntFor(learnerId);
    },
  },
});

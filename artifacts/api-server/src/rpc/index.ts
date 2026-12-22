import type { RpcRegistration } from "../lib/rpc/define";
import type { ServiceName } from "../services/registry";
import { communicationRpc } from "./communication";
import { coursesRpc, studyBookRpc } from "./courses";
import { calendarRpc, identityRpc } from "./identity";
import { careerRpc } from "./jobhunt";
import { enrollmentRpc, guidePoolRpc, learnerRecordsRpc, learningRpc } from "./learning";
import { learnerProfileRpc, profileRpc } from "./profile";

/** Every gRPC service implementation. A process serves the ones its services own. */
export const RPC_REGISTRATIONS: readonly RpcRegistration[] = [identityRpc, calendarRpc, coursesRpc, studyBookRpc, learningRpc, enrollmentRpc, guidePoolRpc, learnerRecordsRpc, profileRpc, learnerProfileRpc, communicationRpc, careerRpc] as readonly RpcRegistration[] as never;

export { RPC_FILES } from "./files";

// Every service's erasure plan, for plans.test.mjs only: a service process loads only its own plan.
import type { ServiceName } from "../../../services/registry";
import type { ErasurePlan } from "../run";
import { plan as ai } from "./ai";
import { plan as communication } from "./communication";
import { plan as courses } from "./courses";
import { plan as identity } from "./identity";
import { plan as jobhunt } from "./jobhunt";
import { plan as learning } from "./learning";
import { plan as profile } from "./profile";
import { plan as projects } from "./projects";
import { plan as reels } from "./reels";

export const ERASURE_PLANS: Record<ServiceName, ErasurePlan> = { identity, profile, courses, reels, learning, projects, communication, ai, jobhunt };

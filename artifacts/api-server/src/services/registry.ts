import type { RouterName } from "../routes";

/** The nine domain services (docs/service-design.md). Identity runs inside the gateway process. */
export const SERVICES = ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"] as const;
export type ServiceName = typeof SERVICES[number];

export const isServiceName = (value: string): value is ServiceName => (SERVICES as readonly string[]).includes(value);

/** Local ports when SERVICE_URL_<NAME> is not set. The gateway (with Identity) keeps the API's usual port. */
export const DEFAULT_PORTS: Record<ServiceName, number> = {
  identity: 3000, profile: 3101, courses: 3102, reels: 3103, learning: 3104, projects: 3105, communication: 3106, ai: 3107, jobhunt: 3108,
};

/** gRPC listener of each service (HTTP/2). Identity's runs in the gateway process. */
export const DEFAULT_GRPC_PORTS: Record<ServiceName, number> = {
  identity: 4100, profile: 4101, courses: 4102, reels: 4103, learning: 4104, projects: 4105, communication: 4106, ai: 4107, jobhunt: 4108,
};

/**
 * Which service answers each /api path. The longest prefix wins, and prefixes match whole path
 * segments, so "/study" does not take "/study-books". Paths are relative to /api.
 */
export const ROUTE_OWNERS: Readonly<Record<string, ServiceName>> = {
  "/healthz": "identity",
  "/auth": "identity",
  "/admin/guides": "identity",
  "/superadmin/accounts": "identity",
  "/superadmin/guides": "identity",

  "/profile": "profile",
  "/learning-profile": "profile",

  "/courses": "courses",
  "/study-books": "courses",
  "/guide/study-books": "courses",
  "/study-images": "courses",
  "/study-media": "courses",

  "/reels": "reels",
  "/superadmin/reels": "reels",

  "/assessment": "learning",
  "/dashboard": "learning",
  "/enrollments": "learning",
  "/logs": "learning",
  "/practice": "learning",
  "/games": "learning",
  "/study": "learning",
  "/projects/portfolio-files": "learning",
  "/guide/dashboard": "learning",
  "/guide/logs": "learning",
  "/guide/logbook": "learning",
  "/admin/enrollments": "learning",
  "/admin/learners": "learning",
  "/guide/support-review": "learning",
  "/guide/learners": "learning",
  "/superadmin/enrollments": "learning",
  "/superadmin/analytics": "learning",

  "/guide/projects": "projects",
  "/projects/assignments": "projects",
  "/projects/attachments": "projects",

  "/mentorship": "communication",
  "/support-groups": "communication",
  "/guide/support-groups": "communication",
  "/notifications": "communication",

  "/ai": "ai",
  "/superadmin/ai-usage": "ai",
  "/adhya": "ai",

  "/jobhunt": "jobhunt",
  "/superadmin/jobhunt": "jobhunt",
};

/**
 * The router files each service mounts. Each file serves paths of one service only, so the tables it
 * touches are that service's (tools/service-data-access.mts checks this).
 */
export const SERVICE_ROUTERS: Readonly<Record<ServiceName, readonly RouterName[]>> = {
  identity: ["health", "auth", "adminGuides", "superadminAccounts"],
  profile: ["health", "learningProfile", "profile"],
  courses: ["health", "courses", "studyBooks", "studyImages", "studyMedia"],
  reels: ["health", "reels"],
  learning: ["health", "assessment", "learning", "practice", "games", "study", "adminEnrollments", "adminLearners", "superadminLearning", "guideLearning", "guideSupportReview", "guideReports"],
  projects: ["health", "projectWork"],
  communication: ["health", "mentorship", "supportGroups", "notifications"],
  ai: ["health", "ai", "adhya", "speech", "live", "superadminAiUsage"],
  jobhunt: ["health", "jobhuntProfile", "jobhuntJobs", "jobhuntApplications", "jobhuntExams", "jobhuntStudy", "superadminJobhunt", "superadminJobhuntSources"],
};

const PREFIXES = Object.keys(ROUTE_OWNERS).sort((a, b) => b.length - a.length);

/** The service that owns a path under /api (given with or without the /api prefix), or null. */
export function serviceForPath(path: string): ServiceName | null {
  const relative = path.startsWith("/api/") ? path.slice(4) : path === "/api" ? "/" : path;
  for (const prefix of PREFIXES) {
    if (relative === prefix || relative.startsWith(`${prefix}/`)) return ROUTE_OWNERS[prefix]!;
  }
  return null;
}

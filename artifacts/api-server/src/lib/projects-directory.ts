import { projectsEnrollmentDirectory, projectsLearnerDirectory } from "@workspace/db";
import { directoryHandler, type DirectoryTables } from "./directory-consumers";

/** Projects's directory tables (read-only projections, never used to authorize). */
export const TABLES = { learners: projectsLearnerDirectory, enrollments: projectsEnrollmentDirectory } satisfies DirectoryTables;

/** Consumer group "projects-directory". */
export const handleProjectsDirectory = directoryHandler(TABLES);

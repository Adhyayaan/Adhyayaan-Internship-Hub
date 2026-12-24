import { profileEnrollmentDirectory, profileLearnerDirectory } from "@workspace/db";
import { directoryHandler, type DirectoryTables } from "./directory-consumers";

/** Profile's directory tables (read-only projections, never used to authorize). */
export const TABLES = { learners: profileLearnerDirectory, enrollments: profileEnrollmentDirectory } satisfies DirectoryTables;

/** Consumer group "profile-directory". */
export const handleProfileDirectory = directoryHandler(TABLES);

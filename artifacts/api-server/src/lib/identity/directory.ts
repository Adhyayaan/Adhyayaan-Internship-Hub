import { identityEnrollmentDirectory } from "@workspace/db";
import { directoryHandler, type DirectoryTables } from "../directory-consumers";

/** Identity's directory tables (read-only projections, never used to authorize). */
export const TABLES = { enrollments: identityEnrollmentDirectory } satisfies DirectoryTables;

/** Consumer group "identity-directory". */
export const handleIdentityDirectory = directoryHandler(TABLES);

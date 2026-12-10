import { ListCoursesResponse } from "@workspace/api-zod";
import { contentDocs } from "./content-store.ts";

// Read from content_documents (kind "course") at startup; a malformed course stops the server here.
export const courses = ListCoursesResponse.parse(contentDocs("course"));
export const findCourse = (id: string) => courses.find((course) => course.id === id);

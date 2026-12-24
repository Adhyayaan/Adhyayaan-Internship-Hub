import { Router, type IRouter } from "express";
import { GetCourseParams, GetCourseResponse, ListCoursesResponse } from "@workspace/api-zod";
import { courses, findCourse } from "../lib/catalog";

/** The internship catalogue (Courses). */
const router: IRouter = Router();
router.get("/courses", (_req, res) => { res.json(ListCoursesResponse.parse(courses)); });
router.get("/courses/:id", (req, res): void => {
  const params = GetCourseParams.safeParse(req.params);
  const course = params.success ? findCourse(params.data.id) : undefined;
  if (!course) { res.status(404).json({ error: "Internship not found." }); return; }
  res.json(GetCourseResponse.parse(course));
});

export default router;

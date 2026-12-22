import { Router, type IRouter } from "express";
import {
  ExportMyProfileResponse, GetLearnerProfileForStaffResponse, GetMyProfileResponse, ListMyProfileActivityQueryParams,
  ListMyProfileActivityResponse, SetMyProfileConsentBody, SetMyProfileConsentParams, SetMyProfileConsentResponse,
  UpdateMyProfilePreferencesBody, UpdateMyProfilePreferencesResponse,
} from "@workspace/api-zod";
import { requireLearner } from "../lib/auth";
import { activityPage, eraseActivity, profileExport, profileView, setConsent, staffProfileView, updatePreferences } from "../lib/profile";

const router: IRouter = Router();
router.use("/profile", requireLearner);

router.get("/profile", async (req, res): Promise<void> => {
  res.json(GetMyProfileResponse.parse(await profileView(req.learner!)));
});

router.patch("/profile", async (req, res): Promise<void> => {
  const parsed = UpdateMyProfilePreferencesBody.safeParse(req.body);
  if (!parsed.success || (parsed.data.language === undefined && parsed.data.studyWindow === undefined)) {
    res.status(400).json({ error: "Choose a language or a study time." });
    return;
  }
  await updatePreferences(req.learner!, parsed.data);
  res.json(UpdateMyProfilePreferencesResponse.parse(await profileView(req.learner!)));
});

router.get("/profile/activity", async (req, res): Promise<void> => {
  const parsed = ListMyProfileActivityQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Invalid page." }); return; }
  const page = await activityPage(req.learner!.id, { before: parsed.data.before, limit: parsed.data.limit ?? 50 });
  res.json(ListMyProfileActivityResponse.parse(page));
});

router.delete("/profile/activity", async (req, res): Promise<void> => {
  await eraseActivity(req.learner!.id);
  res.status(204).end();
});

router.put("/profile/consents/:purpose", async (req, res): Promise<void> => {
  const params = SetMyProfileConsentParams.safeParse(req.params);
  const body = SetMyProfileConsentBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Choose a known purpose and whether you agree." }); return; }
  await setConsent(req.learner!.id, params.data.purpose, body.data.granted);
  res.json(SetMyProfileConsentResponse.parse(await profileView(req.learner!)));
});

router.get("/profile/export", async (req, res): Promise<void> => {
  res.setHeader("Content-Disposition", "attachment; filename=\"adhyayaan-profile.json\"");
  res.json(ExportMyProfileResponse.parse(await profileExport(req.learner!)));
});

router.get("/profile/learners/:id", async (req, res): Promise<void> => {
  const viewer = req.learner!;
  if (viewer.role === "student") { res.status(403).json({ error: "Only guides and admins can open another learner's profile." }); return; }
  const result = await staffProfileView(viewer, String(req.params.id));
  if (result.status === "forbidden") { res.status(403).json({ error: "You can only open profiles of learners assigned to you." }); return; }
  if (result.status === "missing") { res.status(404).json({ error: "This learner has no profile yet." }); return; }
  res.json(GetLearnerProfileForStaffResponse.parse(result.profile));
});

export default router;

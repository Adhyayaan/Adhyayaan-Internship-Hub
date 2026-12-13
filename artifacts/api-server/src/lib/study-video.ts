import type { StudyBookBlock } from "@workspace/db";

type VideoBlock = Extract<StudyBookBlock, { type: "video" }>;

export function studyVideo(block: VideoBlock, audience: "student" | "editor"): Pick<VideoBlock, "type"> & Partial<VideoBlock> {
  const { videoUrl, ...details } = block;
  const playable = videoUrl?.startsWith("/api/") || videoUrl?.startsWith("https://");
  if (audience === "editor") return playable ? block : details;

  // Preserve block positions because saved checklist state is keyed by index.
  if (!playable) return { type: block.type };
  return { type: block.type, heading: block.heading, videoUrl, captionsUrl: block.captionsUrl };
}

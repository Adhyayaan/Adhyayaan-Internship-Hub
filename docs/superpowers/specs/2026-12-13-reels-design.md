# Reels: short learning videos for students

Status: draft for approval, 2026-12-13

## Intent

Students get a **Reels** section: a feed of short, phone-sized (9:16) videos, educational and motivational, in English, Hindi and Bengali. Each one teaches a small useful thing or encourages the student to keep going with their internship. The superadmin controls what is in the feed: upload and delete. Later, an AI workflow will add 5 reels a day; this release prepares for that but does not build it. This release also ships 10 seed reels: 4 English, 3 Hindi, 3 Bengali.

## Goals

- Students see a vertical, swipeable feed of reels on phone and desktop.
- Each reel carries metadata: title, caption, language, hashtags, category (educational or motivational), duration, transcript, and source (seed, superadmin, AI).
- The superadmin can upload a reel with its metadata and delete any reel.
- Videos are stored in the private S3 bucket and streamed through the API after an access check, the same way lesson videos are.
- 10 seed reels, made as animated motion graphics with HyperFrames (HTML rendered to video), narrated in their own language with the existing narration service (Sarvam, with OpenRouter as fallback), with captions burned in.

## Non-goals (this release)

- The daily AI generation workflow. The data model and an upload path it can use are ready; the scheduler and generator are not built.
- Likes, comments, shares, follows, view counts or recommendations.
- Guides or students uploading reels.
- Editing a reel after upload (delete and upload again).

## Anti-goals (a failure even if it works)

- Made-up facts, statistics, testimonials or quotes attributed to real people. Motivational content encourages; it does not invent evidence (project rule: never fabricate).
- Autoplay with sound. Reels autoplay muted with captions; sound turns on only when the student taps.
- A feed that pulls students away from their internship work. Reels are short (20 to 45 seconds) and point back to learning, not endless entertainment.
- Literal-translation Hindi or Bengali. Each language edition is written natively (see `.agents/memory/plain-language.md`).
- Public, downloadable video URLs. The bucket stays private.

## Constraints

- Contract-first API: new endpoints and bodies go in `lib/api-spec/openapi.yaml`, then codegen.
- Drizzle schema in `lib/db/src/schema/`; schema change via `db push`, no migration scripts or startup DDL.
- Storage via the existing content storage helpers (`content-assets.ts`, `s3-storage.ts`); never store video bytes in Postgres.
- UI follows `design.md`: Adhyayaan tokens, no generic AI visuals, `prefers-reduced-motion`, keyboard and screen-reader usable, captions and transcript for spoken video, confirmation before delete.
- Plain language (simple English, natural Hindi, native West Bengal Bengali).
- Rendered videos are not committed to git; they are uploaded once and stored durably (`.agents/memory/instructional-videos.md`).

## Approaches considered

1. **Narrated text videos with the existing ffmpeg pipeline.** Cheapest and reuses the chapter-video code, but looks plain.
2. **Animated motion graphics with HyperFrames (chosen by the project owner).** HTML compositions rendered to 1080x1920 video, with narration and timed captions. More polished and engaging; adds a render toolchain used only offline, not on the server.
3. **Superadmin uploads phone-recorded videos only.** Fastest feature, but no seed reels exist on day one.

The owner picked **2**.

## Design

### What students see

- A new **Reels** destination in the student navigation (in the bottom bar's "More" sheet on phone, in the side list on desktop), at `/reels`.
- Full-height vertical feed, one reel per screen, snap scrolling (swipe on phone; arrow keys and buttons on desktop). On desktop the video sits in a centred 9:16 frame.
- Each reel autoplays **muted** when it is on screen and pauses when it leaves. A visible sound button unmutes. Captions are burned into the video; a "Transcript" button opens the full text.
- Overlay shows title, caption, hashtags and a language label. Language chips at the top (All, English, हिन्दी, বাংলা) filter the feed; the default is All.
- Newest first. Empty, loading and error states explain what happened and what to do next.

```
┌───────────────────────┐
│ All  English हिन्दी বাংলা │
│                       │
│     (9:16 video)      │
│                       │
│ Ask before you record │
│ #fieldwork #ethics    │
│ English · 0:32        │
│ [🔇] [Transcript]     │
└───────────────────────┘
```

### Who can see it

Any signed-in student, and the superadmin. Signed-out visitors get the usual sign-in wall. Guides and admins do not get the menu item.

### Superadmin screen

`/superadmin/reels`: a list of all reels (thumbnail, title, language, category, source, date) with **Upload reel** and **Delete**.

- Upload form: video file (MP4, up to 60 MB, up to 90 seconds), title, caption, language (en, hi, bn), category, hashtags, transcript (required).
- Delete asks for confirmation and says it cannot be undone. It removes the row and the stored video.

### Data

New table `reels`:

| column | notes |
|---|---|
| id | uuid |
| title, caption, transcript | text |
| language | `en` / `hi` / `bn` (text, so more codes can be added) |
| category | `educational` / `motivational` |
| hashtags | text[], stored without `#` |
| storageKey, contentType, size, sha256, durationSeconds | video file |
| posterKey | still image for the list and before playback (nullable) |
| source | `seed` / `superadmin` / `ai` |
| createdBy | user id (nullable for seed and AI) |
| createdAt | timestamp |

### API (added to the OpenAPI spec)

- `GET /api/reels?language=` (student or superadmin): newest first, paginated.
- `GET /api/reels/{id}/video` and `/poster`: streamed from S3 with range support (`sendS3Object`), only for students and superadmin.
- `POST /api/superadmin/reels` (superadmin): upload video plus metadata. The server checks file type, size and duration (ffprobe) before storing.
- `DELETE /api/superadmin/reels/{id}` (superadmin).

The later AI workflow will create reels through the same server code with `source: "ai"`.

### The 10 seed reels

- 4 English, 3 Hindi, 3 Bengali; mixed educational and motivational, tied to what our interns do (fieldwork, consent and ethics, keeping a logbook, asking good questions, bookkeeping habits, steady weekly progress, learning from mistakes).
- Each: 20 to 45 seconds, 1080x1920, HyperFrames animation, narration in its own language, burned-in captions, a poster frame.
- Scripts and metadata (title, caption, hashtags, language, category, transcript) live in the repo as one JSON manifest; the composition sources live next to it. Rendered MP4s do not go into git.
- A seed step (`content:seed -- --reels <folder>`, like `--videos`) uploads the rendered files and inserts the rows, skipping reels already stored. It runs only when that flag is given, so normal deploys never look for files that are not in git.
- I will show you the 10 scripts for approval before rendering, and the rendered videos before anything is uploaded to the real bucket or database.

## Calls I made (correct any)

- Reels are for students and superadmin only, not guides or admins.
- Feed filter by language with "All" as default, rather than defaulting to the student's language.
- Limits: 60 MB and 90 seconds per upload.
- No likes, views or comments in this release.
- Delete is a hard delete (row and stored file).

## Left to the builder

Exact component structure, pagination size, poster extraction method, HyperFrames composition details, and the order of work, within the rules above.

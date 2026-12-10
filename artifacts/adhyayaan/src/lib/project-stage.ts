export type StageState = 'done' | 'active' | 'pending';
export type ProjectStage = { state: StageState; note: string };

type StageProject = {
  title: string;
  assignedAt: string;
  latestSubmission: { evaluationStatus: 'pending' | 'ready' | 'failed'; submittedAt: string } | null;
};

/**
 * Where the learner's current guide project stands in brief → submit → AI feedback → guide review.
 * An open brief comes first, because submitting it is the next thing to do; otherwise the most
 * recently submitted project is shown.
 */
export function projectStages(projects: StageProject[]): { title: string | null; stages: ProjectStage[] } {
  const open = projects.filter((p) => !p.latestSubmission).sort((a, b) => b.assignedAt.localeCompare(a.assignedAt))[0];
  const submitted = projects.filter((p) => p.latestSubmission)
    .sort((a, b) => b.latestSubmission!.submittedAt.localeCompare(a.latestSubmission!.submittedAt))[0];
  const project = open ?? submitted;
  if (!project) {
    return { title: null, stages: [
      { state: 'pending', note: 'No brief yet' }, { state: 'pending', note: 'After the brief' },
      { state: 'pending', note: 'After you submit' }, { state: 'pending', note: 'After AI feedback' },
    ] };
  }
  const status = project.latestSubmission?.evaluationStatus;
  const stages: ProjectStage[] = !status ? [
    { state: 'done', note: 'Brief received' }, { state: 'active', note: 'Your next step' },
    { state: 'pending', note: 'After you submit' }, { state: 'pending', note: 'After AI feedback' },
  ] : status === 'ready' ? [
    { state: 'done', note: 'Completed' }, { state: 'done', note: 'Submitted' },
    { state: 'done', note: 'Ready to read' }, { state: 'active', note: 'With your guide' },
  ] : [
    { state: 'done', note: 'Completed' }, { state: 'done', note: 'Submitted' },
    { state: 'active', note: status === 'pending' ? 'Being prepared' : 'Not available yet' }, { state: 'pending', note: 'After AI feedback' },
  ];
  return { title: project.title, stages };
}

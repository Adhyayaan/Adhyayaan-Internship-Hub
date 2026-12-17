const art = (file: string) => `${import.meta.env.BASE_URL}auth/${file}`;

/** The lower-right scene of the sign-in panel: the approved student artwork with three analytics cards. Every figure on the cards is an illustrative sample (the progress card says so); none is user data. */
export function LearningIllustration() {
  return (
    <div className="auth-scene" data-testid="auth-illustration">
      <img className="auth-scene-student" src={art('student-hero.webp')} alt="" width={1122} height={1402} loading="lazy" decoding="async" />
      <img className="auth-card auth-card-progress" src={art('learning-progress.svg')} alt="" width={350} height={208} loading="lazy" decoding="async" />
      <img className="auth-card auth-card-hours" src={art('hours-logged.svg')} alt="" width={320} height={120} loading="lazy" decoding="async" />
      <img className="auth-card auth-card-score" src={art('practice-score.svg')} alt="" width={320} height={120} loading="lazy" decoding="async" />
    </div>
  );
}

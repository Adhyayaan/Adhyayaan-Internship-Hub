import { useEffect, useState } from 'react';
import { useCompleteProfile } from '@workspace/api-client-react';
import { AboutYou } from '../src/components/auth/AboutYou';
import { AuthButton, AuthFrame, AuthSub, AuthTitle, ErrorNote } from '../src/components/auth/AuthFrame';
import { useAuth, useResetForSession } from '../src/lib/auth';
import { errMsg, stageProblem, type StageForm } from '../src/shared';
import { fonts } from '../src/theme';
import { T } from '../src/ui/Text';

// Port of CompleteProfile in artifacts/adhyayaan/src/pages/auth.tsx (accounts made with Google).
export default function CompleteProfile() {
  const { user } = useAuth();
  const save = useCompleteProfile();
  const reset = useResetForSession();
  const [f, setF] = useState<StageForm>({ lifeStage: '', college: '', discipline: '' });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (user) setF((c) => ({ lifeStage: c.lifeStage || user.lifeStage, college: c.college || user.college, discipline: c.discipline || user.discipline }));
  }, [user]);
  if (!user) return null;

  const submit = async () => {
    setErr(null);
    const problem = stageProblem(f);
    if (problem || !f.lifeStage) return setErr(problem);
    try { await reset(await save.mutateAsync({ data: { lifeStage: f.lifeStage, college: f.college.trim(), discipline: f.discipline.trim() } })); }
    catch (x) { setErr(errMsg(x)); }
  };

  return (
    <AuthFrame principles={false}>
      <T variant="kicker" style={{ color: '#8A5A00' }}>One more step</T>
      <AuthTitle>{`Welcome, ${user.name.split(/\s+/)[0]}.`}</AuthTitle>
      <AuthSub>You signed in as <T style={{ fontFamily: fonts.bold }}>{user.email}</T>. Tell us a little about yourself, so we can suggest the right internships.</AuthSub>
      <AboutYou f={f} onChange={(value) => { setErr(null); setF(value); }} />
      <ErrorNote err={err} />
      <AuthButton onPress={submit} busy={save.isPending} busyLabel="Saving">Continue</AuthButton>
    </AuthFrame>
  );
}

import { Briefcase, Check, Coffee, GraduationCap, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { COURSE_EXAMPLE, STAGE_GROUPS, groupOf, isStudying, type StageForm } from '@/lib/life-stage';

const STAGE_ICON = { studying: GraduationCap, job: Search, working: Briefcase, break: Coffee } as const;

const inputClass = 'auth-input h-12 px-4 text-[15px]';

/** One question with four big answers; students then pick their level. Then one or two short text fields. */
export function AboutYou({ f, onChange }: { f: StageForm; onChange: (next: StageForm) => void }) {
  const group = groupOf(f.lifeStage);
  const studying = isStudying(f.lifeStage);
  const example = f.lifeStage ? COURSE_EXAMPLE[f.lifeStage] : undefined;
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-[15px] font-semibold text-primary">Which sounds most like you?</legend>
        <div className="mt-3 grid gap-2.5">
          {STAGE_GROUPS.map((g) => {
            const chosen = group?.key === g.key;
            const Icon = STAGE_ICON[g.key as keyof typeof STAGE_ICON];
            return (
              <label key={g.key} className={`relative flex min-h-[72px] cursor-pointer items-center gap-3 rounded-2xl border-2 bg-white px-4 py-3 pr-10 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#FFBF40]/45 ${chosen ? 'border-primary bg-[#FFBF40]/10' : 'border-[#E6DCC8] hover:border-primary/40'}`} data-testid={`card-stage-${g.key}`}>
                <input type="radio" name="stage-group" className="sr-only" checked={chosen}
                  onChange={() => onChange({ ...f, lifeStage: g.options[0]!.stage })} />
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${chosen ? 'bg-[#FFBF40] text-primary' : 'bg-[#F1EBDF] text-primary'}`} aria-hidden><Icon className="h-5 w-5" /></span>
                <span className="min-w-0">
                  <span className="block font-semibold text-primary">{g.title}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{g.hint}</span>
                </span>
                {chosen && <Check className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden />}
              </label>
            );
          })}
        </div>
      </fieldset>

      {group && group.options.length > 1 && (
        <fieldset>
          <legend className="text-[13px] font-medium text-primary">{studying ? 'What are you studying?' : 'Which one?'}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {group.options.map((o) => {
              const chosen = f.lifeStage === o.stage;
              return (
                <label key={o.stage} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-medium transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#FFBF40]/45 ${chosen ? 'border-primary bg-primary text-primary-foreground' : 'border-[#E6DCC8] bg-white text-primary hover:border-primary/40'}`} data-testid={`chip-stage-${o.stage}`}>
                  <input type="radio" name="stage" className="sr-only" checked={chosen} onChange={() => onChange({ ...f, lifeStage: o.stage })} />
                  {o.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {group && (
        <div className={studying ? 'grid gap-4 sm:grid-cols-2' : ''}>
          {studying && (
            <div className="space-y-1.5">
              <Label htmlFor="college" className="text-[13px] font-semibold text-primary">College or school</Label>
              <Input id="college" maxLength={200} required autoComplete="organization" value={f.college} onChange={(e) => onChange({ ...f, college: e.target.value })} placeholder={example?.college} className={inputClass} data-testid="input-college" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="discipline" className="text-[13px] font-semibold text-primary">{studying ? 'Course' : 'Highest qualification'}</Label>
            <Input id="discipline" minLength={2} maxLength={100} required value={f.discipline} onChange={(e) => onChange({ ...f, discipline: e.target.value })} placeholder={example?.course ?? 'B.Com, B.Sc Physics, Diploma…'} className={inputClass} data-testid="input-discipline" />
          </div>
        </div>
      )}
    </div>
  );
}

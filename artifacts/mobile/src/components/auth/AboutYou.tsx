import { Pressable, StyleSheet, View } from 'react-native';
import { Briefcase, Check, Coffee, GraduationCap, Search } from 'lucide-react-native';
import { COURSE_EXAMPLE, STAGE_GROUPS, groupOf, isStudying, type StageForm } from '../../shared';
import { colors, fonts } from '../../theme';
import { T } from '../../ui/Text';
import { AuthField } from './AuthFrame';
import { auth } from './palette';

const STAGE_ICON = { studying: GraduationCap, job: Search, working: Briefcase, break: Coffee } as const;

/** Native port of components/auth/about-you.tsx: four big answers, then the level, then one or two fields. */
export function AboutYou({ f, onChange }: { f: StageForm; onChange: (next: StageForm) => void }) {
  const group = groupOf(f.lifeStage);
  const studying = isStudying(f.lifeStage);
  const example = f.lifeStage ? COURSE_EXAMPLE[f.lifeStage] : undefined;
  return (
    <View style={styles.wrap}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Which sounds most like you?" style={styles.group}>
        <T style={styles.legend}>Which sounds most like you?</T>
        {STAGE_GROUPS.map((g) => {
          const chosen = group?.key === g.key;
          const Icon = STAGE_ICON[g.key as keyof typeof STAGE_ICON];
          return (
            <Pressable
              key={g.key}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              accessibilityLabel={`${g.title}. ${g.hint}`}
              onPress={() => onChange({ ...f, lifeStage: g.options[0]!.stage })}
              style={[styles.card, chosen && styles.cardChosen]}
            >
              <View style={[styles.icon, chosen && styles.iconChosen]}><Icon size={20} color={colors.primary} /></View>
              <View style={styles.flex}>
                <T style={styles.cardTitle}>{g.title}</T>
                <T variant="small">{g.hint}</T>
              </View>
              {chosen ? <Check size={20} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>

      {group && group.options.length > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={studying ? 'What are you studying?' : 'Which one?'} style={styles.group}>
          <T style={styles.legendSmall}>{studying ? 'What are you studying?' : 'Which one?'}</T>
          <View style={styles.chips}>
            {group.options.map((o) => {
              const chosen = f.lifeStage === o.stage;
              return (
                <Pressable key={o.stage} accessibilityRole="radio" accessibilityState={{ checked: chosen }} onPress={() => onChange({ ...f, lifeStage: o.stage })} style={[styles.chip, chosen && styles.chipChosen]}>
                  <T style={[styles.chipText, chosen && styles.chipTextChosen]}>{o.label}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {group ? (
        <View style={styles.group}>
          {studying ? (
            <AuthField label="College or school" maxLength={200} autoComplete="organization" value={f.college} onChangeText={(college) => onChange({ ...f, college })} placeholder={example?.college} />
          ) : null}
          <AuthField label={studying ? 'Course' : 'Highest qualification'} maxLength={100} value={f.discipline} onChangeText={(discipline) => onChange({ ...f, discipline })} placeholder={example?.course ?? 'B.Com, B.Sc Physics, Diploma…'} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 22 },
  group: { gap: 10 },
  flex: { flex: 1 },
  legend: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  legendSmall: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  card: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 2, borderColor: '#E6DCC8', backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12 },
  cardChosen: { borderColor: colors.primary, backgroundColor: '#FFF6E3' },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#F1EBDF', alignItems: 'center', justifyContent: 'center' },
  iconChosen: { backgroundColor: auth.gold },
  cardTitle: { fontFamily: fonts.bold, color: colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: '#E6DCC8', backgroundColor: '#fff', paddingHorizontal: 16 },
  chipChosen: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  chipTextChosen: { color: colors.primaryForeground },
});

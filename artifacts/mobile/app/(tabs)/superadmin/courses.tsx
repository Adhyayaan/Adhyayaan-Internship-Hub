import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useListCourses, type Course } from '@workspace/api-client-react';
import { disciplineColors, plural } from '../../../src/shared';
import { space } from '../../../src/theme';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { DisciplineArtwork } from '../../../src/components/explore/Discipline';
import { AdminHero, Badge, FilterBar, ListPanel, ListRow, Section } from '../../../src/components/superadmin/Parts';
import { num } from '../../../src/components/superadmin/format';

// Port of SuperadminCoursesPage (superadmin-courses.tsx): the library, filtered by category; the hours filter is left out.

const haystack = (c: Course) => `${c.title} ${c.category} ${c.disciplines.join(' ')}`.toLowerCase();

export default function SuperadminCourses() {
  const courses = useListCourses();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const all = courses.data ?? [];
  const categories = useMemo(() => [{ id: 'all', label: 'All' }, ...[...new Set(all.map((c) => c.category))].sort().map((c) => ({ id: c, label: c }))], [all]);
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((c) => (category === 'all' || c.category === category) && (!q || haystack(c).includes(q)));
  }, [all, search, category]);
  const drafts = all.filter((c) => c.draft).length;
  const modules = all.reduce((n, c) => n + c.modules.length, 0);

  return (
    <Screen onRefresh={() => courses.refetch()} refreshing={courses.isRefetching}>
      <AdminHero
        kicker="Content"
        title="Course library"
        sub="Every pathway in the catalogue. Open one to see its modules and read its book."
        stats={courses.data ? [['Courses', num(all.length)], ['Modules', num(modules)], ['Drafts', num(drafts)]] : undefined}
      />
      <Section kicker="Catalogue" title="Courses" count={courses.data ? num(list.length) : undefined}>
        <FilterBar search={search} onSearch={setSearch} placeholder="Title, category or discipline" searchLabel="Search courses" value={category} options={categories} onChange={setCategory} filterLabel="Category" />
        {courses.isError && !courses.data ? <ErrorPanel error={courses.error} onRetry={() => courses.refetch()} />
          : !courses.data ? <CardSkeletons n={4} height={72} />
            : list.length === 0 ? <Empty title="No courses match" body="Try another title, category or discipline." />
              : (
                <ListPanel>
                  {list.map((c) => (
                    <ListRow
                      key={c.id}
                      onPress={() => router.push(`/superadmin/courses/${c.id}` as never)}
                      label={`${c.title}, ${c.category}, ${c.hours} hours${c.draft ? ', draft' : ''}. Open course`}
                      leading={<View style={s.art}><DisciplineArtwork theme={disciplineColors(c.category)} size="mini" /></View>}
                      title={c.title}
                      meta={`${c.category} · ${c.hours} h · ${plural(c.modules.length, 'module')}`}
                      trailing={c.draft ? <Badge text="Draft" tone="turmeric" /> : undefined}
                    />
                  ))}
                </ListPanel>
              )}
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  art: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden', marginVertical: space.xs },
});

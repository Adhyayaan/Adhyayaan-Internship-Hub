import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { MessageCircle, SendHorizontal, Trash2, X } from 'lucide-react-native';
import {
  createReelComment, deleteReelComment, getListReelCommentsQueryKey, listReelComments,
  type Reel, type ReelComment, type ReelCommentPage,
} from '@workspace/api-client-react';
import { errMsg, formatCount, initials, timeAgo } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { Button } from '../../ui/Button';

// Port of components/reels/reel-comments.tsx as a bottom sheet.

const MAX = 500;
const TONES = [
  { bg: '#202b6f1a', fg: colors.primary }, { bg: '#e5532e26', fg: colors.accent },
  { bg: '#2c6d6a26', fg: colors.ledger }, { bg: '#f0a91933', fg: colors.primary },
];
const toneOf = (name: string) => TONES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TONES.length]!;

export function ReelComments({ reel, open, onClose, onCountChange }: { reel: Reel; open: boolean; onClose: () => void; onCountChange: (delta: number) => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const key = [...getListReelCommentsQueryKey(reel.id), 'sheet'];
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => listReelComments(reel.id, { page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage ?? undefined,
    enabled: open,
  });
  // A comment posted here is added to the first page, so a later page can repeat it: show each once.
  const seen = new Set<string>();
  const comments = (query.data?.pages.flatMap((page) => page.comments) ?? []).filter((c) => !seen.has(c.id) && !!seen.add(c.id));
  const total = query.data?.pages[0]?.total ?? reel.commentCount;
  const update = (change: (pages: ReelCommentPage[]) => ReelCommentPage[]) =>
    queryClient.setQueryData<InfiniteData<ReelCommentPage>>(key, (data) => data && { ...data, pages: change(data.pages) });

  const post = async () => {
    const body = draft.trim();
    if (!body || body.length > MAX || posting) return;
    setPosting(true);
    try {
      const comment = await createReelComment(reel.id, { body });
      update((pages) => pages.map((page, i) => (i === 0 ? { ...page, comments: [comment, ...page.comments], total: page.total + 1 } : page)));
      onCountChange(1);
      setDraft('');
    } catch (error) {
      Alert.alert('Could not post your comment', errMsg(error));
    } finally {
      setPosting(false);
    }
  };

  const remove = (comment: ReelComment) => {
    Alert.alert(comment.mine ? 'Delete your comment?' : `Remove this comment by ${comment.authorName}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: comment.mine ? 'Delete' : 'Remove', style: 'destructive', onPress: async () => {
          setRemoving(comment.id);
          try {
            await deleteReelComment(reel.id, comment.id);
            update((pages) => pages.map((page, i) => ({ ...page, comments: page.comments.filter((c) => c.id !== comment.id), total: i === 0 ? Math.max(0, page.total - 1) : page.total })));
            onCountChange(-1);
          } catch (error) {
            Alert.alert('Could not remove the comment', errMsg(error));
          } finally {
            setRemoving(null);
          }
        },
      },
    ]);
  };

  const tooLong = draft.trim().length > MAX;

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close comments" />
      <KeyboardAvoidingView behavior="padding" style={s.sheetWrap}>
        <SafeAreaView edges={['bottom']} style={s.sheet}>
          <View style={s.grip} />
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <T variant="h3">Comments <T style={s.total}>{formatCount(total)}</T></T>
              <T numberOfLines={1} variant="small">{reel.title}</T>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close comments" hitSlop={8} style={s.close}><X size={20} color={colors.mutedForeground} /></Pressable>
          </View>
          <FlatList
            data={comments}
            keyExtractor={(c) => c.id}
            contentContainerStyle={s.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={query.isLoading ? (
              <View style={s.row}><ActivityIndicator color={colors.primary} /><T variant="small">Loading comments…</T></View>
            ) : query.isError ? (
              <View style={{ gap: space.md }}><T variant="small">{errMsg(query.error)}</T><Button size="sm" variant="outline" onPress={() => void query.refetch()} style={{ alignSelf: 'flex-start' }}>Try again</Button></View>
            ) : (
              <View style={s.empty}>
                <MessageCircle size={40} color="#5c607a99" />
                <T style={s.emptyTitle}>No comments yet</T>
                <T variant="small" style={{ textAlign: 'center' }}>Start the conversation. Share what you learned or ask a question.</T>
              </View>
            )}
            renderItem={({ item: c }) => {
              const tone = toneOf(c.authorName);
              return (
                <View style={s.comment}>
                  <View style={[s.avatar, { backgroundColor: tone.bg }]}><T style={[s.avatarText, { color: tone.fg }]}>{initials(c.authorName) || '?'}</T></View>
                  <View style={{ flex: 1 }}>
                    <View style={s.byline}>
                      <T style={s.author}>{c.mine ? 'You' : c.authorName}</T>
                      {c.authorIsTeam ? <T style={s.team}>Adhyayaan team</T> : null}
                      <T variant="small">{timeAgo(c.createdAt)}</T>
                    </View>
                    <T style={s.body}>{c.body}</T>
                  </View>
                  {c.canDelete ? (
                    <Pressable onPress={() => remove(c)} disabled={removing === c.id} accessibilityRole="button" accessibilityLabel={c.mine ? 'Delete your comment' : `Remove comment by ${c.authorName}`} style={s.del}>
                      {removing === c.id ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : <Trash2 size={16} color={colors.mutedForeground} />}
                    </Pressable>
                  ) : null}
                </View>
              );
            }}
            ListFooterComponent={query.hasNextPage ? (
              <Button variant="ghost" size="sm" onPress={() => void query.fetchNextPage()} loading={query.isFetchingNextPage}>Show more comments</Button>
            ) : null}
          />
          <View style={s.form}>
            <View style={s.row}>
              <TextInput value={draft} onChangeText={setDraft} placeholder="Add a comment…" placeholderTextColor={colors.mutedForeground} multiline
                maxLength={MAX + 200} editable={!posting} accessibilityLabel="Add a comment" style={[s.input, tooLong && { borderColor: colors.destructive }]} />
              <Pressable onPress={() => void post()} disabled={!draft.trim() || tooLong || posting} accessibilityRole="button" accessibilityLabel="Post comment"
                style={[s.send, (!draft.trim() || tooLong || posting) && { opacity: 0.5 }]}>
                {posting ? <ActivityIndicator size="small" color="#fff" /> : <SendHorizontal size={20} color="#fff" />}
              </Pressable>
            </View>
            <View style={s.help}>
              <T style={[s.helpText, tooLong && { color: colors.destructive }]}>Be kind and helpful. Other students can see your comment.</T>
              {draft.length > MAX - 100 ? <T style={[s.helpText, tooLong && { color: colors.destructive }]}>{draft.trim().length}/{MAX}</T> : null}
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: { height: '78%', backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  grip: { alignSelf: 'center', width: 40, height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  total: { fontSize: 14, color: colors.mutedForeground },
  close: { padding: 6 },
  list: { padding: space.xl, gap: space.lg, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  empty: { alignItems: 'center', paddingVertical: space.xxl, gap: space.sm },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  comment: { flexDirection: 'row', gap: space.md },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 12 },
  byline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  author: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  team: { fontFamily: fonts.bold, fontSize: 10, color: colors.primaryForeground, backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  body: { fontSize: 14, lineHeight: 22, color: colors.foreground, marginTop: 2 },
  del: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  form: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
  input: { flex: 1, minHeight: 44, maxHeight: 112, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, backgroundColor: colors.background, paddingHorizontal: space.lg, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 14, color: colors.foreground },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  help: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, marginTop: 6, paddingHorizontal: 4 },
  helpText: { fontSize: 11, color: colors.mutedForeground, flexShrink: 1 },
});

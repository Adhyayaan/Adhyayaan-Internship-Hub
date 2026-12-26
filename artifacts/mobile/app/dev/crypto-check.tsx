import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { colors } from '../../src/theme';

// Development-only self-check: runs the web's chat-crypto.ts flows on this phone's native crypto (quick-crypto),
// so a gap in its Web Crypto support shows here instead of as unreadable mentorship messages.
// Open with adhyayaan:///dev/crypto-check in a development build.

type Row = { name: string; ok: boolean; ms: number; note?: string };
const E = 'e0000000-0000-4000-8000-000000000001';

async function run(push: (r: Row) => void) {
  const step = async (name: string, fn: () => Promise<string | void>) => {
    const t = Date.now();
    try { const note = await fn(); push({ name, ok: true, ms: Date.now() - t, note: note || undefined }); }
    catch (e) { push({ name, ok: false, ms: Date.now() - t, note: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }); }
  };
  const must = (cond: unknown, why: string) => { if (!cond) throw new Error(why); };
  const rejects = async (p: Promise<unknown>, why: string) => { try { await p; } catch { return; } throw new Error(`should have failed: ${why}`); };
  const c = await import('../../../adhyayaan/src/lib/chat-crypto');
  const ctx = { enrollmentId: E, messageId: 'm1', senderId: 'student-1', kind: 'text' as const };

  let student!: Awaited<ReturnType<typeof c.createAccountIdentity>>;
  let guide!: Awaited<ReturnType<typeof c.createAccountIdentity>>;
  const secret = c.newRecoveryCode();
  await step('account key: create (ECDH, HKDF, AES-GCM)', async () => {
    student = await c.createAccountIdentity('student-1', secret);
    guide = await c.createAccountIdentity('guide-1', c.newRecoveryCode());
  });
  await step('account key: reopen, wrong secret refused', async () => {
    const again = await c.unlockAccountIdentity('student-1', student.record, secret);
    must(again.keyId === student.identity.keyId, 'key id changed');
    await rejects(c.unlockAccountIdentity('student-1', student.record, c.newRecoveryCode()), 'wrong secret');
    await rejects(c.unlockAccountIdentity('guide-1', student.record, secret), 'wrong account');
  });
  await step('conversation: both sides derive one key; message round-trips', async () => {
    const me = { userId: 'student-1', publicKey: student.identity.publicKey };
    const peer = { userId: 'guide-1', publicKey: guide.identity.publicKey };
    const k1 = await c.deriveVerifiedThreadKey(student.identity.privateKey, me, peer, E, 't1');
    const k2 = await c.deriveVerifiedThreadKey(guide.identity.privateKey, peer, me, E, 't1');
    const ct = await c.encryptPayload(k1, 't1', ctx, { v: 1, body: 'Please send your Week 3 log.' });
    must(!ct.includes('Week 3'), 'plaintext leaked');
    must((await c.decryptPayload(k2, ctx, ct)).body === 'Please send your Week 3 log.', 'body differs');
    await rejects(c.decryptPayload(k2, { ...ctx, senderId: 'guide-1' }, ct), 're-attributed message');
    await rejects(c.decryptPayload(k2, ctx, ct.slice(0, -2) + (ct.endsWith('A') ? 'BB' : 'AA')), 'tampered message');
    const backup = await c.sealThreadKeyBackup(student.identity, 'student-1', E, 't1', k1);
    const opened = await c.openThreadKeyBackup(student.identity, 'student-1', E, { ...backup, ephemeralPublicKey: null });
    must(opened && (await c.decryptPayload(opened, ctx, ct)).body.startsWith('Please'), 'backup did not open');
  });
  await step('wrapped key (older chats)', async () => {
    const { threadKeyId, key } = await c.newThreadKey();
    const context = { enrollmentId: E, recipientId: 'guide-1', recipientKeyId: guide.identity.keyId, threadKeyId };
    const wrap = await c.wrapThreadKey(key, guide.identity.publicKey, context);
    const back = await c.unwrapThreadKey(wrap, guide.identity.privateKey, context);
    const ct = await c.encryptPayload(key, threadKeyId, ctx, { v: 1, body: 'hi' });
    must((await c.decryptPayload(back, ctx, ct)).body === 'hi', 'unwrap failed');
  });
  await step('files round-trip with their own key', async () => {
    const original = new TextEncoder().encode('%PDF-1.7 internship report').buffer as ArrayBuffer;
    const { bytes, key, iv } = await c.encryptFile(original);
    must(bytes.byteLength === original.byteLength + 16, 'size');
    must(new TextDecoder().decode(await c.decryptFile(bytes.buffer, key, iv)) === '%PDF-1.7 internship report', 'content');
  });
  await step('signed device messages (ECDSA, earlier versions)', async () => {
    const a = await c.openChatDevice('student-1', await c.createChatDevice('student-1'));
    const b = await c.openChatDevice('guide-1', await c.createChatDevice('guide-1'));
    const devices = [{ ...a, userId: 'student-1' }, { ...b, userId: 'guide-1' }].map(({ id, publicKey, signingPublicKey, userId }) => ({ id, publicKey, signingPublicKey, userId }));
    const roster = await c.chatRosterFingerprint(devices);
    const ct = await c.encryptDeviceMessage(a, devices, roster, ctx, { v: 1, body: 'signed' });
    must((await c.decryptDeviceMessage(b, ctx, ct, devices)).body === 'signed', 'device message');
  });
  await step('PIN key at full strength (PBKDF2, 600,000 rounds)', async () => {
    const { record } = await c.createIdentity('student-1', '482913');
    await c.unlockIdentity('student-1', record, '482913');
    await rejects(c.unlockIdentity('student-1', record, '000000'), 'wrong PIN');
  });
}

export default function CryptoCheck() {
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => { if (__DEV__) void run((r) => setRows((x) => [...x, r])).catch((e) => setRows((x) => [...x, { name: 'load chat-crypto', ok: false, ms: 0, note: String(e) }])).finally(() => setDone(true)); }, []);
  if (!__DEV__) return null;
  return (
    <Screen>
      <T variant="h2">Chat crypto self-check</T>
      {rows.map((r) => (
        <View key={r.name} style={{ gap: 2 }}>
          <T variant="label" style={{ color: r.ok ? colors.ledger : colors.destructive }}>{r.ok ? 'PASS' : 'FAIL'} · {r.name} · {r.ms} ms</T>
          {r.note ? <T variant="small">{r.note}</T> : null}
        </View>
      ))}
      <T variant="muted">{done ? `Done: ${rows.filter((r) => r.ok).length}/${rows.length} passed` : 'Running…'}</T>
    </Screen>
  );
}

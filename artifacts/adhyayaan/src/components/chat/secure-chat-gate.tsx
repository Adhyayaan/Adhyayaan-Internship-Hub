import { useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SecureThread } from '@/lib/secure-chat';

export function SecureChatGate({ secure, contactName, courseTitle }: { secure: SecureThread; contactName: string; courseTitle: string }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await secure.unlock(pin); setPin(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not unlock chat.'); }
    finally { setBusy(false); }
  }

  const locked = secure.status === 'locked';
  const failed = secure.status === 'error';
  return <section aria-labelledby="secure-chat-title" data-testid={`secure-chat-${secure.status}`}
    className="flex min-h-[28rem] min-w-0 flex-col justify-center rounded-3xl border border-border bg-card px-5 py-8 sm:px-10">
    <div className="mx-auto w-full max-w-lg">
      <span className="grid h-14 w-14 place-items-center rounded-3xl bg-[hsl(var(--ledger))] text-primary-foreground">
        {locked ? <Lock /> : failed ? <AlertTriangle /> : <Loader2 className="animate-spin" />}
      </span>
      <p className="mt-5 text-xs text-muted-foreground">{courseTitle} · {contactName}</p>
      <h1 id="secure-chat-title" className="mt-2 font-display text-2xl font-black text-primary sm:text-3xl">
        {locked ? 'Unlock chat on this browser' : failed ? 'Chat could not open' : 'Opening chat…'}
      </h1>
      {locked && <form className="mt-5 space-y-3" onSubmit={(event) => void unlock(event)}>
        <Label htmlFor="chat-pin-unlock">Chat PIN</Label>
        <Input id="chat-pin-unlock" type="password" inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12}
          autoComplete="off" required value={pin} onChange={(event) => setPin(event.target.value)} className="max-w-xs" />
        <Button type="submit" disabled={busy} data-testid="button-secure-chat-unlock">{busy ? 'Unlocking…' : 'Unlock'}</Button>
      </form>}
      {failed && <>
        <p role="alert" className="mt-2 text-sm text-destructive">{secure.error}</p>
        <Button type="button" variant="outline" onClick={secure.refresh} className="mt-4"><RefreshCw className="mr-2 h-4 w-4" />Try again</Button>
      </>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  </section>;
}

function ChatPrivacySettings({ secure, hasArchive }: { secure: SecureThread; hasArchive: boolean }) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [archiveCode, setArchiveCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      setPin('');
      setConfirm('');
      setArchiveCode('');
      setMessage(success);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update chat privacy.'); }
    finally { setBusy(false); }
  }

  function updatePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secure.hasPin && pin !== confirm) {
      setError('The two PINs do not match.');
      return;
    }
    void run(() => secure.hasPin ? secure.removePin(pin) : secure.enablePin(pin),
      secure.hasPin ? 'Chat PIN removed from this browser.' : 'Chat PIN enabled on this browser.');
  }

  return <details className="border-b border-border bg-secondary/30 px-4 py-2 text-sm" data-testid="chat-privacy-settings">
    <summary className="cursor-pointer font-medium text-primary">Chat privacy</summary>
    <div className="max-h-[40vh] space-y-4 overflow-y-auto py-2">
      <form className="space-y-2" onSubmit={updatePin}>
        <Label htmlFor="chat-local-pin">{secure.hasPin ? 'Current chat PIN' : 'Optional chat PIN'}</Label>
        <p className="text-xs text-muted-foreground">A PIN locks chat on this browser and does not change how messages are encrypted.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="chat-local-pin" type="password" inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12}
            autoComplete={secure.hasPin ? 'off' : 'new-password'} placeholder="6–12 digits" value={pin}
            onChange={(event) => setPin(event.target.value)} required className="h-9 max-w-40" />
          {!secure.hasPin && <Input type="password" inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12}
            autoComplete="new-password" placeholder="Confirm PIN" aria-label="Confirm PIN" required value={confirm}
            onChange={(event) => setConfirm(event.target.value)} className="h-9 max-w-40" />}
          <Button type="submit" size="sm" variant="outline" disabled={busy}>{secure.hasPin ? 'Remove PIN' : 'Enable PIN'}</Button>
        </div>
      </form>
      {secure.securityCode && <div className="space-y-1">
        <p className="text-xs text-muted-foreground">Compare this code with your contact over a trusted call or in person.</p>
        <p className="break-all font-mono text-xs">{secure.securityCode}</p>
        <Button type="button" size="sm" variant="outline" disabled={busy || secure.verified}
          onClick={() => void run(secure.verify, 'The current devices are verified.')}>{secure.verified ? 'Verified' : 'Mark code as verified'}</Button>
      </div>}
      {hasArchive && secure.archiveProtection && !secure.archiveUnlocked && <form className="space-y-2"
        onSubmit={(event) => { event.preventDefault(); void run(() => secure.openArchive(archiveCode), 'Earlier chat history unlocked.'); }}>
        <Label htmlFor="chat-archive-code">{secure.archiveProtection === 'pin' ? 'Earlier chat PIN' : 'Earlier recovery code'}</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="chat-archive-code" type="password" autoComplete="off" required value={archiveCode}
            onChange={(event) => setArchiveCode(event.target.value)} className="h-9 max-w-xs" />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>Unlock earlier messages</Button>
        </div>
      </form>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div>
  </details>;
}

export function SecureChatNotice({ secure, hasArchive }: { secure: SecureThread; hasArchive: boolean }) {
  return <>
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-[hsl(var(--ledger-soft))]/40 px-4 py-1.5 text-[11px] text-[hsl(var(--ledger))]" data-testid="status-secure-chat">
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">New messages and files are end-to-end encrypted.</span>
      {secure.hasPin && <button type="button" onClick={secure.lock} className="shrink-0 rounded-full px-2 py-1 font-semibold hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="button-secure-chat-lock">Lock chat</button>}
    </div>
    {secure.status === 'waiting' && secure.counterpart && <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
      {secure.counterpart.name} can receive encrypted messages after their first sign-in with this update.
    </p>}
    {secure.securityCodeChanged && <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
      The security code changed after a device change. Compare the new code in Chat privacy.
    </p>}
    {secure.status === 'error' && <div role="alert" className="flex items-center gap-2 px-4 py-2 text-sm">
      <span>{secure.error}</span><Button type="button" variant="outline" size="sm" onClick={secure.refresh}>Try again</Button>
    </div>}
    <ChatPrivacySettings secure={secure} hasArchive={hasArchive} />
  </>;
}

import { useState, type FormEvent } from 'react';
import { AlertTriangle, KeyRound, Loader2, Lock, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PIN_PATTERN, WrongPinError } from '@/lib/chat-crypto';
import type { SecureThread } from '@/lib/secure-chat';

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

function PinField({ id, label, value, onChange, autoFocus = false, autoComplete = 'off' }: {
  id: string; label: string; value: string; onChange: (value: string) => void; autoFocus?: boolean; autoComplete?: string;
}) {
  return <div className="space-y-1.5">
    <Label htmlFor={id} className="text-[13px] font-medium text-primary">{label}</Label>
    <Input id={id} type="password" inputMode="numeric" pattern="[0-9]*" maxLength={12} autoComplete={autoComplete} autoFocus={autoFocus}
      value={value} onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))}
      className="h-12 max-w-xs rounded-xl bg-background px-4 font-mono text-lg tracking-[0.3em]" data-testid={`input-${id}`} />
  </div>;
}

/** Shown in place of a conversation until this browser holds the conversation key. */
export function SecureChatGate({ secure, contactName, courseTitle }: { secure: SecureThread; contactName: string; courseTitle: string }) {
  const [mode, setMode] = useState<'default' | 'reset'>('default');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const other = firstName(contactName);

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try { await action(); setPin(''); setConfirm(''); setMode('default'); }
    catch (cause) { setError(cause instanceof WrongPinError ? 'That PIN is not correct. Try again.' : cause instanceof Error ? cause.message : 'Something went wrong. Try again.'); }
    finally { setBusy(false); }
  }

  function submitNew(event: FormEvent, save: (pin: string) => Promise<void>) {
    event.preventDefault();
    if (!PIN_PATTERN.test(pin)) { setError('Use 6 to 12 digits.'); return; }
    if (/^(\d)\1+$/.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) { setError('Choose a PIN that is harder to guess than a repeated or consecutive number.'); return; }
    if (pin !== confirm) { setError('The two PINs do not match.'); return; }
    void run(() => save(pin));
  }

  function submitUnlock(event: FormEvent) {
    event.preventDefault();
    if (!PIN_PATTERN.test(pin)) { setError('Enter your 6 to 12 digit chat PIN.'); return; }
    void run(() => secure.unlock(pin));
  }

  const shell = (icon: React.ReactNode, title: string, children: React.ReactNode) => (
    <section className="flex min-h-[28rem] min-w-0 flex-col justify-center rounded-3xl border border-border bg-card px-5 py-8 shadow-[0_18px_40px_-28px_hsl(var(--primary)/.45)] sm:px-10" aria-labelledby="secure-chat-title" data-testid={`secure-chat-${secure.status}`}>
      <div className="mx-auto w-full max-w-lg">
        <span className="grid h-14 w-14 place-items-center rounded-3xl bg-[hsl(var(--ledger))] text-primary-foreground shadow-lg">{icon}</span>
        <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{courseTitle} · conversation with {contactName}</p>
        <h1 id="secure-chat-title" className="mt-2 font-display text-2xl font-black text-primary sm:text-3xl">{title}</h1>
        {children}
      </div>
    </section>
  );

  const errorNote = error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive" data-testid="text-secure-chat-error">{error}</p>;

  if (secure.status === 'loading') {
    return shell(<Loader2 className="h-6 w-6 animate-spin" />, 'Opening secure chat…', <p className="mt-2 text-sm text-muted-foreground">Unlocking the conversation key on this device.</p>);
  }

  if (secure.status === 'setup' || mode === 'reset') {
    const resetting = mode === 'reset';
    return shell(<ShieldCheck className="h-6 w-6" />, resetting ? 'Choose a new chat PIN' : 'Turn on secure chat', <>
      {resetting
        ? <div className="mt-3 space-y-2 rounded-2xl border border-accent/25 bg-accent/5 p-4 text-sm leading-relaxed text-foreground">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-accent" />Before you reset</p>
          <p>A new PIN creates a new chat key. Your conversations come back once the other person opens them, because their app shares each conversation key with your new key.</p>
          <p>If nobody else holds a conversation's key, messages sent before the reset cannot be read again. {other} will see that your chat key changed.</p>
        </div>
        : <div className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">
          <p>Messages, files and voice notes with {other} are now end-to-end encrypted. Only your app and {other}'s app can read them. Adhyayaan's servers store them only in encrypted form.</p>
          <p>Choose a chat PIN of 6 to 12 digits. You enter it once on each device or browser you use. It is different from your password, and we cannot recover it for you.</p>
        </div>}
      <form className="mt-6 space-y-4" onSubmit={(event) => submitNew(event, resetting ? secure.resetPin : secure.setUp)} data-testid="form-secure-chat-setup">
        <PinField id="chat-pin" label={resetting ? 'New chat PIN' : 'Chat PIN'} value={pin} onChange={setPin} autoFocus autoComplete="new-password" />
        <PinField id="chat-pin-confirm" label="Enter it again" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        {errorNote}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy} className="min-h-11 rounded-full px-5" data-testid="button-secure-chat-setup">
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating your key…</> : <><KeyRound className="mr-2 h-4 w-4" />{resetting ? 'Reset chat PIN' : 'Turn on secure chat'}</>}
          </Button>
          {resetting && <Button type="button" variant="ghost" onClick={() => { setMode('default'); setError(''); }} disabled={busy} className="min-h-11">Cancel</Button>}
        </div>
      </form>
    </>);
  }

  if (secure.status === 'locked') {
    return shell(<LockKeyhole className="h-6 w-6" />, 'Enter your chat PIN', <>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">This conversation is end-to-end encrypted. Enter your chat PIN to unlock it on this device. You will not be asked again here until you sign out.</p>
      <form className="mt-6 space-y-4" onSubmit={submitUnlock} data-testid="form-secure-chat-unlock">
        <PinField id="chat-pin-unlock" label="Chat PIN" value={pin} onChange={setPin} autoFocus autoComplete="current-password" />
        {errorNote}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy} className="min-h-11 rounded-full px-5" data-testid="button-secure-chat-unlock">
            {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Unlocking…</> : <><Lock className="mr-2 h-4 w-4" />Unlock</>}
          </Button>
          <button type="button" onClick={() => { setMode('reset'); setPin(''); setError(''); }} className="text-sm font-medium text-accent underline-offset-4 hover:underline" data-testid="button-secure-chat-forgot">Forgot your PIN?</button>
        </div>
      </form>
    </>);
  }

  if (secure.status === 'waiting') {
    return shell(<KeyRound className="h-6 w-6" />, `Waiting for ${other}`, <>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">This conversation already has a key, but it has not been shared with your current chat key yet. {other}'s app shares it automatically the next time they open this conversation. This page updates on its own.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={secure.refresh} className="min-h-11 rounded-full" data-testid="button-secure-chat-refresh"><RefreshCw className="mr-2 h-4 w-4" />Check again</Button>
        <Button type="button" variant="ghost" onClick={() => void secure.lock()} className="min-h-11">Lock secure chat</Button>
      </div>
    </>);
  }

  return shell(<AlertTriangle className="h-6 w-6" />, 'Secure chat could not start', <>
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{secure.error || 'Something went wrong while opening the conversation key.'}</p>
    <div className="mt-6 flex flex-wrap gap-3">
      <Button type="button" variant="outline" onClick={secure.refresh} className="min-h-11 rounded-full"><RefreshCw className="mr-2 h-4 w-4" />Try again</Button>
      <Button type="button" variant="ghost" onClick={() => { setMode('reset'); setError(''); }} className="min-h-11">Reset chat PIN</Button>
    </div>
  </>);
}

/** A strip above the messages: encryption status, a lock button, and a warning when the other person's key changed recently. */
export function SecureChatNotice({ secure }: { secure: SecureThread }) {
  const other = secure.counterpart;
  const changedAt = other?.keyReplacedEarlierKey && other.keyCreatedAt ? new Date(other.keyCreatedAt) : null;
  const recent = changedAt && Date.now() - changedAt.getTime() < 14 * 24 * 60 * 60 * 1000;
  return <>
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-[hsl(var(--ledger-soft))]/40 px-4 py-1.5 text-[11px] text-[hsl(var(--ledger))]" data-testid="status-secure-chat">
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">End-to-end encrypted. Only you and {other ? firstName(other.name) : 'the other participant'} can read these messages and files.</span>
      <button type="button" onClick={() => void secure.lock()} className="shrink-0 rounded-full px-2 py-1 font-semibold hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-secure-chat-lock">Lock</button>
    </div>
    {recent && other && <div role="status" className="flex shrink-0 gap-3 border-b border-accent/20 bg-accent/5 px-4 py-2.5 text-sm" data-testid="status-secure-chat-key-changed">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
      <p>{firstName(other.name)} reset their chat PIN on {changedAt!.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, so their app has a new key. If you did not expect this, check with them before sharing anything sensitive.</p>
    </div>}
  </>;
}

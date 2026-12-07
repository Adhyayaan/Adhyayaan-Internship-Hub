import { useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SecureThread } from '@/lib/secure-chat';

export function SecureChatGate({ secure, contactName, courseTitle }: { secure: SecureThread; contactName: string; courseTitle: string }) {
  const failed = secure.status === 'error';
  return <section aria-labelledby="secure-chat-title" data-testid={`secure-chat-${secure.status}`}
    className="flex min-h-[28rem] min-w-0 flex-col justify-center rounded-3xl border border-border bg-card px-5 py-8 sm:px-10">
    <div className="mx-auto w-full max-w-lg">
      <span className="grid h-14 w-14 place-items-center rounded-3xl bg-[hsl(var(--ledger))] text-primary-foreground">
        {failed ? <AlertTriangle /> : <Loader2 className="animate-spin" />}
      </span>
      <p className="mt-5 text-xs text-muted-foreground">{courseTitle} · {contactName}</p>
      <h1 id="secure-chat-title" className="mt-2 font-display text-2xl font-black text-primary sm:text-3xl">
        {failed ? 'Chat could not open' : 'Opening chat…'}
      </h1>
      {failed && <>
        <p role="alert" className="mt-2 text-sm text-destructive">{secure.error}</p>
        <Button type="button" variant="outline" onClick={secure.refresh} className="mt-4"><RefreshCw className="mr-2 h-4 w-4" />Try again</Button>
      </>}
    </div>
  </section>;
}

/** Shown only when some messages still open only with a key from an earlier version of chat. */
function EarlierMessages({ secure }: { secure: SecureThread }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await secure.openEarlier(code); setCode(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open earlier messages.'); }
    finally { setBusy(false); }
  }

  return <details className="border-b border-border bg-secondary/30 px-4 py-2 text-sm" data-testid="chat-earlier-messages">
    <summary className="cursor-pointer font-medium text-primary">Some earlier messages are hidden</summary>
    <div className="space-y-2 py-2">
      <p className="text-xs text-muted-foreground">
        They were encrypted for a single browser before chat moved to your account. Opening this chat once in that browser
        makes your own earlier messages readable everywhere.
        {secure.earlierProtection && ' If you set a chat PIN or saved a recovery code then, enter it here to do the same from this browser.'}
      </p>
      {secure.earlierProtection && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void unlock(event)}>
        <div className="space-y-1">
          <Label htmlFor="chat-earlier-code">{secure.earlierProtection === 'pin' ? 'Earlier chat PIN' : 'Earlier PIN or recovery code'}</Label>
          <Input id="chat-earlier-code" type="password" autoComplete="off" required value={code}
            onChange={(event) => setCode(event.target.value)} className="h-9 max-w-xs" />
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={busy} data-testid="button-open-earlier-messages">
          {busy ? 'Opening…' : 'Open earlier messages'}
        </Button>
      </form>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  </details>;
}

export function SecureChatNotice({ secure, hasUnreadable }: { secure: SecureThread; hasUnreadable: boolean }) {
  return <>
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-[hsl(var(--ledger-soft))]/40 px-4 py-1.5 text-[11px] text-[hsl(var(--ledger))]" data-testid="status-secure-chat">
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">Messages and files are stored encrypted. Your chat opens in any browser you sign in to.</span>
    </div>
    {secure.status === 'waiting' && secure.counterpart && <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
      {secure.counterpart.name} can receive encrypted messages after their first sign-in with this update.
    </p>}
    {secure.status === 'error' && <div role="alert" className="flex items-center gap-2 px-4 py-2 text-sm">
      <span>{secure.error}</span><Button type="button" variant="outline" size="sm" onClick={secure.refresh}>Try again</Button>
    </div>}
    {hasUnreadable && <EarlierMessages secure={secure} />}
  </>;
}

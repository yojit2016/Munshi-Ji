import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, AudioLines, BookOpen, Check, ChevronDown, ChevronUp, CircleCheck, Globe2, Keyboard, LockKeyhole, Mic, MicOff, RotateCcw, Send, ShieldCheck, Sparkles, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CustomerChoices, CustomerLedger, DraftCard, ReminderPreview, SummaryModal } from '@/components/ledger-panels';
import { languages, useVoice } from '@/hooks/use-voice';
import { extractAmount, matchCustomers, parseHinglish, type ParseResult } from '@/lib/hinglishParser';
import { balance, commitDraft, money, readLedger, seedLedger, STORAGE_KEY, totals, type Customer, type Draft, type Ledger } from '@/lib/ledger';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Bol Khata — Voice Udhaar Ledger' },
    { name: 'description', content: 'A hands-free credit ledger for Indian shopkeepers. Track udhaar, collect payments, and review your daily hisaab — all on your device.' },
    { property: 'og:title', content: 'Bol Khata — Your shop’s voice ledger' },
    { property: 'og:description', content: 'Speak your hisaab. Confirm every entry. Keep customer balances safely on your device, without a login.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Index,
});
const utterances = [
  'Sharma ji ne 450 ka saman liya, kal denge',
  'Ramesh Sharma',
  'Haan',
  'Kis-kis ka paisa baaki hai?',
  'Ramesh Sharma ne 200 de diye',
  'Ramesh Sharma ko yaad dila do',
  'Aaj ka hisaab batao',
];
type Phase = 'IDLE' | 'PROCESSING' | 'CONFIRMING' | 'SAVED' | 'ERROR';
function Index() {
  const [ledger, setLedger] = useState<Ledger>(() => ({ customers: [], transactions: [] }));
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('IDLE');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('Aapka hisaab, aapki awaaz.');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<ParseResult | null>(null);
  const [editing, setEditing] = useState(false);
  const [newCustomer, setNewCustomer] = useState<Customer | null>(null);
  const [language, setLanguage] = useState('Hinglish');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [showDemos, setShowDemos] = useState(true);
  const [input, setInput] = useState('');
  const [missingAmount, setMissingAmount] = useState('');
  const [newName, setNewName] = useState('');
  const [newTag, setNewTag] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [reminder, setReminder] = useState<{ customer: Customer; amount: number } | null>(null);
  const [summary, setSummary] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const processTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voice = useVoice(handleCommand, text => { setPhase('ERROR'); setReply(text); setShowKeyboard(true); }, language, setTranscript);
  const values = totals(ledger);
  const currentState = voice.listening ? 'LISTENING' : phase;
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  useEffect(() => {
    try { const stored = readLedger(); localStorage.setItem(STORAGE_KEY, JSON.stringify(stored)); setLedger(stored); }
    catch { setLedger(seedLedger()); setPhase('ERROR'); setReply('Device storage is unavailable. Enable it to save your entries.'); }
    setReady(true);
    return () => { if (processTimer.current) clearTimeout(processTimer.current); };
  }, []);
  function respond(text: string, state: Phase = 'IDLE') { setReply(text); setPhase(state); voice.speak(text); }
  function persist(next: Ledger): boolean {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setLedger(next); return true; }
    catch { respond('Could not save on this device. Your entry is still a draft. Free up storage and try again.', 'ERROR'); return false; }
  }
  function cancel() { setDraft(null); setPending(null); setEditing(false); setNewCustomer(null); setReminder(null); respond('Theek hai, entry cancel kar di. Nothing was saved.'); }
  function askDraft(next: Draft) {
    setDraft(next); setPending(null); setEditing(false); setReminder(null);
    const action = next.type === 'credit' ? 'udhaar' : next.type === 'payment' ? 'payment' : 'reminder';
    respond(`${next.customer.name}, ${money(next.amount)} ${action}. Sahi hai?`, 'CONFIRMING');
  }
  function confirm() {
    if (!draft) { respond(pending ? 'Pehle customer aur amount bataiye.' : 'Abhi koi entry confirm karne ke liye nahi hai.'); return; }
    if (editing) { respond('Pehle edited amount update kijiye.', 'CONFIRMING'); return; }
    if (draft.type === 'reminder') {
      setReminder({ customer: draft.customer, amount: draft.amount }); setDraft(null); setNewCustomer(null);
      respond(`${draft.customer.name} ka reminder simulated sent. Koi real WhatsApp message nahi bheja gaya.`, 'SAVED'); return;
    }
    try {
      const next = commitDraft(ledger, draft);
      if (!persist(next)) return;
      setExpanded(draft.customer.id); setDraft(null); setNewCustomer(null);
      respond(draft.type === 'credit' ? `${money(draft.amount)} udhaar saved for ${draft.customer.name}.` : `${money(draft.amount)} payment saved. ${draft.customer.name} ke ${money(balance(next, draft.customer.id))} baaki hain.`, 'SAVED');
    } catch (error) { respond(error instanceof Error ? error.message : 'Could not save this entry.', 'ERROR'); }
  }
  function resolve(result: ParseResult, customer: Customer, isNew = false) {
    const action = result.action ?? result.intent;
    if (action === 'QUERY_BALANCE') { setPending(null); setExpanded(customer.id); setPendingOnly(false); respond(`${customer.name} ke ${money(balance(ledger, customer.id))} baaki hain.`); return; }
    if (action === 'SEND_REMINDER') {
      const amount = balance(ledger, customer.id);
      if (amount <= 0) { setPending(null); respond(`${customer.name} ka balance clear hai. Reminder ki zaroorat nahi hai.`); return; }
      askDraft({ customer, amount, type: 'reminder', dueDate: customer.dueDate }); return;
    }
    if (action !== 'ADD_CREDIT' && action !== 'RECORD_PAYMENT') { respond('Customer, amount aur credit ya payment bataiye.', 'ERROR'); return; }
    if (result.amount === undefined || result.amount <= 0) {
      if (isNew) setNewCustomer(customer);
      setPending({ ...result, customers: [customer], intent: 'MISSING_AMOUNT', action }); setMissingAmount('');
      respond(`${customer.name} ke liye kitne rupaye?`, 'CONFIRMING'); return;
    }
    if (action === 'RECORD_PAYMENT' && result.amount > Math.max(0, balance(ledger, customer.id))) { setPending(null); respond(`Payment pending balance se zyada hai. ${customer.name} ke ${money(balance(ledger, customer.id))} baaki hain.`, 'ERROR'); return; }
    askDraft({ customer, type: action === 'ADD_CREDIT' ? 'credit' : 'payment', amount: result.amount, dueDate: result.dueDate ?? customer.dueDate, ...(isNew || newCustomer?.id === customer.id ? { isNew: true } : {}) });
  }
  function run(text: string) {
    const result = parseHinglish(text, ledger.customers, Boolean(draft));
    if (result.intent === 'CANCEL') { cancel(); return; }
    if (draft) {
      if (result.intent === 'CONFIRM') { confirm(); return; }
      if (result.intent === 'EDIT') {
        if (draft.type === 'reminder') { respond('Reminder confirm ya cancel kijiye.', 'CONFIRMING'); return; }
        if (result.amount !== undefined && result.amount > 0) askDraft({ ...draft, amount: result.amount });
        else { setEditing(true); respond('Kitne rupaye the? Amount edit kijiye.', 'CONFIRMING'); }
        return;
      }
      respond('Pehle is entry ko confirm, edit, ya cancel kijiye. Sahi hai?', 'CONFIRMING'); return;
    }
    if (pending?.intent === 'MISSING_AMOUNT') {
      const amount = extractAmount(text); const customer = pending.customers[0];
      if (amount !== undefined && amount > 0 && customer) { resolve({ ...pending, amount }, customer, newCustomer?.id === customer.id); return; }
      respond('Amount bataiye, jaise paanch sau ya 500.', 'CONFIRMING'); return;
    }
    if (pending && pending.customers.length > 1) {
      const candidates = matchCustomers(text, pending.customers);
      const customer = candidates.length === 1 ? candidates[0] : undefined;
      if (customer) { resolve(pending, customer); return; }
      respond('Ramesh Sharma ya Suresh Sharma? Customer choose kijiye.', 'CONFIRMING'); return;
    }
    if (pending?.intent === 'UNKNOWN_CUSTOMER') { respond('Naye customer ka naam check karke Add customer dabaiye, ya cancel kijiye.', 'CONFIRMING'); return; }
    setReminder(null);
    if (result.intent === 'CONFIRM') { confirm(); return; }
    if (result.intent === 'QUERY_PENDING') { setPendingOnly(true); setExpanded(null); respond(`${ledger.customers.filter(c => balance(ledger, c.id) > 0).length} customers ke ${money(values.pending)} baaki hain.`); return; }
    if (result.intent === 'EOD_SUMMARY' || result.intent === 'QUERY_TODAY') { setSummary(true); respond(`Aaj ${money(values.credit)} udhaar, ${money(values.collected)} collection. Total ${money(values.pending)} baaki hain.`); return; }
    if (result.intent === 'LOW_CONFIDENCE') { respond('Samajh nahi aaya. Customer ka naam, amount, aur udhaar ya payment bataiye.', 'ERROR'); return; }
    if (result.intent === 'UNKNOWN_CUSTOMER') {
      if (result.action === 'QUERY_BALANCE' || result.action === 'SEND_REMINDER' || result.action === 'RECORD_PAYMENT') { respond('Customer nahi mila. Pehle customer ke liye udhaar entry banaiye.', 'ERROR'); return; }
      setPending(result); setNewName(result.customerName ?? ''); setNewTag(''); setNewPhone(''); respond('Yeh naya customer hai. Naam check karke add kijiye.', 'CONFIRMING'); return;
    }
    if (result.customers.length > 1) { setPending(result); respond('Kaunse Sharma ji? Ramesh Sharma, Flat 402, ya Suresh Sharma, Medical Store?', 'CONFIRMING'); return; }
    const customer = result.customers[0]; if (customer) resolve(result, customer); else respond('Customer nahi mila. Dobara naam bataiye.', 'ERROR');
  }
  function handleCommand(text: string) {
    const clean = text.trim(); if (!clean || !ready) return;
    if (processTimer.current) clearTimeout(processTimer.current);
    voice.stop(); window.speechSynthesis?.cancel();
    setTranscript(clean); setPhase('PROCESSING'); setReply('Samajh rahe hain…');
    processTimer.current = setTimeout(() => { run(clean); processTimer.current = null; }, 220);
  }
  function reset() {
    voice.setAlways(false); voice.stop(); window.speechSynthesis?.cancel();
    if (processTimer.current) clearTimeout(processTimer.current);
    if (!persist(seedLedger())) return;
    setDraft(null); setPending(null); setNewCustomer(null); setReminder(null); setExpanded(null); setPendingOnly(false); setTranscript(''); setEditing(false); setSummary(false); setResetOpen(false); respond('Demo reset ho gaya. Naya hisaab shuru kijiye.');
  }
  const busy = !ready || phase === 'PROCESSING';
  return <div className="app-frame">
    <header className="app-header"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="brand-icon"><BookOpen strokeWidth={1.8} /></div><div><h1 className="brand-title">Bol Khata<span className="text-primary">.</span></h1><p className="brand-subtitle">Voice Udhaar Ledger</p></div></div><Button variant="ghost" size="icon" aria-label="Reset Demo" title="Reset Demo" onClick={() => setResetOpen(true)} className="text-muted-foreground"><RotateCcw size={17} /></Button></div>
      <div className="header-meta"><div className="engine-pill"><span className="status-dot" />Local Voice Mode</div><Select value={language} onValueChange={value => { voice.setAlways(false); setLanguage(value); }}><SelectTrigger className="language-trigger" aria-label="Voice language"><Globe2 size={12} className="text-muted-foreground" /><SelectValue /></SelectTrigger><SelectContent>{Object.keys(languages).map(l => <SelectItem value={l} key={l}>{l}</SelectItem>)}</SelectContent></Select></div>
    </header>
    <main className="app-main">
      <div className="flex items-center justify-between"><span className="section-eyebrow">Aaj ka khata</span><span className="text-[10px] text-muted-foreground">{date}</span></div>
      <section className="kpi-strip" aria-label="Ledger totals"><div className="kpi"><p className="kpi-label">Today’s Credit</p><p className="kpi-value text-pending" data-testid="today-credit">{money(values.credit)}</p><p className="kpi-foot text-pending"><ArrowUpRight />Udhaar diya</p></div><div className="kpi"><p className="kpi-label">Collected Today</p><p className="kpi-value text-primary" data-testid="today-collected">{money(values.collected)}</p><p className="kpi-foot text-primary"><ArrowDownLeft />Payment aaya</p></div><div className="kpi"><p className="kpi-label">Total Pending</p><p className="kpi-value" data-testid="total-pending">{money(values.pending)}</p><p className="kpi-foot text-muted-foreground"><ClockIcon />Paisa baaki</p></div></section>
      <section className="interaction" aria-label="Voice interaction" aria-live="polite"><div className="interaction-top"><span className="section-eyebrow">Bol ke likhiye</span><span className={`state-pill ${currentState.toLowerCase()}`}><span className="status-dot" />{currentState}</span></div>
        {transcript && <p className="transcript">“{transcript}”</p>}
        {draft ? <DraftCard key={`${draft.customer.id}-${draft.amount}-${editing}`} draft={draft} editing={editing} onEdit={() => { setEditing(true); respond('Amount aur due date edit kijiye.', 'CONFIRMING'); }} onChange={askDraft} onConfirm={confirm} onCancel={cancel} /> : pending?.customers && pending.customers.length > 1 ? <CustomerChoices customers={pending.customers} onChoose={c => resolve(pending, c)} /> : pending?.intent === 'MISSING_AMOUNT' ? <div className="panel draft-panel"><h3 className="panel-title text-pending">Kitne rupaye?</h3><p className="reply">{pending.customers[0]?.name}</p><form className="flex gap-2 mt-3" onSubmit={e => { e.preventDefault(); handleCommand(missingAmount); }}><input autoFocus className="field" type="text" inputMode="decimal" aria-label="Missing amount" placeholder="Amount, e.g. 500" value={missingAmount} onChange={e => setMissingAmount(e.target.value)} required /><Button variant="ledger" type="submit" disabled={busy} aria-label="Set amount"><Check /></Button></form><Button variant="link" className="mt-2 text-pending text-xs p-0" onClick={cancel}>Cancel</Button></div> : pending?.intent === 'UNKNOWN_CUSTOMER' ? <div className="panel draft-panel"><h3 className="panel-title text-pending"><UserPlus size={16} />Add a new customer</h3><form onSubmit={e => { e.preventDefault(); if (!newName.trim()) return; const customer: Customer = { id: crypto.randomUUID(), name: newName.trim(), tag: newTag.trim() || 'New customer', phone: newPhone.trim(), dueDate: pending.dueDate ?? null }; setNewCustomer(customer); resolve(pending, customer, true); }}><label className="block mt-4"><span className="field-label">Customer name</span><input className="field" aria-label="New customer name" value={newName} onChange={e => setNewName(e.target.value)} required /></label><div className="form-grid"><label><span className="field-label">Location (optional)</span><input className="field" aria-label="Customer location" value={newTag} onChange={e => setNewTag(e.target.value)} /></label><label><span className="field-label">Phone (optional)</span><input className="field" aria-label="Customer phone" type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} /></label></div><div className="flex gap-2"><Button type="submit" variant="ledger" className="flex-1"><UserPlus />Add customer</Button><Button type="button" variant="draft" onClick={cancel}>Cancel</Button></div></form></div> : reminder ? <ReminderPreview customer={reminder.customer} amount={reminder.amount} /> : <div className="voice-welcome">{phase === 'SAVED' ? <div className="voice-symbol"><CircleCheck size={29} strokeWidth={1.7} /></div> : phase === 'ERROR' ? <div className="voice-symbol text-destructive"><MicOff size={25} /></div> : <div className={`voice-symbol ${voice.listening || phase === 'PROCESSING' ? 'active' : ''}`} aria-hidden>{[1, 2, 3, 4, 5].map(n => <span key={n} />)}</div>}<h2 className="welcome-title">{voice.listening ? 'Sun rahe hain…' : phase === 'PROCESSING' ? 'Ek pal…' : phase === 'SAVED' ? 'Hisaab saved!' : phase === 'ERROR' ? 'Ek baar phir?' : 'Boliye, kya likhna hai?'}</h2><p className="reply">{voice.listening ? 'Aap boliye. Hum sun rahe hain.' : reply}</p></div>}
        {(draft || pending) && <p className="reply mt-2 text-center">{reply}</p>}
      </section>
      <section className="customer-section" aria-label="Customer ledger"><div className="ledger-heading"><div className="flex items-center gap-2"><h2>{pendingOnly ? 'Pending customers' : 'Customer khata'}</h2><span className="text-[10px] bg-muted text-muted-foreground rounded px-1.5 py-0.5">{ledger.customers.filter(c => !pendingOnly || balance(ledger, c.id) > 0).length}</span></div><Button variant="link" className="h-auto p-0 text-[10px]" onClick={() => setPendingOnly(!pendingOnly)}>{pendingOnly ? 'Show all' : 'Pending only'}</Button></div><CustomerLedger ledger={ledger} pendingOnly={pendingOnly} expanded={expanded} onExpand={setExpanded} /><div className="local-note"><LockKeyhole />Saved on this device. Sirf aapka khata.</div></section>
    </main>
    <footer className="bottom-dock">
      {showKeyboard && <form className="keyboard-form" onSubmit={e => { e.preventDefault(); handleCommand(input); setInput(''); }}><input autoFocus className="field" aria-label="Type your command" placeholder="Apna hisaab likhiye…" value={input} onChange={e => setInput(e.target.value)} /><Button type="submit" variant="ledger" aria-label="Send command" disabled={busy || !input.trim()}><Send size={16} /></Button></form>}
      <Button variant="ghost" className="demo-header" aria-expanded={showDemos} onClick={() => setShowDemos(!showDemos)}><span className="flex items-center gap-1.5"><Sparkles size={12} />Demo Utterances<span className="text-[9px] text-muted-foreground/70">· try a phrase</span></span>{showDemos ? <ChevronDown size={12} /> : <ChevronUp size={12} />}</Button>
      {showDemos && <div className="demo-chips">{utterances.map((text, i) => <Button key={text} variant="outline" className="demo-chip" disabled={busy} onClick={() => handleCommand(text)}><span className="text-primary text-[9px] font-semibold">{String(i + 1).padStart(2, '0')}</span>{text}</Button>)}</div>}
      <div className="dock-controls"><div className="always-control"><Button role="switch" aria-label="Always Listen" aria-checked={voice.always} data-state={voice.always ? 'on' : 'off'} variant="ghost" className="toggle-track" disabled={busy} onClick={() => voice.setAlways(!voice.always)}><span className="toggle-thumb" /></Button><span>Always Listen</span></div><div className="mic-wrap"><Button variant="mic" className={`mic-button ${voice.listening ? 'listening' : ''}`} disabled={busy} onClick={voice.toggleMic} aria-label={voice.listening ? 'Stop listening' : 'Start listening'} title={voice.listening ? 'Stop listening' : 'Start listening'}>{voice.listening ? <AudioLines /> : <Mic />}</Button><span className="mic-caption">{voice.listening ? 'Listening…' : 'Tap to speak'}</span></div><div className="keyboard-control"><Button variant="ghost" className="keyboard-button" aria-label="Toggle keyboard" aria-expanded={showKeyboard} onClick={() => setShowKeyboard(!showKeyboard)} title="Type a command"><Keyboard /></Button><span>Type instead</span></div></div>
    </footer>
    <SummaryModal open={summary} onClose={() => setSummary(false)} ledger={ledger} />
    <Dialog open={resetOpen} onOpenChange={setResetOpen}><DialogContent className="max-w-[390px] w-[calc(100%-32px)] rounded-lg"><DialogHeader><DialogTitle>Reset demo khata?</DialogTitle><DialogDescription>Your entries will be removed from this device and the four sample accounts restored.</DialogDescription></DialogHeader><div className="flex gap-2 mt-3"><Button variant="outline" size="lg" className="flex-1" onClick={() => setResetOpen(false)}><X />Cancel</Button><Button variant="destructive" size="lg" className="flex-1" onClick={reset}><RotateCcw />Reset Demo</Button></div></DialogContent></Dialog>
  </div>;
}
function ClockIcon() { return <ShieldCheck />; }

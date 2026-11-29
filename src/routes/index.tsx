import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BookOpen, Check, CheckCheck, ChevronRight, Clock3, Keyboard, LockKeyhole, MicOff, Plus, RotateCcw, Search, Send, Settings2, Sparkles, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CustomerChoices, CustomerLedger, DraftCard, ReminderPreview, SummaryModal } from '@/components/ledger-panels';
import { DemoDialog, IconControl, SettingsDialog } from '@/components/counter-controls';
import { VoiceTrigger, VoiceWave } from '@/components/voice-station';
import { useVoice } from '@/hooks/use-voice';
import { useIsMobile } from '@/hooks/use-mobile';
import { extractAmount, matchCustomers, parseHinglish, type ParseResult } from '@/lib/hinglishParser';
import { balance, commitDraft, dayKey, money, readLedger, seedLedger, STORAGE_KEY, totals, type Customer, type Draft, type Ledger } from '@/lib/ledger';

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
  const [showDemos, setShowDemos] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const isMobile = useIsMobile();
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
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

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
  const active = Boolean(draft || pending || reminder || voice.listening || phase !== 'IDLE');
  const pendingCount = ledger.customers.filter(c => balance(ledger, c.id) > 0).length;
  const overdueCount = ledger.customers.filter(c => balance(ledger, c.id) > 0 && c.dueDate && c.dueDate < dayKey()).length;
  function dismissInteraction() {
    voice.setAlways(false);
    if (draft || pending) cancel();
    else { setReminder(null); setPhase('IDLE'); setTranscript(''); }
  }
  const keyboardForm = <form className="keyboard-form" onSubmit={e => { e.preventDefault(); handleCommand(input); setInput(''); }}><input autoFocus className="field" aria-label="Type your command" placeholder="Apna hisaab likhiye…" value={input} onChange={e => setInput(e.target.value)} /><Button type="submit" variant="ledger" aria-label="Send command" disabled={busy || !input.trim()}><Send size={17} /></Button></form>;
  const interactionContent = <div className="interaction-content" aria-live="polite">
    {transcript && <div className="spoken-line"><span className="spoken-quote">“</span><p>{transcript}</p></div>}
    {draft ? <DraftCard key={`${draft.customer.id}-${draft.amount}-${editing}`} draft={draft} editing={editing} onEdit={() => { setEditing(true); respond('Amount aur due date edit kijiye.', 'CONFIRMING'); }} onChange={askDraft} onConfirm={confirm} onCancel={cancel} />
    : pending?.customers && pending.customers.length > 1 ? <CustomerChoices customers={pending.customers} onChoose={c => resolve(pending, c)} />
    : pending?.intent === 'MISSING_AMOUNT' ? <div className="entry-sheet"><span className="entry-icon"><Plus /></span><p className="dialog-eyebrow mt-5">Just one more thing</p><h2>Kitne rupaye?</h2><p className="reply">{pending.customers[0]?.name}</p><form className="flex gap-2 mt-5" onSubmit={e => { e.preventDefault(); handleCommand(missingAmount); }}><input autoFocus className="field" type="text" inputMode="decimal" aria-label="Missing amount" placeholder="Amount, e.g. 500" value={missingAmount} onChange={e => setMissingAmount(e.target.value)} required /><Button variant="ledger" type="submit" disabled={busy} aria-label="Set amount"><Check /></Button></form><Button variant="ghost" className="mt-3 w-full" onClick={cancel}>Cancel</Button></div>
    : pending?.intent === 'UNKNOWN_CUSTOMER' ? <div className="entry-sheet"><span className="entry-icon"><UserPlus /></span><p className="dialog-eyebrow mt-5">A new page in your khata</p><h2>Add a new customer.</h2><form onSubmit={e => { e.preventDefault(); if (!newName.trim()) return; const customer: Customer = { id: crypto.randomUUID(), name: newName.trim(), tag: newTag.trim() || 'New customer', phone: newPhone.trim(), dueDate: pending.dueDate ?? null }; setNewCustomer(customer); resolve(pending, customer, true); }}><label className="block mt-5"><span className="field-label">Customer name</span><input className="field" aria-label="New customer name" value={newName} onChange={e => setNewName(e.target.value)} required /></label><div className="form-grid"><label><span className="field-label">Location (optional)</span><input className="field" aria-label="Customer location" value={newTag} onChange={e => setNewTag(e.target.value)} /></label><label><span className="field-label">Phone (optional)</span><input className="field" aria-label="Customer phone" type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} /></label></div><Button type="submit" variant="ledger" className="w-full"><UserPlus />Add customer</Button><Button type="button" variant="ghost" className="w-full mt-2" onClick={cancel}>Cancel</Button></form></div>
    : reminder ? <ReminderPreview customer={reminder.customer} amount={reminder.amount} />
    : <div className={`voice-response ${phase === 'SAVED' ? 'success-response' : ''}`}>
      {phase === 'SAVED' ? <span className="response-check"><CheckCheck /></span> : phase === 'ERROR' ? <span className="response-check error"><MicOff /></span> : <VoiceWave active={voice.listening || voice.isSpeaking || phase === 'PROCESSING'} />}
      <h2>{voice.listening ? 'Haan, boliye.' : phase === 'PROCESSING' ? 'Ek pal…' : phase === 'SAVED' ? 'Ho gaya.' : phase === 'ERROR' ? 'Phir se bolein?' : 'Theek hai.'}</h2>
      <p>{voice.listening ? 'Sun rahe hain…' : reply}</p>
      {(phase === 'SAVED' || phase === 'ERROR') && <Button variant="draft" className="mt-6" onClick={() => { setPhase('IDLE'); setTranscript(''); }}>Theek hai<Check size={15} /></Button>}
    </div>}
    {(draft || pending) && phase === 'ERROR' && <p role="alert" className="interaction-error">{reply}</p>}
    {reminder && <Button variant="ghost" className="w-full mt-3 text-station-foreground" onClick={() => { setReminder(null); setPhase('IDLE'); }}>Done<Check /></Button>}
  </div>;
  const dock = <div className={`voice-dock ${active ? 'active-dock' : ''}`}>
    <IconControl label="Try demo phrases" station onClick={() => setShowDemos(true)}><Sparkles /></IconControl>
    <div className="dock-mic"><VoiceTrigger listening={voice.listening} speaking={voice.isSpeaking} busy={busy} onClick={voice.toggleMic} large={!isMobile && !active} /><span>{voice.listening ? 'Sun rahe hain' : voice.isSpeaking ? 'Bol Khata bol raha hai' : 'Bolo, likh lenge.'}</span></div>
    <IconControl label="Toggle keyboard" station expanded={showKeyboard} onClick={() => setShowKeyboard(!showKeyboard)}><Keyboard /></IconControl>
  </div>;
  return <TooltipProvider delayDuration={250}><div className="counter-app">
    <header className="counter-header"><a href="/" className="brand" aria-label="Bol Khata home"><span className="brand-mark"><BookOpen strokeWidth={2} /></span><span>bol khata<span className="brand-period">.</span></span></a><div className="counter-navigation"><span className="nav-current"><BookOpen size={15} />Khata</span><Button variant="ghost" onClick={() => setSummary(true)}><Clock3 size={15} />Aaj ka hisaab</Button></div><div className="header-end"><span className="header-date">{date}</span><IconControl label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 /></IconControl></div></header>
    <div className="counter-workspace">
      <main className="ledger-pane">
        <section className="money-focus" aria-label="Outstanding money"><div className="money-label"><span className="small-dot" />Aana baaki hai</div><div className="outstanding-amount" data-testid="total-pending">{money(values.pending)}</div><div className="money-context"><span>{pendingCount} {pendingCount === 1 ? 'customer' : 'customers'} · Total outstanding</span>{overdueCount > 0 && <span className="overdue-chip"><span className="small-dot" />{overdueCount} overdue</span>}</div>
        <div className="daily-line"><div><span className="daily-icon credit"><ArrowUpRight /></span><span><span className="daily-label">Udhaar today</span><strong data-testid="today-credit">{money(values.credit)}</strong></span></div><div><span className="daily-icon collected"><ArrowDownLeft /></span><span><span className="daily-label">Collected today</span><strong data-testid="today-collected">{money(values.collected)}</strong></span></div><Button variant="ghost" className="daily-summary" aria-label="Open today's summary" onClick={() => setSummary(true)}><ArrowUpRight /></Button></div></section>
        <section className="ledger-section" aria-label="Customer ledger"><div className="ledger-title-row"><div><h1>Apna khata<span className="customer-count">{ledger.customers.length}</span></h1><p>Good relationships. Clear accounts.</p></div><IconControl label="Add an entry" onClick={() => { setShowKeyboard(true); if (!isMobile) return; setPhase('IDLE'); }}><Plus /></IconControl></div>
        <div className="ledger-toolbar"><div className="ledger-filters" aria-label="Customer filters"><Button variant="ghost" className={!pendingOnly ? 'selected' : ''} aria-pressed={!pendingOnly} onClick={() => setPendingOnly(false)}>Everyone</Button><Button variant="ghost" className={pendingOnly ? 'selected' : ''} aria-pressed={pendingOnly} onClick={() => setPendingOnly(true)}>Pending<span>{pendingCount}</span></Button></div><label className="customer-search"><Search size={16} /><input aria-label="Search customers" placeholder="Search khata" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
        <div className="ledger-column-labels"><span>Customer</span><span>Balance</span></div><CustomerLedger ledger={ledger} pendingOnly={pendingOnly} expanded={expanded} onExpand={setExpanded} search={search} />
        <div className="ledger-footnote"><LockKeyhole size={13} /><span>On your device. In your control.</span><span className="footnote-hindi">आपका अपना खाता।</span></div></section>
      </main>
      <aside className={`voice-pane ${active ? 'has-interaction' : ''}`} aria-label="Voice counter"><div className="station-topline"><span><span className="station-star">✳</span>Aapka voice saathi</span><Button variant="ghost" className="station-language" onClick={() => setSettingsOpen(true)}>{language}<ChevronRight size={12} /></Button></div>
        <div className="station-stage">{active && !isMobile ? interactionContent : <div className="voice-rest"><p className="voice-overline">Less typing. More dukandari.</p><h2>Bolo.<br /><em>Ho gaya.</em></h2><p className="voice-tagline">Aapka hisaab. Aapki awaaz.</p><VoiceWave active={voice.isSpeaking} /></div>}</div>
        {showKeyboard && !isMobile && keyboardForm}
        {dock}
        <div className="station-bottom"><span className="station-foot-mark">बोलो, बेफ़िक्र।</span><span>Voice Udhaar Ledger</span></div>
      </aside>
    </div>
    {isMobile && showKeyboard && !active && <div className="mobile-keyboard">{keyboardForm}<Button variant="ghost" aria-label="Close keyboard" onClick={() => setShowKeyboard(false)}><X /></Button></div>}
    {isMobile && <Dialog open={active && !summary && !showDemos && !settingsOpen && !resetOpen} onOpenChange={open => { if (!open) dismissInteraction(); }}><DialogContent className="interaction-dialog"><DialogHeader className="sr-only"><DialogTitle>Bol Khata voice entry</DialogTitle><DialogDescription>Review your khata entry before confirming.</DialogDescription></DialogHeader>{interactionContent}{showKeyboard && keyboardForm}<div className="interaction-tools"><IconControl label="Try demo phrases" onClick={() => setShowDemos(true)}><Sparkles /></IconControl><VoiceTrigger listening={voice.listening} speaking={voice.isSpeaking} busy={busy} onClick={voice.toggleMic} /><IconControl label="Toggle keyboard" expanded={showKeyboard} onClick={() => setShowKeyboard(!showKeyboard)}><Keyboard /></IconControl></div></DialogContent></Dialog>}
    <DemoDialog open={showDemos} onOpenChange={setShowDemos} utterances={utterances} busy={busy} onCommand={handleCommand} />
    <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} language={language} onLanguage={value => { voice.setAlways(false); setLanguage(value); }} always={voice.always} onAlways={voice.setAlways} muted={voice.muted} onMuted={voice.setMuted} onReset={() => { setSettingsOpen(false); setResetOpen(true); }} />
    <SummaryModal open={summary} onClose={() => setSummary(false)} ledger={ledger} />
    <Dialog open={resetOpen} onOpenChange={setResetOpen}><DialogContent><DialogHeader><span className="dialog-eyebrow">A fresh start</span><DialogTitle>Reset demo khata?</DialogTitle><DialogDescription>Your entries will be removed from this device and the four sample accounts restored.</DialogDescription></DialogHeader><div className="flex gap-3 mt-4"><Button variant="draft" className="flex-1" onClick={() => setResetOpen(false)}><X />Cancel</Button><Button variant="destructive" size="lg" className="flex-1 h-12" onClick={reset}><RotateCcw />Reset Demo</Button></div></DialogContent></Dialog>
  </div></TooltipProvider>;
}

import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BookOpen, Check, CheckCheck, ChevronRight, Clock3, Keyboard, LockKeyhole, MicOff, Plus, RotateCcw, Search, Send, Settings2, Sparkles, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CustomerChoices, CustomerLedger, DraftCard, ReminderPreview, SummaryModal } from '@/components/ledger-panels';
import { AlwaysListenControl, DemoDialog, IconControl, SettingsDialog } from '@/components/counter-controls';
import { VoiceTrigger, VoiceWave } from '@/components/voice-station';
import { useVoice } from '@/hooks/use-voice';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAiEngine, type AiParseResult } from '@/hooks/use-ai-engine';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { buildPendingReply, extractAmount, matchCustomers, parseHinglish, stripWakeWord, type Intent, type ParseResult } from '@/lib/hinglishParser';
import { addDays, balance, commitDraft, dayKey, money, readLedger, seedLedger, STORAGE_KEY, totals, type Customer, type Draft, type Ledger } from '@/lib/ledger';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Munshi ji — Voice Udhaar Ledger' },
    { name: 'description', content: 'A hands-free credit ledger for Indian shopkeepers. Track udhaar, collect payments, and review your daily hisaab — all on your device.' },
    { property: 'og:title', content: 'Munshi ji — Your shop’s voice ledger' },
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
type Phase = 'IDLE' | 'PROCESSING' | 'CONFIRMING' | 'SAVED' | 'ERROR' | 'REPLY';
export function Index() {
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
  const aiEngine = useAiEngine();
  const audioRecorder = useAudioRecorder();
  const [input, setInput] = useState('');
  const [missingAmount, setMissingAmount] = useState('');
  const [newName, setNewName] = useState('');
  const [reminder, setReminder] = useState<{ customer: Customer; amount: number } | null>(null);
  const [summary, setSummary] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [confirmationAttention, setConfirmationAttention] = useState(false);
  const [greeted, setGreeted] = useState(false);
  const processTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voice = useVoice(handleCommand, text => { setPhase('ERROR'); setReply(text); setVoiceError(text); setShowKeyboard(true); }, language, setTranscript, handleNoisyInput);
  const values = totals(ledger);
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  useEffect(() => {
    try { const stored = readLedger(); localStorage.setItem(STORAGE_KEY, JSON.stringify(stored)); setLedger(stored); }
    catch { setLedger(seedLedger()); setPhase('ERROR'); setReply('Device storage is unavailable. Enable it to save your entries.'); }
    setReady(true);
    return () => { if (processTimer.current) clearTimeout(processTimer.current); if (confirmationTimer.current) clearTimeout(confirmationTimer.current); };
  }, []);
  function clearConfirmationTimer() { if (confirmationTimer.current) clearTimeout(confirmationTimer.current); confirmationTimer.current = null; }
  function respond(text: string, state: Phase = 'IDLE') {
    clearConfirmationTimer(); setConfirmationAttention(false); setVoiceError(''); setReply(text); setPhase(state);
    voice.speak(text, state === 'CONFIRMING' ? () => {
      confirmationTimer.current = setTimeout(() => {
        voice.setAlways(false); voice.stop(); setConfirmationAttention(true); setPhase('CONFIRMING');
        const message = 'Jawaab nahi mila, screen par confirm kar dijiye.'; setReply(message); voice.speak(message);
      }, 6000);
    } : undefined);
  }
  function persist(next: Ledger): boolean {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setLedger(next); return true; }
    catch { respond('Could not save on this device. Your entry is still a draft. Free up storage and try again.', 'ERROR'); return false; }
  }
  function cancel() { clearConfirmationTimer(); setDraft(null); setPending(null); setEditing(false); setNewCustomer(null); setReminder(null); respond('Theek hai, entry cancel kar di. Nothing was saved.'); }
  function askDraft(next: Draft, corrected = false) {
    setDraft(next); setPending(null); setEditing(false); setReminder(null);
    const action = next.type === 'credit' ? 'udhaar' : next.type === 'payment' ? 'payment' : 'reminder';
    const due = next.dueDate === addDays(new Date(), 1) ? ', kal tak' : next.dueDate ? `, ${new Date(`${next.dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} tak` : '';
    respond(corrected ? `Theek hai, ${money(next.amount)}${due}. Sahi hai?` : `${next.customer.name}, ${money(next.amount)} ${action}${due}. Sahi hai?`, 'CONFIRMING');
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
      voice.playChime('save'); setExpanded(draft.customer.id); setDraft(null); setNewCustomer(null);
      respond(draft.type === 'credit' ? `${money(draft.amount)} udhaar saved for ${draft.customer.name}.` : `${money(draft.amount)} payment saved. ${draft.customer.name} ke ${money(balance(next, draft.customer.id))} baaki hain.`, 'SAVED');
    } catch (error) { respond(error instanceof Error ? error.message : 'Could not save this entry.', 'ERROR'); }
  }
  function resolve(result: ParseResult, customer: Customer, isNew = false) {
    const action = result.action ?? result.intent;
    if (action === 'QUERY_BALANCE') {
      const amount = balance(ledger, customer.id);
      const message = amount > 0 ? `${customer.name} ka total baaki ${money(amount)} hai.` : `${customer.name} ka koi paisa baaki nahi hai.`;
      setPending(null); setExpanded(customer.id); setPendingOnly(false); setSearch(''); respond(message, 'REPLY'); return;
    }
    if (action === 'SEND_REMINDER') {
      const amount = balance(ledger, customer.id);
      if (amount <= 0) { setPending(null); respond(`${customer.name} ka balance clear hai. Reminder ki zaroorat nahi hai.`); return; }
      askDraft({ customer, amount, type: 'reminder', dueDate: customer.dueDate }); return;
    }
    if (action !== 'ADD_CREDIT' && action !== 'RECORD_PAYMENT') { respond('Customer, amount aur credit ya payment bataiye.', 'ERROR'); return; }
    if (result.amount === undefined || result.amount <= 0) {
      if (isNew) setNewCustomer(customer);
      setPending({ ...result, customers: [customer], intent: 'MISSING_AMOUNT', action }); setMissingAmount('');
      respond(`${customer.name} ka kitna rupaya likhun?`, 'CONFIRMING'); return;
    }
    if (action === 'RECORD_PAYMENT' && result.amount > Math.max(0, balance(ledger, customer.id))) { setPending(null); respond(`Payment pending balance se zyada hai. ${customer.name} ke ${money(balance(ledger, customer.id))} baaki hain.`, 'ERROR'); return; }
    askDraft({ customer, type: action === 'ADD_CREDIT' ? 'credit' : 'payment', amount: result.amount, dueDate: result.dueDate ?? customer.dueDate, ...(isNew || newCustomer?.id === customer.id ? { isNew: true } : {}) });
  }
  function run(text: string) {
    const result = parseHinglish(text, ledger.customers, Boolean(draft), new Date(), ledger);
    if (result.intent === 'CANCEL') { cancel(); return; }
    if (draft) {
      if (result.intent === 'CONFIRM') { confirm(); return; }
      if (result.intent === 'EDIT') {
        if (draft.type === 'reminder') { respond('Reminder confirm ya cancel kijiye.', 'CONFIRMING'); return; }
        if (result.amount !== undefined && result.amount > 0) askDraft({ ...draft, amount: result.amount }, true);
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
    if (pending?.intent === 'UNKNOWN_CUSTOMER') {
      if (result.intent === 'CONFIRM') { confirmNewCustomer(); return; }
      respond('Naye customer ka naam check karke Add customer dabaiye, ya cancel kijiye.', 'CONFIRMING'); return;
    }
    setReminder(null);
    if (result.intent === 'CONFIRM') { confirm(); return; }
    if (result.intent === 'QUERY_PENDING') { setPendingOnly(true); setExpanded(null); setSearch(''); respond(result.spokenReply || buildPendingReply(ledger.customers, ledger), 'REPLY'); return; }
    if (result.intent === 'EOD_SUMMARY' || result.intent === 'QUERY_TODAY') { setSummary(true); respond(`Aaj ${money(values.credit)} udhaar, ${money(values.collected)} collection. Total ${money(values.pending)} baaki hain.`); return; }
    if (result.intent === 'LOW_CONFIDENCE') { handleNoisyInput(cleanText(text)); return; }
    if (result.intent === 'UNKNOWN_CUSTOMER') {
      if (result.action === 'QUERY_BALANCE' || result.action === 'SEND_REMINDER' || result.action === 'RECORD_PAYMENT') { respond('Customer nahi mila. Pehle customer ke liye udhaar entry banaiye.', 'ERROR'); return; }
      setPending(result); setNewName((result.customerName ?? '').replace(/\b\w+\b/g, word => word.toLowerCase() === 'ji' ? 'ji' : word.charAt(0).toUpperCase() + word.slice(1))); respond('Is naam ka customer nahi mila. Kya naya customer add karna hai?', 'CONFIRMING'); return;
    }
    if (result.customers.length > 1) { setPending(result); respond('Kaunse Sharma ji? Ramesh Sharma, Flat 402, ya Suresh Sharma, Medical Store?', 'CONFIRMING'); return; }
    const customer = result.customers[0]; if (customer) resolve(result, customer); else respond('Customer nahi mila. Dobara naam bataiye.', 'ERROR');
  }
  function confirmNewCustomer() {
    if (!pending || pending.intent !== 'UNKNOWN_CUSTOMER' || !newName.trim()) return;
    const customer: Customer = { id: crypto.randomUUID(), name: newName.trim(), tag: 'New customer', phone: '', dueDate: pending.dueDate ?? null };
    setNewCustomer(customer);
    resolve(pending, customer, true);
  }
  function cleanText(text: string) { return stripWakeWord(text).trim(); }
  function handleNoisyInput(text = '') {
    clearConfirmationTimer(); voice.stop(); voice.markNoisy(); setConfirmationAttention(false); setVoiceError('');
    if (text) setTranscript(text);
    const message = 'Shor zyada hai, samajh nahi aaya. Thoda paas aake phir boliye.';
    setPhase('ERROR'); setReply(message); voice.speak(message);
  }
  function handleMic() {
    setVoiceError(''); voice.clearNoisy();

    // AI mode: record audio and send to Gemini
    if (aiEngine.shouldUseAi && !audioRecorder.recording) {
      if (!greeted && !voice.listening && !voice.isSpeaking) {
        const greeting = 'Namaste! Munshi ji haazir hai. Gemini AI sun raha hai. Bataiye, kya hisaab likhna hai?';
        setGreeted(true); setReply(greeting); setPhase('IDLE');
        voice.speak(greeting, () => handleAiRecord());
        return;
      }
      handleAiRecord();
      return;
    }

    // If currently recording AI audio, stop it (the promise will resolve)
    if (audioRecorder.recording) {
      audioRecorder.stop();
      return;
    }

    // Local mode: existing Web Speech flow
    if (!greeted && !voice.listening && !voice.isSpeaking) {
      const greeting = 'Namaste! Munshi ji haazir hai. Bataiye, kya hisaab likhna hai?';
      setGreeted(true); setReply(greeting); setPhase('IDLE'); voice.speak(greeting, () => voice.toggleMic()); return;
    }
    voice.toggleMic();
  }

  async function handleAiRecord() {
    try {
      voice.stop(); // stop any Web Speech
      setPhase('IDLE'); setReply('Sun rahe hain…');
      setTranscript('');

      const recording = await audioRecorder.start();

      setPhase('PROCESSING'); setReply('Samajh rahe hain…');

      const result = await aiEngine.parseVoice({
        audioBase64: recording.base64,
        mimeType: recording.mimeType,
        customers: ledger.customers.map(c => ({ ...c, balance: balance(ledger, c.id) })),
        activeDraft: draft,
        language,
      });

      if (result.fallbackToLocal) {
        // Fall back to local: parse transcript locally if present, otherwise start Web Speech
        setPhase('IDLE'); setReply('AI unavailable, local mode mein sun rahe hain…');
        voice.toggleMic();
        return;
      }

      // Process the AI result
      handleAiResult(result);
    } catch {
      // Mic permission denied or other error — fall back to local Web Speech or show error
      setPhase('IDLE');
      voice.toggleMic();
    }
  }

  function handleAiResult(result: AiParseResult) {
    const spokenText = result.transcript || '';
    const confidence = result.confidence ?? 0;
    const intent = (result.intent || 'LOW_CONFIDENCE') as Intent;
    const cleanedText = stripWakeWord(spokenText).trim();

    if (spokenText) setTranscript(cleanedText || spokenText);

    if (confidence < 0.65 || intent === 'LOW_CONFIDENCE') {
      handleNoisyInput(cleanedText || spokenText);
      return;
    }

    if (intent === 'CANCEL') { cancel(); return; }

    if (draft) {
      if (intent === 'CONFIRM') { confirm(); return; }
      if (intent === 'EDIT') {
        if (draft.type === 'reminder') { respond('Reminder confirm ya cancel kijiye.', 'CONFIRMING'); return; }
        if (typeof result.amount === 'number' && result.amount > 0) askDraft({ ...draft, amount: result.amount }, true);
        else { setEditing(true); respond(result.spokenReply || 'Kitne rupaye the? Amount edit kijiye.', 'CONFIRMING'); }
        return;
      }
      respond('Pehle is entry ko confirm, edit, ya cancel kijiye. Sahi hai?', 'CONFIRMING');
      return;
    }

    if (pending?.intent === 'MISSING_AMOUNT') {
      const amount = typeof result.amount === 'number' && result.amount > 0 ? result.amount : extractAmount(cleanedText);
      const customer = pending.customers[0];
      if (amount !== undefined && amount > 0 && customer) { resolve({ ...pending, amount }, customer, newCustomer?.id === customer.id); return; }
      respond('Amount bataiye, jaise paanch sau ya 500.', 'CONFIRMING');
      return;
    }

    if (pending && pending.customers.length > 1) {
      const matched = result.customerId
        ? pending.customers.find(c => c.id === result.customerId)
        : matchCustomers(cleanedText, pending.customers).length === 1
          ? matchCustomers(cleanedText, pending.customers)[0]
          : undefined;
      if (matched) { resolve(pending, matched); return; }
      respond('Ramesh Sharma ya Suresh Sharma? Customer choose kijiye.', 'CONFIRMING');
      return;
    }

    if (pending?.intent === 'UNKNOWN_CUSTOMER') {
      if (intent === 'CONFIRM') { confirmNewCustomer(); return; }
      respond('Naye customer ka naam check karke Add customer dabaiye, ya cancel kijiye.', 'CONFIRMING');
      return;
    }

    setReminder(null);
    if (intent === 'CONFIRM') { confirm(); return; }

    const candidateCustomers = Array.isArray(result.candidateIds) && result.candidateIds.length > 0
      ? ledger.customers.filter(c => result.candidateIds!.includes(c.id))
      : result.customerId
        ? ledger.customers.filter(c => c.id === result.customerId)
        : matchCustomers(cleanedText, ledger.customers);

    if (intent === 'QUERY_PENDING') { setPendingOnly(true); setExpanded(null); setSearch(''); respond(buildPendingReply(ledger.customers, ledger), 'REPLY'); return; }
    if ((intent === 'EOD_SUMMARY' || intent === 'QUERY_TODAY') && candidateCustomers.length === 0) { setSummary(true); respond(result.spokenReply || `Aaj ${money(values.credit)} udhaar, ${money(values.collected)} collection. Total ${money(values.pending)} baaki hain.`); return; }

    const hasAmount = typeof result.amount === 'number' && result.amount > 0;
    const effectiveIntent: Intent = candidateCustomers.length > 0 && !hasAmount && (intent === 'EOD_SUMMARY' || intent === 'QUERY_TODAY' || /\b(?:total|kitna|kitne|hua|baaki|balance|hisaab|hisab|udhaar kitna|dena hai|batao)\b/i.test(cleanedText)) && intent !== 'SEND_REMINDER'
      ? 'QUERY_BALANCE'
      : intent;

    const parsed: ParseResult = {
      text: cleanedText || spokenText,
      intent: effectiveIntent,
      customers: candidateCustomers,
      ...(typeof result.amount === 'number' && result.amount > 0 ? { amount: result.amount } : {}),
      ...(result.dueDate ? { dueDate: result.dueDate } : {}),
      ...(result.newCustomerName ? { customerName: result.newCustomerName } : {}),
    };

    if (candidateCustomers.length > 1) {
      setPending(parsed);
      respond(result.spokenReply || 'Kaunse Sharma ji? Ramesh Sharma, Flat 402, ya Suresh Sharma, Medical Store?', 'CONFIRMING');
      return;
    }

    if (candidateCustomers.length === 1 && candidateCustomers[0]) {
      resolve(parsed, candidateCustomers[0]);
      return;
    }

    const heardName = (result.newCustomerName || '').trim();
    if (heardName) {
      if (intent === 'QUERY_BALANCE' || intent === 'SEND_REMINDER' || intent === 'RECORD_PAYMENT') {
        respond('Customer nahi mila. Pehle customer ke liye udhaar entry banaiye.', 'ERROR');
        return;
      }
      setPending({ ...parsed, intent: 'UNKNOWN_CUSTOMER', action: intent, customerName: heardName });
      setNewName(heardName.replace(/\b\w+\b/g, word => word.toLowerCase() === 'ji' ? 'ji' : word.charAt(0).toUpperCase() + word.slice(1)));
      respond(result.spokenReply || 'Is naam ka customer nahi mila. Kya naya customer add karna hai?', 'CONFIRMING');
      return;
    }

    if (cleanedText) run(cleanedText);
    else respond('Namaste! Munshi ji haazir hai. Bataiye, kya hisaab likhna hai?');
  }
  function handleCommand(text: string) {
    const clean = cleanText(text); if (!ready) return;
    clearConfirmationTimer(); setConfirmationAttention(false); setVoiceError(''); voice.clearNoisy();
    if (text.trim() === 'Simulate Noisy Input') { handleNoisyInput('Simulated noisy input'); return; }
    if (!clean) { respond('Namaste! Munshi ji haazir hai. Bataiye, kya hisaab likhna hai?'); return; }
    if (processTimer.current) clearTimeout(processTimer.current);
    voice.stop(); window.speechSynthesis?.cancel();
    setTranscript(clean); setPhase('PROCESSING'); setReply('Samajh rahe hain…');
    processTimer.current = setTimeout(() => { run(clean); processTimer.current = null; }, 220);
  }
  function reset() {
    voice.setAlways(false); voice.stop(); audioRecorder.stop(); window.speechSynthesis?.cancel();
    if (processTimer.current) clearTimeout(processTimer.current); clearConfirmationTimer(); setConfirmationAttention(false); setVoiceError('');
    if (!persist(seedLedger())) return;
    setDraft(null); setPending(null); setNewCustomer(null); setReminder(null); setExpanded(null); setPendingOnly(false); setTranscript(''); setEditing(false); setSummary(false); setResetOpen(false); respond('Demo reset ho gaya. Naya hisaab shuru kijiye.');
  }
  const busy = !ready || phase === 'PROCESSING';
  const active = Boolean(draft || pending || reminder || voice.listening || audioRecorder.recording || phase !== 'IDLE');
  const pendingCount = ledger.customers.filter(c => balance(ledger, c.id) > 0).length;
  const overdueCount = ledger.customers.filter(c => balance(ledger, c.id) > 0 && c.dueDate && c.dueDate < dayKey()).length;
  function dismissInteraction() {
    clearConfirmationTimer(); setConfirmationAttention(false); setVoiceError(''); voice.setAlways(false); audioRecorder.stop();
    if (draft || pending) cancel();
    else { setReminder(null); setPhase('IDLE'); setTranscript(''); }
  }
  const keyboardForm = <form className="keyboard-form" onSubmit={e => { e.preventDefault(); handleCommand(input); setInput(''); }}><input autoFocus className="field" aria-label="Type your command" placeholder="Apna hisaab likhiye…" value={input} onChange={e => setInput(e.target.value)} /><Button type="submit" variant="ledger" aria-label="Send command" disabled={busy || !input.trim()}><Send size={17} /></Button></form>;
  const interactionContent = <div className={`interaction-content ${confirmationAttention ? 'confirmation-attention' : ''}`} aria-live="polite">
    {transcript && <div className="spoken-line"><span className="spoken-quote">“</span><p>{transcript}</p></div>}
    {voiceError && <div className="voice-error-banner" role="alert"><p>{voiceError}</p><div><Button variant="draft" onClick={() => setShowDemos(true)}>Demo</Button><Button variant="draft" onClick={() => setShowKeyboard(true)}>Type<Keyboard /></Button></div></div>}
    {draft ? <DraftCard key={`${draft.customer.id}-${draft.amount}-${editing}`} draft={draft} editing={editing} onEdit={() => { setEditing(true); respond('Amount aur due date edit kijiye.', 'CONFIRMING'); }} onChange={askDraft} onConfirm={confirm} onCancel={cancel} />
    : pending?.customers && pending.customers.length > 1 ? <CustomerChoices customers={pending.customers} onChoose={c => resolve(pending, c)} />
    : pending?.intent === 'MISSING_AMOUNT' ? <div className="entry-sheet"><span className="entry-icon"><Plus /></span><p className="dialog-eyebrow mt-5">Just one more thing</p><h2>Kitne rupaye?</h2><p className="reply">{pending.customers[0]?.name}</p><form className="flex gap-2 mt-5" onSubmit={e => { e.preventDefault(); handleCommand(missingAmount); }}><input autoFocus className="field" type="text" inputMode="decimal" aria-label="Missing amount" placeholder="Amount, e.g. 500" value={missingAmount} onChange={e => setMissingAmount(e.target.value)} required /><Button variant="ledger" type="submit" disabled={busy} aria-label="Set amount"><Check /></Button></form><Button variant="ghost" className="mt-3 w-full" onClick={cancel}>Cancel</Button></div>
    : pending?.intent === 'UNKNOWN_CUSTOMER' ? <div className="entry-sheet"><span className="entry-icon"><UserPlus /></span><p className="dialog-eyebrow mt-5">A new page in your khata</p><h2>Add New Customer?</h2><p className="reply"><strong>{newName}</strong><br />The customer is added only when you confirm the entry.</p><div className="new-customer-actions"><Button variant="ledger" onClick={confirmNewCustomer}><UserPlus />Add</Button><Button variant="draft" onClick={cancel}>Cancel</Button></div></div>
    : reminder ? <ReminderPreview customer={reminder.customer} amount={reminder.amount} />
    : <div className={`voice-response ${phase === 'SAVED' ? 'success-response' : ''}`}>
      {phase === 'SAVED' ? <span className="response-check"><CheckCheck /></span> : phase === 'ERROR' ? <span className="response-check error"><MicOff /></span> : <VoiceWave active={voice.listening || audioRecorder.recording || voice.isSpeaking || phase === 'PROCESSING'} />}
      <h2>{voice.listening || audioRecorder.recording ? 'Haan, boliye.' : phase === 'PROCESSING' ? 'Ek pal…' : phase === 'SAVED' ? 'Ho gaya.' : phase === 'ERROR' ? 'Phir se bolein?' : 'Theek hai.'}</h2>
      <p>{voice.listening || audioRecorder.recording ? 'Sun rahe hain…' : voiceError ? 'Microphone is unavailable right now.' : reply}</p>
      {(phase === 'SAVED' || phase === 'ERROR' || phase === 'REPLY') && <Button variant="draft" className="mt-6" onClick={() => { setPhase('IDLE'); setTranscript(''); }}>Theek hai<Check size={15} /></Button>}
    </div>}
    {(draft || pending) && phase === 'ERROR' && <p role="alert" className="interaction-error">{reply}</p>}
    {reminder && <Button variant="ghost" className="w-full mt-3 text-station-foreground" onClick={() => { setReminder(null); setPhase('IDLE'); }}>Done<Check /></Button>}
  </div>;
  const dock = <div className={`voice-dock ${active ? 'active-dock' : ''}`}>
    <AlwaysListenControl always={voice.always} onAlways={voice.setAlways} />
    <div className="dock-mic"><VoiceTrigger listening={voice.listening || audioRecorder.recording} speaking={voice.isSpeaking} busy={busy} noisy={voice.noisy} onClick={handleMic} large={!isMobile && !active} /><span>{audioRecorder.recording ? '🎤 Recording…' : voice.listening ? 'Sun rahe hain' : voice.isSpeaking ? 'Munshi ji bol raha hai' : 'Bolo, likh lenge.'}</span></div>
    <IconControl label="Toggle keyboard" station expanded={showKeyboard} onClick={() => setShowKeyboard(!showKeyboard)}><Keyboard /></IconControl>
  </div>;
  return <TooltipProvider delayDuration={250}><div className="counter-app">
    <header className="counter-header"><a href="/" className="brand" aria-label="Munshi ji home"><span className="brand-mark"><BookOpen strokeWidth={2} /></span><span>Munshi ji<span className="brand-period">.</span></span></a><div className="counter-navigation"><span className="nav-current"><BookOpen size={15} />Khata</span><Button variant="ghost" onClick={() => setSummary(true)}><Clock3 size={15} />Aaj ka hisaab</Button></div><div className="header-end"><span className="header-date">{date}</span><Button variant="outline" className="demo-trigger" onClick={() => setShowDemos(true)}><Sparkles />Demo</Button><IconControl label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 /></IconControl></div></header>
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
    {isMobile && <Dialog open={active && !summary && !showDemos && !settingsOpen && !resetOpen} onOpenChange={open => { if (!open) dismissInteraction(); }}><DialogContent className="interaction-dialog"><DialogHeader className="sr-only"><DialogTitle>Munshi ji voice entry</DialogTitle><DialogDescription>Review your khata entry before confirming.</DialogDescription></DialogHeader>{interactionContent}{showKeyboard && keyboardForm}<div className="interaction-tools"><AlwaysListenControl always={voice.always} onAlways={voice.setAlways} /><VoiceTrigger listening={voice.listening || audioRecorder.recording} speaking={voice.isSpeaking} busy={busy} noisy={voice.noisy} onClick={handleMic} /><IconControl label="Toggle keyboard" expanded={showKeyboard} onClick={() => setShowKeyboard(!showKeyboard)}><Keyboard /></IconControl></div></DialogContent></Dialog>}
    <DemoDialog open={showDemos} onOpenChange={setShowDemos} utterances={utterances} busy={busy} onCommand={handleCommand} />
    <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} language={language} onLanguage={value => { voice.setAlways(false); setLanguage(value); }} muted={voice.muted} onMuted={voice.setMuted} onReset={() => { setSettingsOpen(false); setResetOpen(true); }} engineStatus={aiEngine.status} engineMode={aiEngine.mode} onEngineMode={aiEngine.setMode} activeVoiceName={voice.activeVoiceName} voices={voice.voices} selectedVoice={voice.selectedVoice} onSelectedVoice={voice.setSelectedVoice} onTestVoice={voice.testVoice} />
    <SummaryModal open={summary} onClose={() => setSummary(false)} ledger={ledger} />
    <Dialog open={resetOpen} onOpenChange={setResetOpen}><DialogContent><DialogHeader><span className="dialog-eyebrow">A fresh start</span><DialogTitle>Reset demo khata?</DialogTitle><DialogDescription>Your entries will be removed from this device and the four sample accounts restored.</DialogDescription></DialogHeader><div className="flex gap-3 mt-4"><Button variant="draft" className="flex-1" onClick={() => setResetOpen(false)}><X />Cancel</Button><Button variant="destructive" size="lg" className="flex-1 h-12" onClick={reset}><RotateCcw />Reset Demo</Button></div></DialogContent></Dialog>
  </div></TooltipProvider>;
}

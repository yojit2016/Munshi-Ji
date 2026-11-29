import { useState } from 'react';
import { Check, CheckCheck, ChevronDown, ChevronRight, Clock3, MapPin, MessageCircle, Pencil, ShieldCheck, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { balance, dayKey, dueLabel, money, totals, type Customer, type Draft, type Ledger } from '@/lib/ledger';

export function DraftCard({ draft, editing, onEdit, onChange, onConfirm, onCancel }: { draft: Draft; editing: boolean; onEdit: () => void; onChange: (draft: Draft) => void; onConfirm: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(String(draft.amount));
  const [due, setDue] = useState(draft.dueDate ?? '');
  const [validation, setValidation] = useState('');
  const isPayment = draft.type === 'payment';
  const isReminder = draft.type === 'reminder';
  const typeLabel = isReminder ? 'WhatsApp reminder' : isPayment ? 'Payment received' : 'Udhaar · Credit';
  return <div className="panel draft-panel">
    <div className="panel-title text-pending"><ShieldCheck size={16} />{editing ? 'Edit entry' : 'Sahi hai?'}<span className="ml-auto text-[9px] font-medium">NOT SAVED YET</span></div>
    {draft.isNew && <p className="reply">New customer will be added on confirmation.</p>}
    {editing ? <form onSubmit={e => { e.preventDefault(); const value = Number(amount); if (!Number.isFinite(value) || value <= 0) { setValidation('Enter an amount greater than zero.'); return; } onChange({ ...draft, amount: value, dueDate: due || null }); }}>
      <div className="form-grid"><label><span className="field-label">Amount (₹)</span><input className="field" aria-label="Draft amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></label><label><span className="field-label">Due date</span><input className="field" aria-label="Draft due date" type="date" value={due} onChange={e => setDue(e.target.value)} /></label></div>
      {validation && <p className="text-xs text-destructive mb-3" role="alert">{validation}</p>}
      <div className="flex gap-2"><Button type="submit" variant="ledger" className="flex-1"><Check size={15} />Update draft</Button><Button type="button" variant="outline" size="lg" onClick={onCancel}>Cancel</Button></div>
    </form> : <>
      <div className="draft-details"><div><div className="draft-label">Customer</div>{draft.customer.name}<div className="text-[10px] font-normal text-muted-foreground mt-1">{draft.customer.tag}</div></div><div><div className="draft-label">Type</div>{typeLabel}</div><div><div className="draft-label">{isReminder ? 'Pending balance' : 'Amount'}</div><div className="amount">{money(draft.amount)}</div></div><div><div className="draft-label">Due date</div>{draft.dueDate ? new Date(`${draft.dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Not set'}</div></div>
      <div className="draft-actions"><Button variant="ledger" onClick={onConfirm}><Check />Confirm</Button>{!isReminder && <Button variant="draft" onClick={onEdit}><Pencil />Edit</Button>}<Button variant="draft" className={isReminder ? 'col-span-2' : ''} onClick={onCancel}><X />Cancel</Button></div>
    </>}
  </div>;
}
export function CustomerLedger({ ledger, pendingOnly, expanded, onExpand }: { ledger: Ledger; pendingOnly: boolean; expanded: string | null; onExpand: (id: string | null) => void }) {
  const customers = ledger.customers.filter(c => !pendingOnly || balance(ledger, c.id) > 0);
  return <div className="customer-list">{customers.length === 0 && <p className="p-6 text-center text-sm text-primary">Sab clear! No pending balances.</p>}{customers.map((customer, index) => {
    const amount = balance(ledger, customer.id); const label = dueLabel(customer, amount); const open = expanded === customer.id;
    return <div className="customer-item" key={customer.id}>
      <Button variant="ghost" className="customer-row" aria-label={`${customer.name}, ${money(amount)}, ${label}`} aria-expanded={open} onClick={() => onExpand(open ? null : customer.id)}>
        <div className="flex items-center gap-3 min-w-0"><div className={`avatar ${index > 1 ? 'emerald' : ''}`}>{customer.name.split(' ').filter(n => n !== 'ji').map(n => n[0]).slice(0, 2).join('')}</div><div className="min-w-0"><div className="customer-name">{customer.name}</div><div className="customer-tag"><MapPin />{customer.tag}</div></div></div>
        <div className="flex items-center gap-2 shrink-0"><div className="text-right"><div className={`customer-balance ${amount > 0 ? 'text-foreground' : 'text-primary'}`}>{money(amount)}</div><span className={`due-badge ${label.startsWith('Overdue') ? 'overdue' : amount <= 0 ? 'clear' : ''}`}>{amount <= 0 && <Check size={9} className="mr-1" />}{label}</span></div><ChevronDown size={12} className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} /></div>
      </Button>
      {open && <div className="history"><div className="section-eyebrow">Transactions</div>{ledger.transactions.filter(t => t.customerId === customer.id).slice().reverse().map(t => <div className="history-row" key={t.id}><div><div className="font-medium">{t.note}</div><div className="text-muted-foreground text-[9px] mt-1">{new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {new Date(t.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div></div><div className={`font-semibold ${t.type === 'payment' ? 'text-primary' : 'text-pending'}`}>{t.type === 'payment' ? '−' : '+'}{money(t.amount)}</div></div>)}{!ledger.transactions.some(t => t.customerId === customer.id) && <p className="reply">No transactions yet.</p>}<div className="text-[9px] text-muted-foreground mt-2 flex items-center gap-1"><Smartphone size={10} />{customer.phone || 'No phone number'}</div></div>}
    </div>;
  })}</div>;
}
export function CustomerChoices({ customers, onChoose }: { customers: Customer[]; onChoose: (c: Customer) => void }) {
  return <div className="panel draft-panel"><div className="panel-title text-pending">Kaunse Sharma ji?</div><p className="reply">Please choose the right customer.</p>{customers.map(c => <Button key={c.id} variant="outline" className="choice-button" onClick={() => onChoose(c)}><div><div className="text-xs font-semibold">{c.name}</div><div className="text-[10px] text-muted-foreground mt-1">{c.tag}</div></div><ChevronRight size={16} /></Button>)}</div>;
}
export function ReminderPreview({ customer, amount }: { customer: Customer; amount: number }) {
  const upi = `upi://pay?pn=${encodeURIComponent(customer.name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bol Khata repayment')}`;
  return <div className="panel"><div className="panel-title"><MessageCircle size={17} className="text-primary" />WhatsApp reminder preview</div><div className="reminder-message">Namaste {customer.name} ji 🙏<br />Aapke {money(amount)} baaki hain. Jab suvidha ho, payment kar dijiye. Dhanyavaad!</div><a className="upi-link" href={upi}><Smartphone size={14} />Pay {money(amount)} via UPI<ChevronRight size={13} /></a><div className="sent-badge"><CheckCheck size={13} />Simulated Sent</div><p className="reply text-[10px]">No WhatsApp message was sent. UPI recipient not configured.</p></div>;
}
export function SummaryModal({ open, onClose, ledger }: { open: boolean; onClose: () => void; ledger: Ledger }) {
  const values = totals(ledger); const count = ledger.transactions.filter(t => t.date.slice(0, 10) === dayKey()).length;
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="max-w-[390px] w-[calc(100%-32px)] rounded-lg p-6"><DialogHeader><div className="voice-symbol"><Clock3 size={26} /></div><DialogTitle className="text-center text-xl">Aaj ka hisaab</DialogTitle><DialogDescription className="text-center">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</DialogDescription></DialogHeader><div><div className="summary-row"><span>Today’s credit</span><strong className="text-pending">{money(values.credit)}</strong></div><div className="summary-row"><span>Collected today</span><strong className="text-primary">{money(values.collected)}</strong></div><div className="summary-row"><span>Transactions today</span><strong>{count}</strong></div><div className="summary-total"><span className="text-sm font-semibold">Total pending</span><strong className="text-xl">{money(values.pending)}</strong></div></div><Button variant="ledger" onClick={onClose}><Check />Theek hai</Button></DialogContent></Dialog>;
}

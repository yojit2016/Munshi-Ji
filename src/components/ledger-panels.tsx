import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, CheckCheck, ChevronRight, Clock3, MapPin, MessageCircle, Pencil, Phone, ReceiptText, ShieldCheck, Smartphone, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { balance, dayKey, dueLabel, money, totals, type Customer, type Draft, type Ledger } from '@/lib/ledger';

export function DraftCard({ draft, editing, onEdit, onChange, onConfirm, onCancel }: { draft: Draft; editing: boolean; onEdit: () => void; onChange: (draft: Draft) => void; onConfirm: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(String(draft.amount));
  const [due, setDue] = useState(draft.dueDate ?? '');
  const [validation, setValidation] = useState('');
  const isPayment = draft.type === 'payment'; const isReminder = draft.type === 'reminder';
  return <div className={`entry-sheet ${isPayment ? 'payment-sheet' : isReminder ? 'reminder-sheet' : ''}`}>
    <div className="entry-heading"><span className="entry-icon">{isReminder ? <MessageCircle /> : isPayment ? <ArrowDownLeft /> : <ReceiptText />}</span><div><p className="dialog-eyebrow">{isReminder ? 'A gentle nudge' : isPayment ? 'Payment received' : 'New udhaar'}</p><h2>{editing ? 'Make it right.' : 'Sahi hai?'}</h2></div></div>
    {draft.isNew && <p className="reply">New customer will be added on confirmation.</p>}
    {editing ? <form onSubmit={e => { e.preventDefault(); const value = Number(amount); if (!Number.isFinite(value) || value <= 0) { setValidation('Enter an amount greater than zero.'); return; } onChange({ ...draft, amount: value, dueDate: due || null }); }}>
      <div className="form-grid"><label><span className="field-label">Amount (₹)</span><input className="field" aria-label="Draft amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></label><label><span className="field-label">Due date</span><input className="field" aria-label="Draft due date" type="date" value={due} onChange={e => setDue(e.target.value)} /></label></div>
      {validation && <p className="text-sm text-destructive mb-3" role="alert">{validation}</p>}
      <div className="flex gap-2"><Button type="submit" variant="ledger" className="flex-1"><Check />Update draft</Button><Button type="button" variant="draft" onClick={onCancel}>Cancel</Button></div>
    </form> : <>
      <div className="entry-amount">{money(draft.amount)}</div><div className="entry-customer"><span className="avatar avatar-lime">{draft.customer.name[0]}</span><div><strong>{draft.customer.name}</strong><span>{draft.customer.tag}</span></div></div>
      <div className="entry-details"><span>{isReminder ? 'Pending balance' : isPayment ? 'Payment' : 'Udhaar · Credit'}</span><span><Clock3 size={13} />{draft.dueDate ? `Due ${new Date(`${draft.dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'No due date'}</span></div>
      <div className="entry-safety"><ShieldCheck size={13} />{isReminder ? 'Send only after you confirm' : 'Nothing saved until you confirm'}</div>
      <Button variant="ledger" className="w-full" onClick={onConfirm}><Check />Confirm<ArrowUpRight className="ml-auto" /></Button>
      <div className="entry-secondary">{!isReminder && <Button variant="ghost" onClick={onEdit}><Pencil />Edit</Button>}<Button variant="ghost" onClick={onCancel}><X />Cancel</Button></div>
    </>}
  </div>;
}
export function CustomerLedger({ ledger, pendingOnly, expanded, onExpand, search = '' }: { ledger: Ledger; pendingOnly: boolean; expanded: string | null; onExpand: (id: string | null) => void; search?: string }) {
  const customers = ledger.customers.filter(c => (!pendingOnly || balance(ledger, c.id) > 0) && `${c.name} ${c.tag}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="customer-list">{customers.length === 0 && <p className="ledger-empty">{search ? 'No matching customers.' : 'Sab clear! No pending balances.'}</p>}{customers.map((customer, index) => {
    const amount = balance(ledger, customer.id); const label = dueLabel(customer, amount); const open = expanded === customer.id;
    return <div className={`customer-item ${open ? 'is-expanded' : ''}`} key={customer.id}>
      <Button variant="ghost" className="customer-row" aria-label={`${customer.name}, ${money(amount)}, ${label}`} aria-expanded={open} onClick={() => onExpand(open ? null : customer.id)}>
        <div className="customer-identity"><div className={`avatar avatar-${index % 4}`}>{customer.name.split(' ').filter(n => n !== 'ji').map(n => n[0]).slice(0, 2).join('')}</div><div className="min-w-0"><div className="customer-name">{customer.name}</div><div className="customer-tag"><MapPin />{customer.tag}</div></div></div>
        <div className="customer-end"><div className="text-right"><div className={`customer-balance ${amount <= 0 ? 'text-success' : ''}`}>{money(amount)}</div><span className={`due-badge ${label.startsWith('Overdue') ? 'overdue' : amount <= 0 ? 'clear' : ''}`}>{amount <= 0 && <Check size={10} />}{label}</span></div><ChevronRight className={`customer-chevron ${open ? 'rotate-90' : ''}`} /></div>
      </Button>
      {open && <div className="history"><div className="dialog-eyebrow">Transaction history</div>{ledger.transactions.filter(t => t.customerId === customer.id).slice().reverse().map(t => <div className="history-row" key={t.id}><span className={`history-icon ${t.type}`} >{t.type === 'payment' ? <ArrowDownLeft /> : <ArrowUpRight />}</span><div className="flex-1"><div className="font-medium">{t.note}</div><div className="history-date">{new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {new Date(t.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div></div><div className={`history-amount ${t.type === 'payment' ? 'text-success' : ''}`}>{t.type === 'payment' ? '−' : '+'}{money(t.amount)}</div></div>)}{!ledger.transactions.some(t => t.customerId === customer.id) && <p className="reply">A fresh page. No transactions yet.</p>}<div className="history-phone"><Phone size={12} />{customer.phone || 'No phone number'}</div></div>}
    </div>;
  })}</div>;
}
export function CustomerChoices({ customers, onChoose }: { customers: Customer[]; onChoose: (c: Customer) => void }) {
  return <div className="entry-sheet choices-sheet"><span className="entry-icon"><Users /></span><p className="dialog-eyebrow mt-5">Same name, different khata</p><h2>Kaunse Sharma ji?</h2><p className="reply">Let’s get the right person.</p><div className="customer-choices">{customers.map((c, index) => <Button key={c.id} variant="ghost" className="choice-button" onClick={() => onChoose(c)}><span className={`avatar avatar-${index}`}>{c.name[0]}S</span><span className="choice-name"><strong>{c.name}</strong><span>{c.tag}</span></span><ChevronRight size={18} /></Button>)}</div></div>;
}
export function ReminderPreview({ customer, amount }: { customer: Customer; amount: number }) {
  const upi = `upi://pay?pn=MunshiJi&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Munshi ji repayment')}`;
  return <div className="entry-sheet reminder-sheet"><div className="entry-heading"><span className="entry-icon"><MessageCircle /></span><div><p className="dialog-eyebrow">A friendly reminder</p><h2>Bas, yaad dila diya.</h2></div></div><p className="reminder-recipient">WhatsApp reminder preview · {customer.name}</p><div className="reminder-message">Namaste {customer.name} ji 🙏<br /><br />Aapke <strong>{money(amount)}</strong> baaki hain. Jab suvidha ho, payment kar dijiye.<br />Dhanyavaad!<br /><span className="reminder-signature">— Sent via Munshi ji</span><span className="message-ticks"><CheckCheck size={16} /></span></div><Button variant="ledger" asChild><a className="upi-link" href={upi}><Smartphone size={16} />Pay {money(amount)} via UPI<ArrowUpRight className="ml-auto" /></a></Button><div className="sent-badge"><CheckCheck size={14} />Simulated Sent</div><p className="reminder-disclaimer">No WhatsApp message was sent.<br />UPI recipient not configured.</p></div>;
}
export function SummaryModal({ open, onClose, ledger }: { open: boolean; onClose: () => void; ledger: Ledger }) {
  const values = totals(ledger); const count = ledger.transactions.filter(t => t.date.slice(0, 10) === dayKey()).length;
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent className="summary-dialog"><DialogHeader><span className="dialog-eyebrow"><ReceiptText size={14} />The day, on one page</span><DialogTitle>Aaj ka hisaab.</DialogTitle><DialogDescription>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</DialogDescription></DialogHeader><div className="summary-receipt"><div className="summary-row"><span><ArrowUpRight />Today’s credit</span><strong>{money(values.credit)}</strong></div><div className="summary-row"><span><ArrowDownLeft />Collected today</span><strong className="text-success">{money(values.collected)}</strong></div><div className="summary-row"><span>Transactions today</span><strong>{count}</strong></div><div className="summary-total"><span>Total pending</span><strong>{money(values.pending)}</strong></div><div className="receipt-end"><span />Khata up to date<span /></div></div><Button variant="ledger" onClick={onClose}><Check />Theek hai</Button></DialogContent></Dialog>;
}

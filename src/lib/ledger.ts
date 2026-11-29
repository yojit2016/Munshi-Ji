export type Customer = { id: string; name: string; tag: string; phone: string; dueDate: string | null };
export type Transaction = { id: string; customerId: string; type: 'credit' | 'payment'; amount: number; date: string; note: string };
export type Ledger = { customers: Customer[]; transactions: Transaction[] };
export type Draft = { customer: Customer; type: 'credit' | 'payment' | 'reminder'; amount: number; dueDate: string | null; isNew?: boolean };
export const STORAGE_KEY = 'bol-khata-ledger-v1';
export function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function addDays(date: Date, days: number): string {
  const result = new Date(date); result.setDate(result.getDate() + days); return dayKey(result);
}
export function seedLedger(now = new Date()): Ledger {
  const sunday = (7 - now.getDay()) % 7;
  return {
    customers: [
      { id: 'mehta', name: 'Mehta ji', tag: 'Shop #12', phone: '9820100001', dueDate: addDays(now, -3) },
      { id: 'gupta', name: 'Gupta ji', tag: 'B-Wing', phone: '9820100002', dueDate: addDays(now, sunday) },
      { id: 'ramesh', name: 'Ramesh Sharma', tag: 'Flat 402', phone: '9820100003', dueDate: null },
      { id: 'suresh', name: 'Suresh Sharma', tag: 'Medical Store', phone: '9820100004', dueDate: null },
    ],
    transactions: [
      { id: 'initial-mehta', customerId: 'mehta', type: 'credit', amount: 1200, date: `${addDays(now, -7)}T10:00:00`, note: 'Opening credit' },
      { id: 'initial-gupta', customerId: 'gupta', type: 'credit', amount: 800, date: `${addDays(now, -2)}T11:30:00`, note: 'Opening credit' },
    ],
  };
}
export function balance(ledger: Ledger, customerId: string): number {
  return ledger.transactions.filter(t => t.customerId === customerId).reduce((sum, t) => sum + (t.type === 'credit' ? t.amount : -t.amount), 0);
}
export function totals(ledger: Ledger, now = new Date()) {
  const today = ledger.transactions.filter(t => t.date.slice(0, 10) === dayKey(now));
  return { credit: today.filter(t => t.type === 'credit').reduce((s, t) => s + t.amount, 0), collected: today.filter(t => t.type === 'payment').reduce((s, t) => s + t.amount, 0), pending: ledger.customers.reduce((s, c) => s + Math.max(0, balance(ledger, c.id)), 0) };
}
export function commitDraft(ledger: Ledger, draft: Draft, now = new Date()): Ledger {
  if (draft.type === 'reminder') return ledger;
  if (!Number.isFinite(draft.amount) || draft.amount <= 0) throw new Error('Enter an amount greater than zero.');
  if (draft.type === 'payment' && draft.amount > Math.max(0, balance(ledger, draft.customer.id))) throw new Error('Payment cannot exceed the pending balance.');
  const customers = draft.isNew ? [...ledger.customers, draft.customer] : ledger.customers;
  return {
    customers: customers.map(c => c.id === draft.customer.id && draft.type === 'credit' ? { ...c, dueDate: draft.dueDate } : c),
    transactions: [...ledger.transactions, { id: crypto.randomUUID(), customerId: draft.customer.id, type: draft.type, amount: draft.amount, date: `${dayKey(now)}T${now.toTimeString().slice(0, 8)}`, note: draft.type === 'credit' ? 'Udhaar added' : 'Payment received' }],
  };
}
export function readLedger(): Ledger {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return seedLedger();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('customers' in parsed) || !('transactions' in parsed) || !Array.isArray(parsed.customers) || !Array.isArray(parsed.transactions)) return seedLedger();
    const candidate = parsed as Ledger;
    if (!candidate.customers.every(c => typeof c.id === 'string' && typeof c.name === 'string' && typeof c.tag === 'string' && typeof c.phone === 'string' && (c.dueDate === null || typeof c.dueDate === 'string')) || !candidate.transactions.every(t => typeof t.id === 'string' && candidate.customers.some(c => c.id === t.customerId) && ['credit', 'payment'].includes(t.type) && Number.isFinite(t.amount) && t.amount > 0 && typeof t.date === 'string')) return seedLedger();
    return candidate;
  } catch { return seedLedger(); }
}
export const money = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
export function dueLabel(customer: Customer, amount: number, now = new Date()): string {
  if (amount <= 0) return 'All clear';
  if (!customer.dueDate) return 'No due date';
  const today = new Date(`${dayKey(now)}T00:00:00`);
  const due = new Date(`${customer.dueDate}T00:00:00`);
  const days = Math.round((today.getTime() - due.getTime()) / 86400000);
  if (days > 0) return `Overdue ${days} ${days === 1 ? 'day' : 'days'}`;
  if (days === 0) return 'Due today';
  if (days === -1) return 'Due tomorrow';
  return `Due ${due.toLocaleDateString('en-IN', { weekday: 'long' })}`;
}

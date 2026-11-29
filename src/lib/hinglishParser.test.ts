import { describe, expect, it } from 'vitest';
import { extractAmount, matchCustomers, parseHinglish, stripWakeWord } from './hinglishParser';
import { balance, commitDraft, seedLedger, totals, type Draft } from './ledger';
const now = new Date('2026-11-29T12:00:00');
const ledger = seedLedger(now);
describe('Hinglish parser', () => {
  it.each([['dedh sau', 150], ['paune do sau', 175], ['dhai sau', 250], ['paanch sau', 500], ['hazaar', 1000]])('parses %s as %d', (text, value) => expect(extractAmount(text)).toBe(value));
  it('disambiguates Sharma ji between both Sharma accounts', () => expect(parseHinglish('Sharma ji ne 450 ka saman liya, kal denge', ledger.customers, false, now).customers.map(c => c.id)).toEqual(['ramesh', 'suresh']));
  it('matches Sarma phonetically', () => expect(matchCustomers('Ramesh Sarma', ledger.customers).map(c => c.id)).toEqual(['ramesh']));
  it('parses Devanagari credit and tomorrow due date', () => {
    const result = parseHinglish('रमेश शर्मा ने ४५० का सामान लिया कल देंगे', ledger.customers, false, now);
    expect(result.intent).toBe('ADD_CREDIT'); expect(result.amount).toBe(450); expect(result.dueDate).toBe('2026-11-30'); expect(result.customers[0]?.id).toBe('ramesh');
  });
  it('edits the draft to 500 on Nahi, 500 tha', () => expect(parseHinglish('Nahi, 500 tha', ledger.customers, true).amount).toBe(500));
  it('marks a correction as EDIT', () => expect(parseHinglish('Nahi, 500 tha', ledger.customers, true).intent).toBe('EDIT'));
  it.each(['Ruko', 'Cancel'])('cancels %s', text => expect(parseHinglish(text, ledger.customers, true).intent).toBe('CANCEL'));
  it('detects a payment of 200', () => { const result = parseHinglish('Ramesh Sharma ne 200 de diye', ledger.customers); expect(result.intent).toBe('RECORD_PAYMENT'); expect(result.amount).toBe(200); });
  it('detects the reminder intent', () => expect(parseHinglish('Ramesh Sharma ko yaad dila do', ledger.customers).intent).toBe('SEND_REMINDER'));
  it('detects pending queries', () => expect(parseHinglish('Kis-kis ka paisa baaki hai?', ledger.customers).intent).toBe('QUERY_PENDING'));
  it('detects the end-of-day summary', () => expect(parseHinglish('Aaj ka hisaab batao', ledger.customers).intent).toBe('EOD_SUMMARY'));
  it('asks about unknown customers', () => expect(parseHinglish('Amit ne 500 ka saman liya', ledger.customers).intent).toBe('UNKNOWN_CUSTOMER'));
  it('asks for a missing amount', () => expect(parseHinglish('Ramesh Sharma ne saman liya', ledger.customers).intent).toBe('MISSING_AMOUNT'));
  it('locks Mehta ji in context when the amount is missing', () => {
    const result = parseHinglish('Mehta ji ne saman liya', ledger.customers);
    expect(result.intent).toBe('MISSING_AMOUNT'); expect(result.customers[0]?.id).toBe('mehta');
  });
  it('recognizes Patel ji as an unknown credit customer', () => {
    const result = parseHinglish('Patel ji ne 300 liya', ledger.customers);
    expect(result.intent).toBe('UNKNOWN_CUSTOMER'); expect(result.action).toBe('ADD_CREDIT'); expect(result.amount).toBe(300);
  });
  it('removes the Munshi ji wake word before parsing', () => expect(stripWakeWord('Munshi ji, Mehta ji ne 300 liya')).toBe('Mehta ji ne 300 liya'));
});
describe('local ledger', () => {
  it('preloads the requested balances', () => expect(ledger.customers.map(c => balance(ledger, c.id))).toEqual([1200, 800, 0, 0]));
  it('parsing a credit cannot save it', () => { parseHinglish('Ramesh Sharma ne 450 ka saman liya', ledger.customers); expect(balance(ledger, 'ramesh')).toBe(0); expect(ledger.transactions).toHaveLength(2); });
  it('parsing a payment cannot save it', () => { parseHinglish('Mehta ji ne 200 de diye', ledger.customers); expect(balance(ledger, 'mehta')).toBe(1200); });
  it('a reminder never changes the ledger', () => { const customer = ledger.customers[0]; if (!customer) throw new Error('Missing seed'); expect(commitDraft(ledger, { customer, type: 'reminder', amount: 1200, dueDate: customer.dueDate })).toBe(ledger); });
  it('confirmed credit and payment yield a pending balance of 250', () => {
    const customer = ledger.customers.find(c => c.id === 'ramesh'); if (!customer) throw new Error('Missing seed');
    const credit: Draft = { customer, type: 'credit', amount: 450, dueDate: '2026-11-30' };
    const updated = commitDraft(ledger, credit, now);
    const paid = commitDraft(updated, { ...credit, type: 'payment', amount: 200 }, now);
    expect(balance(paid, 'ramesh')).toBe(250); expect(totals(paid, now)).toEqual({ credit: 450, collected: 200, pending: 2250 });
  });
});

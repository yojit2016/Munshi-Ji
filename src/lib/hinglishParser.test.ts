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
  it('parses bare unknown name with future repayment verb: "Sonu ke 500 , kal lautaega"', () => {
    const result = parseHinglish('Sonu ke 500 , kal lautaega', ledger.customers, false, now);
    expect(result.intent).toBe('UNKNOWN_CUSTOMER');
    expect(result.pendingIntent).toBe('ADD_CREDIT');
    expect(result.action).toBe('ADD_CREDIT');
    expect(result.newCustomerName).toBe('Sonu');
    expect(result.customerName).toBe('Sonu');
    expect(result.amount).toBe(500);
    expect(result.dueDate).toBe('2026-11-30');
  });
  it('transliterates and parses Devanagari bare credit phrase: "सोनू के 500 कल लौटाएगा"', () => {
    const result = parseHinglish('सोनू के 500 कल लौटाएगा', ledger.customers, false, now);
    expect(result.text).toBe('sonu ke 500 kal lautaega');
    expect(result.intent).toBe('UNKNOWN_CUSTOMER');
    expect(result.pendingIntent).toBe('ADD_CREDIT');
    expect(result.newCustomerName).toBe('Sonu');
    expect(result.amount).toBe(500);
    expect(result.dueDate).toBe('2026-11-30');
  });
  it('parses "Raju ka dedh sau kal wapas karega" as ADD_CREDIT for 150', () => {
    const result = parseHinglish('Raju ka dedh sau kal wapas karega', ledger.customers, false, now);
    expect(result.intent).toBe('UNKNOWN_CUSTOMER');
    expect(result.pendingIntent).toBe('ADD_CREDIT');
    expect(result.newCustomerName).toBe('Raju');
    expect(result.amount).toBe(150);
    expect(result.dueDate).toBe('2026-11-30');
  });
  it('treats bare "<Name> ke <amount>" as credit and past-tense verbs as payment', () => {
    const credit = parseHinglish('Mehta ji ke 250', ledger.customers, false, now);
    expect(credit.intent).toBe('ADD_CREDIT');
    expect(credit.amount).toBe(250);
    expect(credit.customers[0]?.id).toBe('mehta');

    const payment = parseHinglish('Mehta ji ne 250 jama kar diye', ledger.customers, false, now);
    expect(payment.intent).toBe('RECORD_PAYMENT');
    expect(payment.amount).toBe(250);
  });
  it('classifies "Gupta ji ka total kitna hua" as QUERY_BALANCE with exact spokenReply', () => {
    const result = parseHinglish('Gupta ji ka total kitna hua', ledger.customers, false, now, ledger);
    expect(result.intent).toBe('QUERY_BALANCE');
    expect(result.customers.map(c => c.id)).toEqual(['gupta']);
    expect(result.spokenReply).toBe('Gupta ji ka total baaki ₹800 hai.');
  });
  it('classifies Devanagari "गुप्ता जी का टोटल कितना हुआ" as QUERY_BALANCE with exact spokenReply', () => {
    const result = parseHinglish('गुप्ता जी का टोटल कितना हुआ', ledger.customers, false, now, ledger);
    expect(result.text).toBe('gupta ji ka total kitna hua');
    expect(result.intent).toBe('QUERY_BALANCE');
    expect(result.customers.map(c => c.id)).toEqual(['gupta']);
    expect(result.spokenReply).toBe('Gupta ji ka total baaki ₹800 hai.');
  });
  it('prioritizes customer balance queries over summary/today/missing-amount and handles zero balance', () => {
    const zeroResult = parseHinglish('Ramesh Sharma ka बैलेंस हिसाब बताओ', ledger.customers, false, now, ledger);
    expect(zeroResult.intent).toBe('QUERY_BALANCE');
    expect(zeroResult.customers.map(c => c.id)).toEqual(['ramesh']);
    expect(zeroResult.spokenReply).toBe('Ramesh Sharma ka koi paisa baaki nahi hai.');

    const udhaarQuery = parseHinglish('Gupta ji ka udhaar kitna hai', ledger.customers, false, now, ledger);
    expect(udhaarQuery.intent).toBe('QUERY_BALANCE');
    expect(udhaarQuery.spokenReply).toBe('Gupta ji ka total baaki ₹800 hai.');
  });
  it.each([
    'Kis-kis ka paisa baaki hai?',
    'किस-किस का पैसा बाकी है',
    'kiske paise baaki hai',
    'kaun kaun ka baaki hai',
    'sabka baaki batao',
    'pending list',
    'who owes money',
  ])('classifies "%s" as QUERY_PENDING with dynamic spokenReply', query => {
    const result = parseHinglish(query, ledger.customers, false, now, ledger);
    expect(result.intent).toBe('QUERY_PENDING');
    expect(result.newCustomerName).toBeUndefined();
    expect(result.spokenReply).toBe(
      'Abhi 2 customers ka paisa baaki hai: Mehta ji ka 1200 rupaye, aur Gupta ji ka 800 rupaye. Kul 2000 rupaye baaki hai.',
    );
  });
  it('returns clear pending message when nobody owes money', () => {
    const clearLedger = { ...ledger, transactions: [] };
    const result = parseHinglish('Kis-kis ka paisa baaki hai?', clearLedger.customers, false, now, clearLedger);
    expect(result.intent).toBe('QUERY_PENDING');
    expect(result.spokenReply).toBe('Abhi kisi ka paisa baaki nahi hai.');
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

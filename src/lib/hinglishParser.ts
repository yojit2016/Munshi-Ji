import { addDays, type Customer } from './ledger';
export type Intent = 'ADD_CREDIT' | 'RECORD_PAYMENT' | 'QUERY_BALANCE' | 'QUERY_PENDING' | 'QUERY_TODAY' | 'SEND_REMINDER' | 'EOD_SUMMARY' | 'CONFIRM' | 'EDIT' | 'CANCEL' | 'UNKNOWN_CUSTOMER' | 'MISSING_AMOUNT' | 'LOW_CONFIDENCE';
export type ParseResult = { intent: Intent; action?: Intent; amount?: number; customers: Customer[]; customerName?: string; dueDate?: string; text: string };
const devanagari: Record<string, string> = {
  'शर्मा': 'sharma', 'रमेश': 'ramesh', 'रमेश शर्मा': 'ramesh sharma', 'सुरेश': 'suresh', 'मेहता': 'mehta', 'गुप्ता': 'gupta', 'जी': 'ji', 'ने': 'ne', 'का': 'ka', 'को': 'ko', 'सामान': 'saman', 'लिया': 'liya', 'लिए': 'liya', 'ले गए': 'le gaye', 'कल': 'kal', 'आज': 'aaj', 'देंगे': 'denge', 'दे दिए': 'de diye', 'दिए': 'diye', 'दिया': 'diya', 'जमा': 'jama', 'उधार': 'udhaar', 'बाकी': 'baaki', 'पैसा': 'paisa', 'पैसे': 'paisa', 'हिसाब': 'hisaab', 'बताओ': 'batao', 'याद दिला': 'yaad dila', 'दो': 'do', 'हाँ': 'haan', 'हां': 'haan', 'नहीं': 'nahi', 'नही': 'nahi', 'रुको': 'ruko', 'था': 'tha', 'किस': 'kis', 'किसका': 'kiska', 'है': 'hai', 'रुपये': 'rupees', 'डेढ़ सौ': 'dedh sau', 'पौने दो सौ': 'paune do sau', 'ढाई सौ': 'dhai sau', 'पाँच सौ': 'paanch sau', 'पांच सौ': 'paanch sau', 'हजार': 'hazaar', 'हज़ार': 'hazaar',
};
export function normalize(input: string): string {
  let text = input.toLowerCase();
  text = text.replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
  for (const [native, roman] of Object.entries(devanagari).sort((a, b) => b[0].length - a[0].length)) text = text.split(native).join(` ${roman} `);
  return text.replace(/[,₹]/g, '').replace(/[?.!।-]/g, ' ').replace(/\s+/g, ' ').trim();
}
export function stripWakeWord(input: string): string {
  return input.replace(/^\s*(?:hey\s+)?munshi\s+ji\b[\s,:-]*/i, '');
}
export function extractAmount(input: string): number | undefined {
  const text = normalize(input);
  const digits = text.match(/\b(\d+(?:\.\d{1,2})?)\b/);
  if (digits?.[1]) return Number(digits[1]);
  const phrases: [RegExp, number][] = [[/paune (?:do|2) sau/, 175], [/dedh sau/, 150], [/dhai sau/, 250], [/dedh (?:hazaar|hazar)/, 1500], [/dhai (?:hazaar|hazar)/, 2500]];
  for (const [pattern, value] of phrases) if (pattern.test(text)) return value;
  const numbers: Record<string, number> = { ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5, che: 6, chhe: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10, bees: 20, pachaas: 50 };
  const scaled = text.match(/\b(\w+)\s+(sau|hundred|hazaar|hazar|thousand)\b/);
  if (scaled?.[1] && scaled[2] && numbers[scaled[1]]) return (numbers[scaled[1]] ?? 0) * (/sau|hundred/.test(scaled[2]) ? 100 : 1000);
  if (/\b(?:hazaar|hazar|thousand)\b/.test(text)) return 1000;
  if (/\b(?:sau|hundred)\b/.test(text)) return 100;
  return undefined;
}
export function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min((row[j - 1] ?? 0) + 1, (previous[j] ?? 0) + 1, (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length] ?? a.length;
}
const phonetic = (text: string) => text.replace(/sh/g, 's').replace(/w/g, 'v');
export function matchCustomers(input: string, customers: Customer[]): Customer[] {
  const tokens = normalize(input).split(' ').filter(t => !['ji', 'ne', 'ko', 'ka'].includes(t));
  const scored = customers.map(customer => {
    const names = normalize(customer.name).split(' ').filter(n => n !== 'ji');
    const score = names.reduce((sum, name) => sum + (tokens.some(t => t === name || (name.length >= 4 && t.length >= 4 && levenshtein(phonetic(t), phonetic(name)) <= 1)) ? 1 : 0), 0);
    return { customer, score };
  });
  const best = Math.max(0, ...scored.map(s => s.score));
  return best ? scored.filter(s => s.score === best).map(s => s.customer) : [];
}
export function parseHinglish(input: string, customers: Customer[], confirming = false, now = new Date()): ParseResult {
  const text = normalize(input);
  const matches = matchCustomers(text, customers);
  const base = { text, customers: matches };
  const amount = extractAmount(text);
  if (/\b(ruko|cancel|stop|rehne do)\b/.test(text)) return { ...base, intent: 'CANCEL' };
  if (confirming && /\b(nahi|nahin|edit|badlo|change|galat)\b/.test(text)) return { ...base, intent: 'EDIT', ...(amount !== undefined ? { amount } : {}) };
  if (/^(haan|han|ha|yes|confirm|sahi hai|bilkul|ok|okay)(\s|$)/.test(text)) return { ...base, intent: 'CONFIRM' };
  if (/hisaab|hisab|summary|end of day/.test(text)) return { ...base, intent: 'EOD_SUMMARY' };
  if (/kis\s*kis|kiska|who owes|pending|sab.*baaki/.test(text) || (/baaki/.test(text) && matches.length === 0)) return { ...base, intent: 'QUERY_PENDING' };
  if (/aaj|today/.test(text) && /kitna|credit|collected|collection/.test(text) && !/liya|diye|jama/.test(text)) return { ...base, intent: 'QUERY_TODAY' };
  let intent: Intent = 'LOW_CONFIDENCE';
  if (/yaad dila|reminder|remind/.test(text)) intent = 'SEND_REMINDER';
  else if (/de diye|de diya|diye|diya|jama|payment|paid|chuka/.test(text)) intent = 'RECORD_PAYMENT';
  else if (/liya|le gaye|udhaar|udhar|credit|saman|saaman|bought/.test(text)) intent = 'ADD_CREDIT';
  else if (/baaki|balance|kitna/.test(text)) intent = 'QUERY_BALANCE';
  if (intent === 'LOW_CONFIDENCE') return base.customers.length ? { ...base, intent: 'QUERY_BALANCE' } : { ...base, intent };
  const dueDate = /\bkal\b|tomorrow/.test(text) ? addDays(now, 1) : /sunday|ravivar/.test(text) ? addDays(now, (7 - now.getDay()) % 7) : undefined;
  const details = { ...base, ...(amount !== undefined ? { amount } : {}), ...(dueDate ? { dueDate } : {}) };
  if (!matches.length) {
    const name = text.split(/\b(ne|ko|ka|has|took|bought|payment|balance|udhaar|credit|paid|reminder)\b/)[0]?.trim() ?? '';
    return { ...details, intent: 'UNKNOWN_CUSTOMER', action: intent, customerName: name };
  }
  if ((intent === 'ADD_CREDIT' || intent === 'RECORD_PAYMENT') && (amount === undefined || amount <= 0)) return { ...details, intent: 'MISSING_AMOUNT', action: intent };
  return { ...details, intent };
}

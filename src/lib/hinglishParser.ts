import { addDays, balance, money, type Customer, type Ledger } from './ledger';
export type Intent =
  | 'ADD_CREDIT'
  | 'RECORD_PAYMENT'
  | 'QUERY_BALANCE'
  | 'QUERY_PENDING'
  | 'QUERY_TODAY'
  | 'SEND_REMINDER'
  | 'EOD_SUMMARY'
  | 'CONFIRM'
  | 'EDIT'
  | 'CANCEL'
  | 'UNKNOWN_CUSTOMER'
  | 'MISSING_AMOUNT'
  | 'LOW_CONFIDENCE';

export type ParseResult = {
  intent: Intent;
  action?: Intent;
  pendingIntent?: Intent;
  amount?: number;
  customers: Customer[];
  customerName?: string;
  newCustomerName?: string;
  dueDate?: string;
  spokenReply?: string;
  text: string;
};

const devanagariPhrases: Record<string, string> = {
  'रमेश शर्मा': 'ramesh sharma',
  'ले गए': 'le gaye',
  'दे दिए': 'de diye',
  'दे दिया': 'de diya',
  'जमा किया': 'jama kiya',
  'जमा कर दिए': 'jama kar diye',
  'भेज दिए': 'bhej diye',
  'मिल गए': 'mil gaye',
  'वापस देगा': 'wapas dega',
  'वापस करेगा': 'wapas karega',
  'बाद में देगा': 'baad mein dega',
  'कितना हुआ': 'kitna hua',
  'कितना बाकी': 'kitna baaki',
  'देना है': 'dena hai',
  'उधार कितना': 'udhaar kitna',
  'याद दिला': 'yaad dila',
  'डेढ़ सौ': 'dedh sau',
  'पौने दो सौ': 'paune do sau',
  'ढाई सौ': 'dhai sau',
  'पाँच सौ': 'paanch sau',
  'पांच सौ': 'paanch sau',
  'डेढ़ हज़ार': 'dedh hazaar',
  'डेढ़ हजार': 'dedh hazaar',
  'ढाई हज़ार': 'dhai hazaar',
  'ढाई हजार': 'dhai hazaar',
};

const devanagariWords: Record<string, string> = {
  'शर्मा': 'sharma',
  'रमेश': 'ramesh',
  'सुरेश': 'suresh',
  'मेहता': 'mehta',
  'गुप्ता': 'gupta',
  'जी': 'ji',
  'ने': 'ne',
  'का': 'ka',
  'के': 'ke',
  'की': 'ki',
  'को': 'ko',
  'सामान': 'saman',
  'लिया': 'liya',
  'लिए': 'liya',
  'कल': 'kal',
  'आज': 'aaj',
  'देंगे': 'denge',
  'देगा': 'dega',
  'देंगी': 'dengi',
  'दिए': 'diye',
  'दिया': 'diya',
  'जमा': 'jama',
  'उधार': 'udhaar',
  'बाकी': 'baaki',
  'बैलेंस': 'balance',
  'टोटल': 'total',
  'कितना': 'kitna',
  'कितने': 'kitne',
  'हुआ': 'hua',
  'देना': 'dena',
  'पैसा': 'paisa',
  'पैसे': 'paisa',
  'हिसाब': 'hisaab',
  'बताओ': 'batao',
  'दो': 'do',
  'हाँ': 'haan',
  'हां': 'haan',
  'नहीं': 'nahi',
  'नही': 'nahi',
  'रुको': 'ruko',
  'था': 'tha',
  'किस': 'kis',
  'किसका': 'kiska',
  'किसके': 'kiske',
  'किसकी': 'kiski',
  'कौन': 'kaun',
  'सब': 'sab',
  'सबका': 'sabka',
  'सबके': 'sabke',
  'है': 'hai',
  'हैं': 'hain',
  'रुपये': 'rupees',
  'रुपए': 'rupees',
  'हजार': 'hazaar',
  'हज़ार': 'hazaar',
  'वापस': 'wapas',
  'करेगा': 'karega',
  'लौटाएगा': 'lautaega',
  'लौटाएंगे': 'lautaenge',
};

const vowels: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
};

const matras: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const consonants: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क़: 'q', ख़: 'kh', ग़: 'gh', ज़: 'z', ड़: 'd', ढ़: 'dh', फ़: 'f',
};

const nuktaConsonants: Record<string, string> = {
  क: 'q', ख: 'kh', ग: 'gh', ज: 'z', ड: 'd', ढ: 'dh', फ: 'f',
};

const VIRAMA = '्';
const NUKTA = '़';
const NASALS = new Set(['ं', 'ँ']);

/** Transliterates a single Devanagari word into Romanized Hinglish. */
export function transliterateDevanagari(word: string): string {
  const chars = Array.from(word);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? '';
    if (vowels[ch]) {
      out += vowels[ch];
      continue;
    }
    if (matras[ch]) {
      out += matras[ch];
      continue;
    }
    if (NASALS.has(ch)) {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === VIRAMA || ch === NUKTA) continue;

    if (ch === 'ज' && chars[i + 1] === VIRAMA && chars[i + 2] === 'ञ') {
      out += 'gy';
      i += 2;
      const after = chars[i + 1] ?? '';
      if (!matras[after] && after !== VIRAMA && i < chars.length - 1) out += 'a';
      continue;
    }

    let base = consonants[ch];
    if (base && chars[i + 1] === NUKTA) {
      base = nuktaConsonants[ch] ?? base;
      i += 1;
    }
    if (!base) {
      out += ch;
      continue;
    }

    out += base;
    const next = chars[i + 1] ?? '';
    if (next === VIRAMA) {
      i += 1;
      continue;
    }
    if (matras[next]) {
      out += matras[next];
      i += 1;
      continue;
    }
    if (i < chars.length - 1 && !NASALS.has(next)) {
      out += 'a';
    } else if (NASALS.has(next) && i + 1 < chars.length - 1) {
      out += 'a';
    }
  }
  return out;
}

export function normalize(input: string): string {
  let text = input.toLowerCase();
  text = text.replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)));
  for (const [native, roman] of Object.entries(devanagariPhrases).sort((a, b) => b[0].length - a[0].length)) {
    text = text.split(native).join(` ${roman} `);
  }
  text = text.replace(/[\u0900-\u097F]+/g, word => devanagariWords[word] ?? transliterateDevanagari(word));
  return text.replace(/[,₹]/g, '').replace(/[?.!।-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function stripWakeWord(input: string): string {
  return input.replace(/^\s*(?:hey\s+)?munshi\s+ji\b[\s,:-]*/i, '');
}

export function extractAmount(input: string): number | undefined {
  const text = normalize(input);
  const digits = text.match(/\b(\d+(?:\.\d{1,2})?)\b/);
  if (digits?.[1]) return Number(digits[1]);
  const phrases: [RegExp, number][] = [
    [/paune (?:do|2) sau/, 175],
    [/dedh sau/, 150],
    [/dhai sau/, 250],
    [/dedh (?:hazaar|hazar)/, 1500],
    [/dhai (?:hazaar|hazar)/, 2500],
  ];
  for (const [pattern, value] of phrases) if (pattern.test(text)) return value;
  const numbers: Record<string, number> = {
    ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4,
    paanch: 5, panch: 5, five: 5, che: 6, chhe: 6, six: 6, saat: 7, seven: 7,
    aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10, bees: 20, pachaas: 50,
  };
  const scaled = text.match(/\b(\w+)\s+(sau|hundred|hazaar|hazar|thousand)\b/);
  if (scaled?.[1] && scaled[2] && numbers[scaled[1]]) {
    return (numbers[scaled[1]] ?? 0) * (/sau|hundred/.test(scaled[2]) ? 100 : 1000);
  }
  if (/\b(?:hazaar|hazar|thousand)\b/.test(text)) return 1000;
  if (/\b(?:sau|hundred)\b/.test(text)) return 100;
  return undefined;
}

export function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min((row[j - 1] ?? 0) + 1, (previous[j] ?? 0) + 1, (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length] ?? a.length;
}

const phonetic = (text: string) => text.replace(/sh/g, 's').replace(/w/g, 'v');

export function matchCustomers(input: string, customers: Customer[]): Customer[] {
  const tokens = normalize(input).split(' ').filter(t => !['ji', 'ne', 'ko', 'ka', 'ke', 'ki'].includes(t));
  const scored = customers.map(customer => {
    const names = normalize(customer.name).split(' ').filter(n => n !== 'ji');
    const score = names.reduce(
      (sum, name) => sum + (tokens.some(t => t === name || (name.length >= 4 && t.length >= 4 && levenshtein(phonetic(t), phonetic(name)) <= 1)) ? 1 : 0),
      0,
    );
    return { customer, score };
  });
  const best = Math.max(0, ...scored.map(s => s.score));
  return best ? scored.filter(s => s.score === best).map(s => s.customer) : [];
}

const NAME_STOPWORDS = new Set([
  'kis', 'kis-kis', 'kiska', 'kiske', 'kiski', 'kaun', 'kon',
  'sab', 'sabka', 'sabke', 'aaj', 'kal', 'tomorrow', 'today',
  'paisa', 'paise', 'baaki', 'udhaar', 'udhar', 'hisaab', 'hisab',
  'total', 'pending', 'list', 'who', 'owes', 'money', 'balance', 'kitna', 'kitne',
]);

function formatName(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  while (words.length && NAME_STOPWORDS.has(words[0]!.toLowerCase())) words.shift();
  const trimmed = words.join(' ').trim();
  if (!trimmed || /^\d+$/.test(trimmed)) return '';
  const remaining = trimmed.split(/\s+/);
  if (remaining.every(w => NAME_STOPWORDS.has(w.toLowerCase()) || /^\d+$/.test(w))) return '';
  return trimmed.replace(/\b\w+\b/g, word => (word.toLowerCase() === 'ji' ? 'ji' : word.charAt(0).toUpperCase() + word.slice(1)));
}

function extractUnknownName(text: string): string {
  const postpositionMatch = text.match(/^(.*?)\s+\b(?:ne|ko|ka|ke|ki)\b/);
  const candidate = postpositionMatch?.[1]
    ?? (text.split(/\b(ne|ko|ka|ke|ki|has|took|bought|payment|balance|udhaar|udhar|credit|paid|reminder)\b/)[0] ?? '');
  const tokens = candidate.trim().split(/\s+/).filter(Boolean);
  if (tokens.some(t => ['kis', 'kis-kis', 'kiska', 'kiske', 'kiski', 'kaun', 'kon', 'sabka', 'sabke', 'who', 'pending'].includes(t.toLowerCase()))) {
    return '';
  }
  return formatName(candidate);
}

const PAYMENT_VERB_RE = /\b(?:de diye|de diya|diye|diya|jama kiya|jama kar diye|jama|bhej diye|bhej diya|mil gaye|mil gaya|payment|paid|chuka)\b/;
const FUTURE_CREDIT_RE = /\b(?:lautaega|lautayega|lautayenge|lautaenge|wapas dega|wapas karega|vapas dega|vapas karega|wapas denge|wapas karenge|baad mein dega|baad me dega|baad mein denge|dega|denge|dengi)\b/;
const CREDIT_VERB_RE = /\b(?:liya|le gaye|udhaar|udhar|credit|saman|saaman|bought)\b/;
const BALANCE_QUERY_RE = /\b(?:total|kitna|kitne|hua|baaki|balance|hisaab|hisab|udhaar kitna|dena hai|batao)\b/;
const QUERY_PENDING_RE = /\b(?:kis[\s-]*kis|kis[\s-]*k[aei]|kisk[aei]|kaun[\s-]*kaun|kon[\s-]*kon|kaun\b.*\bbaaki|kon\b.*\bbaaki|who owes|pending(?:\s+list)?|sab(?:ka|ke)?\s+baaki|sab.*baaki)\b/;

function isLedger(value: Ledger | Record<string, number>): value is Ledger {
  return 'transactions' in value && Array.isArray(value.transactions);
}

function resolveCustomerBalance(customer: Customer, balances?: Ledger | Record<string, number>): number | undefined {
  if (balances) {
    return isLedger(balances) ? balance(balances, customer.id) : balances[customer.id];
  }
  const maybe = (customer as Customer & { balance?: number }).balance;
  return typeof maybe === 'number' ? maybe : undefined;
}

function buildBalanceReply(customer: Customer, balances?: Ledger | Record<string, number>): string | undefined {
  const amt = resolveCustomerBalance(customer, balances);
  if (amt === undefined) return undefined;
  return amt > 0
    ? `${customer.name} ka total baaki ${money(amt)} hai.`
    : `${customer.name} ka koi paisa baaki nahi hai.`;
}

export function buildPendingReply(customers: Customer[], balances?: Ledger | Record<string, number>): string {
  const pending = customers
    .map(customer => ({ customer, amount: resolveCustomerBalance(customer, balances) ?? 0 }))
    .filter(item => item.amount > 0);
  if (pending.length === 0) return 'Abhi kisi ka paisa baaki nahi hai.';
  const total = pending.reduce((sum, item) => sum + item.amount, 0);
  const parts = pending.map(item => `${item.customer.name} ka ${item.amount} rupaye`);
  const summary = parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(', ')}, aur ${parts[parts.length - 1]}`;
  return `Abhi ${pending.length} ${pending.length === 1 ? 'customer' : 'customers'} ka paisa baaki hai: ${summary}. Kul ${total} rupaye baaki hai.`;
}

export function parseHinglish(
  input: string,
  customers: Customer[],
  confirming = false,
  now = new Date(),
  balances?: Ledger | Record<string, number>,
): ParseResult {
  const text = normalize(input);
  const matches = matchCustomers(text, customers);
  const base = { text, customers: matches };
  const amount = extractAmount(text);
  if (/\b(ruko|cancel|stop|rehne do)\b/.test(text)) return { ...base, intent: 'CANCEL' };
  if (confirming && /\b(nahi|nahin|edit|badlo|change|galat)\b/.test(text)) return { ...base, intent: 'EDIT', ...(amount !== undefined ? { amount } : {}) };
  if (/^(haan|han|ha|yes|confirm|sahi hai|bilkul|ok|okay)(\s|$)/.test(text)) return { ...base, intent: 'CONFIRM' };

  const hasBalances = Boolean(balances) || customers.some(c => typeof (c as Customer & { balance?: number }).balance === 'number');
  if (QUERY_PENDING_RE.test(text) || (/baaki/.test(text) && matches.length === 0 && !amount && !extractUnknownName(text))) {
    return {
      ...base,
      intent: 'QUERY_PENDING',
      ...(hasBalances ? { spokenReply: buildPendingReply(customers, balances) } : {}),
    };
  }

  if (matches.length > 0 && amount === undefined && BALANCE_QUERY_RE.test(text) && !/yaad dila|reminder|remind/.test(text)) {
    const reply = matches.length === 1 && matches[0] ? buildBalanceReply(matches[0], balances) : undefined;
    return { ...base, intent: 'QUERY_BALANCE', ...(reply ? { spokenReply: reply } : {}) };
  }

  if (/hisaab|hisab|summary|end of day/.test(text)) return { ...base, intent: 'EOD_SUMMARY' };
  if (/aaj|today/.test(text) && /kitna|credit|collected|collection/.test(text) && !/liya|diye|jama/.test(text)) return { ...base, intent: 'QUERY_TODAY' };

  let intent: Intent = 'LOW_CONFIDENCE';
  if (/yaad dila|reminder|remind/.test(text)) intent = 'SEND_REMINDER';
  else if (PAYMENT_VERB_RE.test(text)) intent = 'RECORD_PAYMENT';
  else if (CREDIT_VERB_RE.test(text) || FUTURE_CREDIT_RE.test(text)) intent = 'ADD_CREDIT';
  else if (/baaki|balance|kitna/.test(text)) intent = 'QUERY_BALANCE';
  else if (amount !== undefined && amount > 0 && /\b[a-z]+\s+(?:ke|ka|ki)\b/.test(text)) intent = 'ADD_CREDIT';

  if (intent === 'LOW_CONFIDENCE') {
    if (base.customers.length) {
      const reply = base.customers.length === 1 && base.customers[0] ? buildBalanceReply(base.customers[0], balances) : undefined;
      return { ...base, intent: 'QUERY_BALANCE', ...(reply ? { spokenReply: reply } : {}) };
    }
    return { ...base, intent };
  }
  const dueDate = /\bkal\b|tomorrow/.test(text) ? addDays(now, 1) : /sunday|ravivar/.test(text) ? addDays(now, (7 - now.getDay()) % 7) : undefined;
  const details = { ...base, ...(amount !== undefined ? { amount } : {}), ...(dueDate ? { dueDate } : {}) };
  if (!matches.length) {
    const name = extractUnknownName(text);
    if (!name) return { ...base, intent: 'LOW_CONFIDENCE' };
    return {
      ...details,
      intent: 'UNKNOWN_CUSTOMER',
      action: intent,
      pendingIntent: intent,
      customerName: name,
      newCustomerName: name,
    };
  }
  if ((intent === 'ADD_CREDIT' || intent === 'RECORD_PAYMENT') && (amount === undefined || amount <= 0)) {
    return { ...details, intent: 'MISSING_AMOUNT', action: intent };
  }
  if (intent === 'QUERY_BALANCE' && matches.length === 1 && matches[0]) {
    const reply = buildBalanceReply(matches[0], balances);
    return { ...details, intent, ...(reply ? { spokenReply: reply } : {}) };
  }
  return { ...details, intent };
}

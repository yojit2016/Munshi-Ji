import express from 'express';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

app.use(express.json({ limit: '12mb' }));

// --- API Routes ---

app.get('/api/status', (_req, res) => {
  res.json({
    aiEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: MODEL,
  });
});

app.post('/api/parse-voice', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.json({ fallbackToLocal: true, reason: 'GEMINI_API_KEY not set' });
  }

  const { audioBase64, mimeType, text, customers, activeDraft, language } = req.body ?? {};

  const customerListText = (Array.isArray(customers) ? customers : [])
    .map((c) => `${c.name} (id: ${c.id}, tag: ${c.tag}${typeof c.balance === 'number' ? `, balance: ${c.balance}` : ''})`)
    .join(', ');

  const draftContext = activeDraft
    ? `\nThere is an active draft awaiting confirmation: ${JSON.stringify(activeDraft)}. If the user says "haan/yes/confirm/sahi hai", intent should be CONFIRM. If "nahi/edit/badlo/change", intent should be EDIT. If "ruko/cancel/stop", intent should be CANCEL.`
    : '';

  const systemInstruction = `You are Munshi ji, a smart Indian shop-counter voice assistant that processes Hinglish/Hindi/regional Indian language voice commands for a credit ledger (udhaar khata) app.

TASK: Accurately transcribe and parse the given audio or text into a structured JSON command for the ledger app.

LANGUAGE CONTEXT: The user speaks ${language || 'Hinglish'} — a mix of Hindi and English commonly used in Indian shops. Expect noisy shop environments.

CUSTOMER LIST (match names phonetically, handle Devanagari, and distinguish similar names like Ramesh Sharma vs Suresh Sharma):
${customerListText || 'No customers yet.'}
${draftContext}

INDIAN NUMBER IDIOMS — always normalize these:
- "dedh sau" / "डेढ़ सौ" = 150
- "dhai sau" / "ढाई सौ" = 250
- "paune do sau" / "पौने दो सौ" = 175
- "dedh hazaar" / "डेढ़ हज़ार" = 1500
- "dhai hazaar" / "ढाई हज़ार" = 2500
- "paanch sau" / "पाँच सौ" = 500
- Standard: ek=1, do=2, teen=3, char=4, paanch=5, che=6, saat=7, aath=8, nau=9, das=10, bees=20, pachaas=50
- Multipliers: sau/hundred=×100, hazaar/hazar/thousand=×1000

INTENT TYPES:
- ADD_CREDIT: customer took goods on credit (udhaar/liya/le gaye/saman liya/bought)
- RECORD_PAYMENT: customer paid money (de diye/diya/jama/payment/paid/chuka)
- QUERY_BALANCE: check a customer's balance (baaki/balance/kitna)
- QUERY_PENDING: who owes money / pending list ("kis-kis ka paisa baaki hai", "kiska paisa baaki hai", "kiske paise baaki hain", "kaun kaun ka baaki hai", "sabka baaki batao", "pending list", "who owes money") — NEVER treat question words like kis, kiska, kiske, kaun, sabka as unknown customer names!
- QUERY_TODAY: today's summary (aaj kitna/today collection)
- SEND_REMINDER: send reminder (yaad dila/reminder/remind)
- EOD_SUMMARY: end of day summary (hisaab/summary/end of day)
- CONFIRM: confirm pending entry (haan/yes/confirm/sahi hai/bilkul/ok)
- EDIT: edit pending entry (nahi/edit/badlo/change/galat)
- CANCEL: cancel pending entry (ruko/cancel/stop/rehne do)
- LOW_CONFIDENCE: audio is mostly noise or completely unclear

RULES:
1. Phonetically match customer names against the customer list. Detect duplicates and ambiguities (e.g., Ramesh Sharma vs Suresh Sharma).
2. If multiple customers could match (e.g., both "Ramesh Sharma" and "Suresh Sharma" match "Sharma ji"), return all matching IDs in candidateIds and set customerId to null.
3. If the spoken name doesn't match any existing customer, set customerId to null and provide the heard name in newCustomerName. NEVER put question words (kis, kiska, kiske, kaun, sab, sabka) into newCustomerName.
4. For QUERY_PENDING: set customerId and newCustomerName to null, and build spokenReply in clean Romanized Hinglish summarizing all customers with balance > 0 from CUSTOMER LIST (e.g. "Abhi 2 customers ka paisa baaki hai: Mehta ji ka 1200 rupaye, aur Gupta ji ka 800 rupaye. Kul 2000 rupaye baaki hai.", or "Abhi kisi ka paisa baaki nahi hai." if none have balance > 0).
5. For DUE DATES: "kal" = tomorrow (YYYY-MM-DD), "sunday/ravivar" = next Sunday (YYYY-MM-DD), "parson" = day after tomorrow (YYYY-MM-DD). Today's date is ${new Date().toISOString().slice(0, 10)}.
6. Set confidence < 0.65 and intent = "LOW_CONFIDENCE" if the audio is mostly noise, unintelligible, or unclear.
7. Respect activeDraft for CONFIRM/EDIT/CANCEL.
8. Always write spokenReply in clean Romanized Hinglish (Latin script, no Devanagari) so browser TTS speaks it clearly.
9. Generate a whatsappPreview message for SEND_REMINDER intents.
10. The transcript field must contain the words spoken (romanized if from audio).`;

  const responseSchema = {
    type: 'object',
    properties: {
      transcript: { type: 'string', description: 'What the user said, romanized' },
      confidence: { type: 'number', description: '0.0 to 1.0 confidence in the transcription and parse' },
      intent: {
        type: 'string',
        enum: [
          'ADD_CREDIT', 'RECORD_PAYMENT', 'QUERY_BALANCE', 'QUERY_PENDING',
          'QUERY_TODAY', 'SEND_REMINDER', 'EOD_SUMMARY', 'CONFIRM', 'EDIT',
          'CANCEL', 'LOW_CONFIDENCE',
        ],
      },
      customerId: { type: 'string', nullable: true, description: 'Matched customer ID from the list, or null' },
      candidateIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'All candidate customer IDs if ambiguous match',
      },
      newCustomerName: { type: 'string', nullable: true, description: 'Heard name if no customer match found' },
      amount: { type: 'number', nullable: true, description: 'Parsed amount in rupees' },
      dueDate: { type: 'string', nullable: true, description: 'ISO date string YYYY-MM-DD if mentioned' },
      spokenReply: { type: 'string', description: 'Natural Hinglish reply for TTS' },
      whatsappPreview: { type: 'string', nullable: true, description: 'WhatsApp reminder text if intent is SEND_REMINDER' },
      engine: { type: 'string', enum: ['gemini'], description: 'Always "gemini"' },
    },
    required: ['transcript', 'confidence', 'intent', 'spokenReply', 'engine'],
  };

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const contents = [];

    if (audioBase64 && mimeType) {
      contents.push({
        role: 'user',
        parts: [
          { inlineData: { data: audioBase64, mimeType } },
          {
            text: text
              ? `The user also typed: "${text}". Prefer the audio transcription but use the text as context.`
              : 'Transcribe and parse this audio clip from an Indian shop counter.',
          },
        ],
      });
    } else if (text) {
      contents.push({
        role: 'user',
        parts: [{ text: `Parse this shop-counter command: "${text}"` }],
      });
    } else {
      return res.json({ fallbackToLocal: true, reason: 'No audio or text provided' });
    }

    const response = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema,
      },
    });

    const parsed = JSON.parse(response.text);
    parsed.engine = 'gemini';
    return res.json(parsed);
  } catch (err) {
    console.error('[parse-voice] Gemini API error:', err?.message || err);
    return res.json({ fallbackToLocal: true, reason: 'AI temporarily unavailable' });
  }
});

// --- Static file serving & SPA fallback (Node/Docker production) ---
const distPath = join(__dirname, '..', 'dist');
const distIndexPath = join(distPath, 'index.html');

if (!process.env.VERCEL && existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((_req, res) => {
    if (existsSync(distIndexPath)) {
      res.sendFile(distIndexPath);
      return;
    }
    res.status(404).send('Build output not found. Run "npm run build" first.');
  });
}

if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    console.log(`
┌─────────────────────────────────────────────┐
│  Munshi ji server listening on port ${PORT}      │
│  AI Engine: ${hasKey ? `Gemini (${MODEL})` : 'Local mode (no GEMINI_API_KEY)'}
│  ${hasKey ? 'Gemini multimodal audio active' : 'Set GEMINI_API_KEY to enable AI voice'}
└─────────────────────────────────────────────┘
`);
  });
}

export default app;

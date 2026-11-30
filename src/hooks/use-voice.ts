import { useCallback, useEffect, useRef, useState } from 'react';

type SpeechAlternative = { transcript: string; confidence?: number };
type SpeechResult = ArrayLike<SpeechAlternative> & { isFinal?: boolean };
type SpeechResultEvent = { results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};
type AudioContextConstructor = new () => AudioContext;
type SpeechWindow = Window & {
  AudioContext?: AudioContextConstructor;
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
  webkitAudioContext?: AudioContextConstructor;
};

export const VOICE_ERROR_MESSAGE = 'Live mic works best in a full Chrome/Edge tab — tap Demo or Type to test here';
export const TEST_VOICE_PHRASE = 'Mehta ji ka ₹1,200 baaki hai. Sahi hai?';
export const VOICE_PREF_KEY = 'munshi-voice-preference-v1';
export const languages: Record<string, string> = {
  Hinglish: 'hi-IN',
  Hindi: 'hi-IN',
  Marathi: 'mr-IN',
  Gujarati: 'gu-IN',
  Tamil: 'ta-IN',
  Telugu: 'te-IN',
  Kannada: 'kn-IN',
  Bengali: 'bn-IN',
  Punjabi: 'pa-IN',
};

// Keep a module-level reference to the active utterance until onend/onerror so Chrome never GCs it mid-speech.
let retainedUtterance: SpeechSynthesisUtterance | null = null;

function voiceTier(voice: SpeechSynthesisVoice): number {
  const isHiIn = /^hi[-_]IN$/i.test(voice.lang);
  const isEnIn = /^en[-_]IN$/i.test(voice.lang);
  const isEnAny = /^en[-_]/i.test(voice.lang);
  const name = voice.name;

  const isMadhur = /(मधुर|madhur)/i.test(name);
  const isPreferredHindi = /(मधुर|अर्जुन|आरव|स्वरा|madhur|arjun|aarav|swara|google\s*हिन्दी)/i.test(name);
  const isIndic = /\bindic\b/i.test(name);
  const isNaturalOrOnline = /(natural|online)/i.test(name);
  const isQuality = /(natural|online|google)/i.test(name);
  const isLegacy = /\b(david|zira|mark|heera|ravi|kalpana|hemant)\b/i.test(name);

  if (isHiIn && isMadhur) return 1;
  if (isHiIn && isPreferredHindi) return 2;
  if (isHiIn && isQuality) return 3;
  if (isEnIn && isIndic && isNaturalOrOnline) return 4;
  if (isEnIn && isQuality) return 5;
  if (isHiIn && !isLegacy) return 6;
  if (isEnIn && !isLegacy) return 7;
  if (isEnAny && isQuality) return 8;
  if (isEnAny && !isLegacy) return 9;
  if (isHiIn) return 10;
  if (isEnIn) return 11;
  if (isEnAny) return 12;
  if (!isLegacy) return 13;
  return 14;
}

function voiceSubRank(voice: SpeechSynthesisVoice): number {
  const name = voice.name;
  if (/(मधुर|madhur|prabhat|arjun)/i.test(name)) return 0;
  if (/(natural|online)/i.test(name)) return 1;
  if (/google/i.test(name)) return 2;
  return 3;
}

export function rankVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return [...voices].sort((a, b) => {
    const tierDiff = voiceTier(a) - voiceTier(b);
    if (tierDiff !== 0) return tierDiff;
    const subDiff = voiceSubRank(a) - voiceSubRank(b);
    if (subDiff !== 0) return subDiff;
    return a.name.localeCompare(b.name);
  });
}

export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  return rankVoices(voices)[0] ?? null;
}

export function voiceId(voice: SpeechSynthesisVoice): string {
  return voice.voiceURI || voice.name;
}

function formatVoiceLabel(voice: SpeechSynthesisVoice | null): string {
  return voice ? `${voice.name} (${voice.lang})` : 'Auto (Best Indian Voice)';
}

const hiInPhrases: [RegExp, string][] = [
  [/\bkoi paisa baaki nahi hai\b/gi, 'कोई पैसा बाकी नहीं है'],
  [/\bcustomers ka paisa baaki hai\b/gi, 'कस्टमर्स का पैसा बाकी है'],
  [/\bcustomer ka paisa baaki hai\b/gi, 'कस्टमर का पैसा बाकी है'],
  [/\bscreen par confirm kar dijiye\b/gi, 'स्क्रीन पर कन्फर्म कर दीजिए'],
  [/\bshor zyada hai\b/gi, 'शोर ज़्यादा है'],
  [/\bsamajh nahi aaya\b/gi, 'समझ नहीं आया'],
  [/\bjawaab nahi mila\b/gi, 'जवाब नहीं मिला'],
  [/\bramesh sharma\b/gi, 'रमेश शर्मा'],
  [/\bsuresh sharma\b/gi, 'सुरेश शर्मा'],
  [/\bmunshi ji\b/gi, 'मुंशी जी'],
  [/\bmehta ji\b/gi, 'मेहता जी'],
  [/\bgupta ji\b/gi, 'गुप्ता जी'],
  [/\bpatel ji\b/gi, 'पटेल जी'],
  [/\bsharma ji\b/gi, 'शर्मा जी'],
  [/\blikh diya\b/gi, 'लिख दिया'],
  [/\bbhej diya\b/gi, 'भेज दिया'],
  [/\bbol raha hai\b/gi, 'बोल रहा है'],
  [/\btotal baaki\b/gi, 'टोटल बाकी'],
  [/\bsahi hai\b/gi, 'सही है'],
  [/\btheek hai\b/gi, 'ठीक है'],
  [/\bbaaki hai\b/gi, 'बाकी है'],
  [/\bbaaki hain\b/gi, 'बाकी हैं'],
  [/\bkal tak\b/gi, 'कल तक'],
  [/\bnahi hai\b/gi, 'नहीं है'],
  [/\bnahi mila\b/gi, 'नहीं मिला'],
  [/\bnamaste\b/gi, 'नमस्ते'],
  [/\bmehta\b/gi, 'मेहता'],
  [/\bgupta\b/gi, 'गुप्ता'],
  [/\bramesh\b/gi, 'रमेश'],
  [/\bsuresh\b/gi, 'सुरेश'],
  [/\bsharma\b/gi, 'शर्मा'],
  [/\bpatel\b/gi, 'पटेल'],
  [/\bsonu\b/gi, 'सोनू'],
  [/\braju\b/gi, 'राजू'],
  [/\bamit\b/gi, 'अमित'],
  [/\budhaar\b/gi, 'उधार'],
  [/\bhisaab\b/gi, 'हिसाब'],
  [/\bbaaki\b/gi, 'बाकी'],
  [/\btotal\b/gi, 'टोटल'],
  [/\bpayment\b/gi, 'पेमेंट'],
  [/\breminder\b/gi, 'रिमाइंडर'],
  [/\brupaye\b/gi, 'रुपये'],
  [/\brupees\b/gi, 'रुपये'],
  [/\bpaisa\b/gi, 'पैसा'],
  [/\bpaise\b/gi, 'पैसे'],
  [/\bjama\b/gi, 'जमा'],
  [/\bnaam\b/gi, 'नाम'],
  [/\bkal\b/gi, 'कल'],
  [/\baaj\b/gi, 'आज'],
  [/\babhi\b/gi, 'अभी'],
  [/\bkul\b/gi, 'कुल'],
  [/\baur\b/gi, 'और'],
  [/\bnahi\b/gi, 'नहीं'],
  [/\bhain\b/gi, 'हैं'],
  [/\bhai\b/gi, 'है'],
  [/\bji\b/gi, 'जी'],
  [/\bka\b/gi, 'का'],
  [/\bke\b/gi, 'के'],
  [/\bki\b/gi, 'की'],
  [/\bko\b/gi, 'को'],
  [/\bne\b/gi, 'ने'],
];

/** Transforms on-screen text into a TTS-friendly string for the selected voice language without mutating UI text. */
export function prepareSpeechText(text: string, voiceLang = 'en-IN'): string {
  const isHindi = /^hi/i.test(voiceLang);
  const currencyUnit = isHindi ? 'रुपये' : 'rupees';

  let out = text
    .replace(/(?:₹|\bRs\.?)\s*(\d+(?:,\d+)*(?:\.\d+)?)/gi, (_m, num: string) => `${num.replace(/,/g, '')} ${currencyUnit}`)
    .replace(/₹/g, ` ${currencyUnit} `)
    .replace(/(?<=\d),(?=\d)/g, '')
    .replace(/\s*[—–•·|]\s*/g, ', ');

  if (isHindi) {
    for (const [pattern, devanagari] of hiInPhrases) {
      out = out.replace(pattern, devanagari);
    }
  } else {
    out = out.replace(/रुपये|रुपए/g, 'rupees');
  }

  return out
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+([,?.!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function readStoredVoicePref(): string {
  try {
    return localStorage.getItem(VOICE_PREF_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export function useVoice(
  onCommand: (text: string) => void,
  onError: (text: string) => void,
  language: string,
  onTranscript: (text: string) => void,
  onLowConfidence: (text: string) => void = () => {},
) {
  const [listening, setListening] = useState(false);
  const [always, setAlwaysState] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [noisy, setNoisy] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoiceState] = useState<string>(() => readStoredVoicePref());
  const [activeVoiceName, setActiveVoiceName] = useState('Auto (Best Indian Voice)');
  const mute = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const activeUtterance = useRef<SpeechSynthesisUtterance | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const selectedVoiceRef = useRef<string>(selectedVoice);
  selectedVoiceRef.current = selectedVoice;
  const speaking = useRef(false);
  const speechVersion = useRef(0);
  const active = useRef(false);
  const auto = useRef(false);
  const mounted = useRef(false);
  const unlocked = useRef(false);
  const audioContext = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const command = useRef(onCommand); command.current = onCommand;
  const error = useRef(onError); error.current = onError;
  const live = useRef(onTranscript); live.current = onTranscript;
  const lowConfidence = useRef(onLowConfidence); lowConfidence.current = onLowConfidence;
  const lang = useRef(language); lang.current = language;
  const startRef = useRef<() => void>(() => {});

  const clearTimer = useCallback(() => { if (timer.current) clearTimeout(timer.current); }, []);
  const clearSpeakTimer = useCallback(() => {
    if (speakTimer.current) {
      clearTimeout(speakTimer.current);
      speakTimer.current = null;
    }
  }, []);
  const clearUtterance = useCallback(() => {
    retainedUtterance = null;
    activeUtterance.current = null;
  }, []);
  const stop = useCallback(() => {
    clearTimer();
    active.current = false;
    recognition.current?.abort();
    if (mounted.current) setListening(false);
  }, [clearTimer]);

  const resolveVoice = useCallback((loaded: SpeechSynthesisVoice[], pref = selectedVoiceRef.current) => {
    if (pref && pref !== 'auto') {
      const explicit = loaded.find(v => voiceId(v) === pref);
      if (explicit) return explicit;
    }
    return pickVoice(loaded);
  }, []);

  const refreshVoices = useCallback(() => {
    if (!('speechSynthesis' in window)) return [] as SpeechSynthesisVoice[];
    const loaded = rankVoices(window.speechSynthesis.getVoices?.() ?? []);
    voicesRef.current = loaded;
    if (mounted.current) {
      setVoices(prev =>
        prev.length === loaded.length && prev.every((v, i) => voiceId(v) === voiceId(loaded[i]!))
          ? prev
          : loaded,
      );
      setActiveVoiceName(formatVoiceLabel(resolveVoice(loaded)));
    }
    return loaded;
  }, [resolveVoice]);

  const setSelectedVoice = useCallback(
    (value: string) => {
      selectedVoiceRef.current = value;
      setSelectedVoiceState(value);
      try {
        localStorage.setItem(VOICE_PREF_KEY, value);
      } catch {
        // Ignore storage restrictions
      }
      const chosen = resolveVoice(voicesRef.current, value);
      setActiveVoiceName(formatVoiceLabel(chosen));
    },
    [resolveVoice],
  );

  const unlockAudio = useCallback(() => {
    const Browser = window as SpeechWindow;
    const Context = Browser.AudioContext ?? Browser.webkitAudioContext;
    if (!audioContext.current && Context) audioContext.current = new Context();
    if (audioContext.current?.state === 'suspended') void audioContext.current.resume();
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.resume?.();
    if (unlocked.current) return;
    unlocked.current = true;
    const silence = new SpeechSynthesisUtterance(' ');
    silence.volume = 0;
    window.speechSynthesis.speak(silence);
  }, []);

  const playChime = useCallback((kind: 'listen' | 'save') => {
    if (mute.current) return;
    const Browser = window as SpeechWindow;
    const Context = Browser.AudioContext ?? Browser.webkitAudioContext;
    if (!audioContext.current && Context) audioContext.current = new Context();
    const context = audioContext.current;
    if (!context) return;
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    const frequencies = kind === 'save' ? [523.25, 659.25] : [440];
    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const startsAt = now + index * 0.09;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, startsAt);
      gain.gain.setValueAtTime(0.0001, startsAt);
      gain.gain.exponentialRampToValueAtTime(0.055, startsAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + 0.16);
      oscillator.connect(gain); gain.connect(context.destination);
      oscillator.start(startsAt); oscillator.stop(startsAt + 0.17);
    });
  }, []);

  const start = useCallback(() => {
    if (!mounted.current || speaking.current || active.current) return;
    const Browser = window as SpeechWindow;
    const Constructor = Browser.SpeechRecognition ?? Browser.webkitSpeechRecognition;
    if (!Constructor) { auto.current = false; setAlwaysState(false); error.current(VOICE_ERROR_MESSAGE); return; }
    setNoisy(false);
    const instance = new Constructor(); recognition.current = instance;
    instance.lang = languages[lang.current] ?? 'hi-IN'; instance.continuous = false; instance.interimResults = true;
    instance.onresult = event => {
      if (recognition.current !== instance || !active.current || speaking.current) return;
      const result = event.results[event.results.length - 1];
      const interim = result?.[0]?.transcript;
      if (interim && !speaking.current) live.current(interim);
      if (!result?.isFinal) return;
      const text = result[0]?.transcript;
      const confidence = result[0]?.confidence;
      if (confidence !== undefined && confidence < 0.65) {
        stop(); setNoisy(true); lowConfidence.current(text ?? ''); return;
      }
      if (text && !speaking.current) { stop(); command.current(text); }
    };
    instance.onerror = event => {
      active.current = false; setListening(false);
      if (event.error === 'aborted') return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed' || event.error === 'audio-capture' || event.error === 'network') {
        auto.current = false; setAlwaysState(false);
        error.current(VOICE_ERROR_MESSAGE);
      } else if (event.error !== 'no-speech') error.current('Couldn’t hear that. Please try again, or use Demo or Type.');
    };
    instance.onend = () => {
      if (recognition.current !== instance) return;
      active.current = false;
      if (!mounted.current) return;
      setListening(false);
      if (auto.current && !speaking.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 600); }
    };
    try { active.current = true; instance.start(); setListening(true); playChime('listen'); } catch { active.current = false; setListening(false); error.current(VOICE_ERROR_MESSAGE); }
  }, [clearTimer, playChime, stop]);
  startRef.current = start;

  const speak = useCallback(
    (text: string, onComplete?: () => void, options?: { bypassMute?: boolean }) => {
      clearSpeakTimer();
      clearUtterance();
      const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined;
      const needsCancel = Boolean(synth?.speaking || synth?.pending);
      if (needsCancel) synth?.cancel();
      const version = ++speechVersion.current;
      speaking.current = true;
      stop();
      const finish = () => {
        if (speechVersion.current !== version) return;
        clearUtterance();
        speaking.current = false;
        if (mounted.current) setIsSpeaking(false);
        onComplete?.();
        if (mounted.current && auto.current) {
          clearTimer();
          timer.current = setTimeout(() => startRef.current(), 450);
        }
      };
      if ((mute.current && !options?.bypassMute) || !synth) {
        finish();
        return;
      }
      setIsSpeaking(true);
      const loaded = refreshVoices();
      const chosenVoice = resolveVoice(loaded.length ? loaded : voicesRef.current);

      const createUtterance = (voice: SpeechSynthesisVoice | null, allowRetry: boolean) => {
        const spokenText = prepareSpeechText(text, voice?.lang ?? 'en-IN');
        const utterance = new SpeechSynthesisUtterance(spokenText);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.voice = null;
        }
        utterance.rate = 0.92;
        utterance.pitch = 1.0;
        utterance.volume = 1;
        utterance.onend = finish;
        utterance.onerror = () => {
          if (speechVersion.current !== version) return;
          if (voice && allowRetry) {
            const fallback = createUtterance(null, false);
            retainedUtterance = fallback;
            activeUtterance.current = fallback;
            if (mounted.current) setActiveVoiceName('Browser Default');
            synth.resume?.();
            synth.speak(fallback);
            return;
          }
          finish();
        };
        return utterance;
      };

      const utterance = createUtterance(chosenVoice, true);
      retainedUtterance = utterance;
      activeUtterance.current = utterance;

      synth.resume?.();
      const triggerSpeak = () => {
        if (speechVersion.current !== version) return;
        synth.speak(utterance);
      };

      // When cancelling active/pending speech, wait 80ms so Edge/Chrome voices don't drop the next utterance.
      if (needsCancel) {
        speakTimer.current = setTimeout(triggerSpeak, 80);
      } else {
        triggerSpeak();
      }
    },
    [clearSpeakTimer, clearTimer, clearUtterance, refreshVoices, resolveVoice, stop],
  );

  const testVoice = useCallback(() => {
    speak(TEST_VOICE_PHRASE, undefined, { bypassMute: true });
  }, [speak]);

  const toggleMic = useCallback(() => {
    if (active.current) { auto.current = false; setAlwaysState(false); stop(); }
    else {
      unlockAudio();
      speechVersion.current++;
      clearSpeakTimer();
      clearUtterance();
      window.speechSynthesis?.cancel();
      speaking.current = false;
      setIsSpeaking(false);
      start();
    }
  }, [clearSpeakTimer, clearUtterance, start, stop, unlockAudio]);

  const setAlways = useCallback((value: boolean) => {
    auto.current = value; setAlwaysState(value);
    if (value) { unlockAudio(); start(); } else stop();
  }, [start, stop, unlockAudio]);

  useEffect(() => {
    mounted.current = true;
    refreshVoices();
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : undefined;
    const onVoicesChanged = () => { refreshVoices(); };
    synth?.addEventListener?.('voiceschanged', onVoicesChanged);
    if (synth && !synth.addEventListener && 'onvoiceschanged' in synth) {
      synth.onvoiceschanged = onVoicesChanged;
    }
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      mounted.current = false;
      auto.current = false;
      recognition.current?.abort();
      clearTimer();
      clearSpeakTimer();
      clearUtterance();
      synth?.removeEventListener?.('voiceschanged', onVoicesChanged);
      if (synth && synth.onvoiceschanged === onVoicesChanged) synth.onvoiceschanged = null;
      synth?.cancel();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      void audioContext.current?.close();
    };
  }, [clearSpeakTimer, clearTimer, clearUtterance, refreshVoices, unlockAudio]);

  const setMuted = useCallback((value: boolean) => {
    mute.current = value; setMutedState(value);
    if (value) {
      speechVersion.current++;
      clearSpeakTimer();
      clearUtterance();
      window.speechSynthesis?.cancel();
      speaking.current = false;
      setIsSpeaking(false);
      if (auto.current && !active.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 450); }
    }
  }, [clearSpeakTimer, clearTimer, clearUtterance]);

  const clearNoisy = useCallback(() => setNoisy(false), []);
  const markNoisy = useCallback(() => setNoisy(true), []);
  return {
    listening,
    always,
    setAlways,
    toggleMic,
    speak,
    testVoice,
    activeVoiceName,
    voices,
    selectedVoice,
    setSelectedVoice,
    stop,
    muted,
    setMuted,
    isSpeaking,
    noisy,
    clearNoisy,
    markNoisy,
    playChime,
  };
}

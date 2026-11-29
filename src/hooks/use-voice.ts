import { useCallback, useEffect, useRef, useState } from 'react';
type SpeechResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: SpeechResultEvent) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; abort: () => void };
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
export const languages: Record<string, string> = { Hinglish: 'hi-IN', Hindi: 'hi-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Kannada: 'kn-IN', Bengali: 'bn-IN', Punjabi: 'pa-IN' };
export function useVoice(onCommand: (text: string) => void, onError: (text: string) => void, language: string, onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [always, setAlwaysState] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const mute = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const speaking = useRef(false);
  const speechVersion = useRef(0);
  const active = useRef(false);
  const auto = useRef(false);
  const mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const command = useRef(onCommand); command.current = onCommand;
  const error = useRef(onError); error.current = onError;
  const live = useRef(onTranscript); live.current = onTranscript;
  const lang = useRef(language); lang.current = language;
  const startRef = useRef<() => void>(() => {});
  const clearTimer = useCallback(() => { if (timer.current) clearTimeout(timer.current); }, []);
  const stop = useCallback(() => { clearTimer(); active.current = false; recognition.current?.abort(); if (mounted.current) setListening(false); }, [clearTimer]);
  const start = useCallback(() => {
    if (!mounted.current || speaking.current || active.current) return;
    const Browser = window as SpeechWindow;
    const Constructor = Browser.SpeechRecognition ?? Browser.webkitSpeechRecognition;
    if (!Constructor) { auto.current = false; setAlwaysState(false); error.current('Voice input isn’t supported here. Use the keyboard or demo phrases.'); return; }
    const instance = new Constructor(); recognition.current = instance;
    instance.lang = languages[lang.current] ?? 'hi-IN'; instance.continuous = false; instance.interimResults = true;
    instance.onresult = event => {
      if (recognition.current !== instance || !active.current || speaking.current) return;
      const result = event.results[event.results.length - 1];
      // Only final results become ledger commands; interim text never creates a draft.
      const finalResult = result as (ArrayLike<{ transcript: string }> & { isFinal?: boolean }) | undefined;
      const interim = finalResult?.[0]?.transcript;
      if (interim && !speaking.current) live.current(interim);
      if (!finalResult?.isFinal) return;
      const text = finalResult[0]?.transcript;
      if (text && !speaking.current) { stop(); command.current(text); }
    };
    instance.onerror = event => {
      active.current = false; setListening(false);
      if (event.error === 'aborted') return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed' || event.error === 'audio-capture' || event.error === 'network') {
        auto.current = false; setAlwaysState(false);
        error.current(event.error === 'network' ? 'Voice service is unavailable. Please use the keyboard or demo phrases.' : 'Microphone unavailable. Allow microphone access, or use the keyboard.');
      } else if (event.error !== 'no-speech') error.current('Couldn’t hear that. Please try again.');
    };
    instance.onend = () => {
      if (recognition.current !== instance) return;
      active.current = false;
      if (!mounted.current) return;
      setListening(false);
      if (auto.current && !speaking.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 600); }
    };
    try { active.current = true; instance.start(); setListening(true); } catch { active.current = false; setListening(false); error.current('Couldn’t start the microphone. Please try again.'); }
  }, [clearTimer, stop]);
  startRef.current = start;
  const speak = useCallback((text: string) => {
    const version = ++speechVersion.current;
    speaking.current = true; stop();
    if (mute.current) { speaking.current = false; setIsSpeaking(false); if (auto.current) timer.current = setTimeout(() => startRef.current(), 450); return; }
    setIsSpeaking(true);
    if (!('speechSynthesis' in window)) { speaking.current = false; setIsSpeaking(false); if (auto.current) timer.current = setTimeout(() => startRef.current(), 500); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => v.lang === 'hi-IN') ?? voices.find(v => v.lang === 'en-IN');
    if (preferred) utterance.voice = preferred;
    utterance.lang = preferred?.lang ?? 'hi-IN'; utterance.rate = 1.05;
    const resume = () => { if (speechVersion.current !== version) return; speaking.current = false; if (mounted.current) setIsSpeaking(false); if (mounted.current && auto.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 450); } };
    utterance.onend = resume; utterance.onerror = resume;
    window.speechSynthesis.speak(utterance);
  }, [clearTimer, stop]);
  const toggleMic = useCallback(() => {
    if (active.current) { auto.current = false; setAlwaysState(false); stop(); }
    else { speechVersion.current++; window.speechSynthesis?.cancel(); speaking.current = false; setIsSpeaking(false); start(); }
  }, [start, stop]);
  const setAlways = useCallback((value: boolean) => {
    auto.current = value; setAlwaysState(value);
    if (value) start(); else stop();
  }, [start, stop]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; auto.current = false; recognition.current?.abort(); clearTimer(); window.speechSynthesis?.cancel(); }; }, [clearTimer]);
  const setMuted = useCallback((value: boolean) => {
    mute.current = value; setMutedState(value);
    if (value) { speechVersion.current++; window.speechSynthesis?.cancel(); speaking.current = false; setIsSpeaking(false); if (auto.current && !active.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 450); } }
  }, [clearTimer]);
  return { listening, always, setAlways, toggleMic, speak, stop, muted, setMuted, isSpeaking };
}

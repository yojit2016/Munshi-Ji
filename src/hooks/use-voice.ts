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
export const languages: Record<string, string> = { Hinglish: 'hi-IN', Hindi: 'hi-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Kannada: 'kn-IN', Bengali: 'bn-IN', Punjabi: 'pa-IN' };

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
  const mute = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const speaking = useRef(false);
  const speechVersion = useRef(0);
  const active = useRef(false);
  const auto = useRef(false);
  const mounted = useRef(false);
  const unlocked = useRef(false);
  const audioContext = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const command = useRef(onCommand); command.current = onCommand;
  const error = useRef(onError); error.current = onError;
  const live = useRef(onTranscript); live.current = onTranscript;
  const lowConfidence = useRef(onLowConfidence); lowConfidence.current = onLowConfidence;
  const lang = useRef(language); lang.current = language;
  const startRef = useRef<() => void>(() => {});
  const clearTimer = useCallback(() => { if (timer.current) clearTimeout(timer.current); }, []);
  const stop = useCallback(() => { clearTimer(); active.current = false; recognition.current?.abort(); if (mounted.current) setListening(false); }, [clearTimer]);

  const unlockAudio = useCallback(() => {
    const Browser = window as SpeechWindow;
    const Context = Browser.AudioContext ?? Browser.webkitAudioContext;
    if (!audioContext.current && Context) audioContext.current = new Context();
    if (audioContext.current?.state === 'suspended') void audioContext.current.resume();
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.resume();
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

  const speak = useCallback((text: string, onComplete?: () => void) => {
    window.speechSynthesis?.cancel();
    const version = ++speechVersion.current;
    speaking.current = true; stop();
    const finish = () => {
      if (speechVersion.current !== version) return;
      speaking.current = false;
      if (mounted.current) setIsSpeaking(false);
      onComplete?.();
      if (mounted.current && auto.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 450); }
    };
    if (mute.current || !('speechSynthesis' in window)) { finish(); return; }
    setIsSpeaking(true);
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => v.lang === 'hi-IN') ?? voices.find(v => v.lang === 'en-IN');
    if (preferred) utterance.voice = preferred;
    utterance.lang = preferred?.lang ?? 'hi-IN'; utterance.rate = 1.05;
    utterance.onend = finish; utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }, [clearTimer, stop]);

  const toggleMic = useCallback(() => {
    if (active.current) { auto.current = false; setAlwaysState(false); stop(); }
    else {
      unlockAudio();
      speechVersion.current++; window.speechSynthesis?.cancel(); speaking.current = false; setIsSpeaking(false); start();
    }
  }, [start, stop, unlockAudio]);
  const setAlways = useCallback((value: boolean) => {
    auto.current = value; setAlwaysState(value);
    if (value) { unlockAudio(); start(); } else stop();
  }, [start, stop, unlockAudio]);
  useEffect(() => {
    mounted.current = true;
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      mounted.current = false; auto.current = false; recognition.current?.abort(); clearTimer(); window.speechSynthesis?.cancel();
      window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock);
      void audioContext.current?.close();
    };
  }, [clearTimer, unlockAudio]);
  const setMuted = useCallback((value: boolean) => {
    mute.current = value; setMutedState(value);
    if (value) { speechVersion.current++; window.speechSynthesis?.cancel(); speaking.current = false; setIsSpeaking(false); if (auto.current && !active.current) { clearTimer(); timer.current = setTimeout(() => startRef.current(), 450); } }
  }, [clearTimer]);
  const clearNoisy = useCallback(() => setNoisy(false), []);
  const markNoisy = useCallback(() => setNoisy(true), []);
  return { listening, always, setAlways, toggleMic, speak, stop, muted, setMuted, isSpeaking, noisy, clearNoisy, markNoisy, playChime };
}

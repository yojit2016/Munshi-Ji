import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickVoice, prepareSpeechText, rankVoices, TEST_VOICE_PHRASE, useVoice, VOICE_ERROR_MESSAGE, VOICE_PREF_KEY } from './use-voice';
class MockRecognition {
  static current: MockRecognition | null = null;
  lang = ''; continuous = false; interimResults = false;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  active = false;
  start() { this.active = true; MockRecognition.current = this; }
  abort() { this.active = false; this.onend?.(); }
  emit(text: string, isFinal: boolean, confidence = 1) {
    const result = Object.assign([{ transcript: text, confidence }], { isFinal });
    this.onresult?.({ results: [result] });
  }
}
class MockUtterance {
  constructor(public text: string) {}
  lang = ''; rate = 1; pitch = 1; volume = 1; voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); MockRecognition.current = null; });
function setup() {
  vi.stubGlobal('SpeechRecognition', MockRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), resume: vi.fn(), getVoices: () => [] });
  const onCommand = vi.fn(); const onTranscript = vi.fn(); const onLowConfidence = vi.fn(); const onError = vi.fn();
  const hook = renderHook(() => useVoice(onCommand, onError, 'Hinglish', onTranscript, onLowConfidence));
  return { ...hook, onCommand, onTranscript, onLowConfidence, onError, speak };
}
describe('voice safety', () => {
  it('Mute Voice stops spoken replies without disabling microphone input', () => {
    const { result, speak, onCommand } = setup();
    act(() => result.current.setMuted(true));
    act(() => result.current.speak('Sahi hai?'));
    expect(speak).not.toHaveBeenCalled();
    expect(result.current.isSpeaking).toBe(false);
    act(() => result.current.toggleMic());
    const recognition = MockRecognition.current; if (!recognition) throw new Error('Mic did not start');
    act(() => recognition.emit('Ramesh Sharma', true));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith('Ramesh Sharma');
  });
  it('shows speaking feedback until the spoken reply ends', () => {
    const { result, speak } = setup();
    act(() => result.current.speak('Sahi hai?'));
    expect(result.current.isSpeaking).toBe(true);
    const utterance: MockUtterance | undefined = speak.mock.calls[0]?.[0];
    if (!utterance) throw new Error('No reply');
    act(() => utterance.onend?.());
    expect(result.current.isSpeaking).toBe(false);
  });
  it('never runs interim recognition as a command', () => {
    const { result, onCommand, onTranscript } = setup();
    act(() => result.current.toggleMic());
    const recognition = MockRecognition.current; if (!recognition) throw new Error('Mic did not start');
    act(() => recognition.emit('Ramesh Sharma ne 450 ka saman liya', false));
    expect(onCommand).not.toHaveBeenCalled(); expect(onTranscript).toHaveBeenCalledWith('Ramesh Sharma ne 450 ka saman liya');
    act(() => recognition.emit('Ramesh Sharma ne 450 ka saman liya', true));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith('Ramesh Sharma ne 450 ka saman liya');
  });
  it('rejects final speech below 0.65 confidence without creating a command', () => {
    const { result, onCommand, onLowConfidence } = setup();
    act(() => result.current.toggleMic());
    const recognition = MockRecognition.current; if (!recognition) throw new Error('Mic did not start');
    act(() => recognition.emit('garbled entry', true, 0.64));
    expect(onLowConfidence).toHaveBeenCalledExactlyOnceWith('garbled entry');
    expect(onCommand).not.toHaveBeenCalled(); expect(result.current.noisy).toBe(true);
  });
  it('offers Demo or Type after a network speech-service error', () => {
    const { result, onError } = setup();
    act(() => result.current.toggleMic());
    const recognition = MockRecognition.current; if (!recognition) throw new Error('Mic did not start');
    act(() => recognition.onerror?.({ error: 'network' }));
    expect(onError).toHaveBeenCalledExactlyOnceWith(VOICE_ERROR_MESSAGE); expect(result.current.always).toBe(false);
  });
  it('stops recognition during TTS and resumes always-listen only after the reply', () => {
    vi.useFakeTimers();
    const { result, speak, onCommand } = setup();
    act(() => result.current.setAlways(true));
    const recognition = MockRecognition.current; if (!recognition) throw new Error('Mic did not start');
    expect(recognition.active).toBe(true);
    act(() => result.current.speak('Sahi hai?'));
    expect(recognition.active).toBe(false);
    act(() => recognition.emit('Haan', true));
    expect(onCommand).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    expect(MockRecognition.current?.active).toBe(false);
    const utterance: MockUtterance | undefined = speak.mock.calls.at(-1)?.[0];
    if (!utterance) throw new Error('No spoken reply');
    expect(utterance.rate).toBe(0.92);
    expect(utterance.pitch).toBe(1.0);
    act(() => { utterance.onend?.(); vi.advanceTimersByTime(500); });
    expect(MockRecognition.current?.active).toBe(true);
  });
  it('ranks Hindi/Indian neural voices (including Devanagari names) above legacy voices and converts hi-IN text to Devanagari', () => {
    const david = { name: 'Microsoft David - English (United States)', lang: 'en-US', voiceURI: 'david' } as SpeechSynthesisVoice;
    const heera = { name: 'Microsoft Heera - English (India)', lang: 'en-IN', voiceURI: 'heera' } as SpeechSynthesisVoice;
    const enUSGoogle = { name: 'Google US English', lang: 'en-US', voiceURI: 'us' } as SpeechSynthesisVoice;
    const enInIndic = { name: 'Microsoft Prabhat Indic Online (Natural)', lang: 'en-IN', voiceURI: 'prabhat-indic' } as SpeechSynthesisVoice;
    const swara = { name: 'Microsoft स्वरा Online (Natural)', lang: 'hi-IN', voiceURI: 'swara' } as SpeechSynthesisVoice;
    const madhur = { name: 'Microsoft मधुर Online (Natural)', lang: 'hi-IN', voiceURI: 'madhur' } as SpeechSynthesisVoice;

    expect(rankVoices([david, heera, enUSGoogle, enInIndic, swara, madhur])).toEqual([
      madhur,
      swara,
      enInIndic,
      enUSGoogle,
      heera,
      david,
    ]);
    expect(pickVoice([david, heera, enUSGoogle, enInIndic])).toBe(enInIndic);
    expect(pickVoice([david, heera])).toBe(heera);

    expect(prepareSpeechText('Mehta ji — ₹1,200 | Rs. 500 • udhaar', 'en-IN')).toBe(
      'Mehta ji, 1200 rupees, 500 rupees, udhaar',
    );
    expect(prepareSpeechText('Mehta ji ka ₹1,200 baaki hai. Sahi hai?', 'hi-IN')).toBe(
      'मेहता जी का 1200 रुपये बाकी है. सही है?',
    );
    expect(prepareSpeechText('Namaste Munshi ji, Ramesh Sharma aur Sonu ka kul ₹1,200 udhaar likh diya.', 'hi-IN')).toBe(
      'नमस्ते मुंशी जी, रमेश शर्मा और सोनू का कुल 1200 रुपये उधार लिख दिया.',
    );
    expect(prepareSpeechText('Shor zyada hai, samajh nahi aaya.', 'hi-IN')).toBe(
      'शोर ज़्यादा है, समझ नहीं आया.',
    );
  });
  it('only cancels and waits 80ms when speaking/pending, resolves voices fresh inside speak(), and retries on error', () => {
    vi.useFakeTimers();
    localStorage.clear();
    const heera = { name: 'Microsoft Heera - English (India)', lang: 'en-IN', voiceURI: 'heera' } as SpeechSynthesisVoice;
    const enInIndic = { name: 'Microsoft Neerja Indic Online (Natural)', lang: 'en-IN', voiceURI: 'neerja-indic' } as SpeechSynthesisVoice;
    const madhur = { name: 'Microsoft Madhur Online (Natural)', lang: 'hi-IN', voiceURI: 'madhur' } as SpeechSynthesisVoice;

    const speak = vi.fn();
    const cancel = vi.fn();
    const resume = vi.fn();
    let voices: SpeechSynthesisVoice[] = [];
    const synthMock = {
      speaking: false,
      pending: false,
      speak,
      cancel,
      resume,
      getVoices: () => voices,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('SpeechRecognition', MockRecognition);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    vi.stubGlobal('speechSynthesis', synthMock);

    const hook = renderHook(() => useVoice(vi.fn(), vi.fn(), 'Hinglish', vi.fn(), vi.fn()));
    // Simulate Edge async voice loading arriving without relying on mount-time voices
    voices = [heera, enInIndic, madhur];

    // When idle (speaking=false, pending=false), should NOT call cancel() and should speak immediately
    act(() => hook.result.current.testVoice());
    expect(cancel).not.toHaveBeenCalled();
    expect(resume).toHaveBeenCalled();
    expect(speak).toHaveBeenCalledTimes(1);

    const first = speak.mock.calls[0]?.[0] as MockUtterance;
    expect(first.text).toBe('मेहता जी का 1200 रुपये बाकी है. सही है?');
    expect(first.voice).toBe(madhur);
    expect(first.lang).toBe('hi-IN');
    expect(first.rate).toBe(0.92);
    expect(first.pitch).toBe(1.0);
    expect(first.volume).toBe(1);
    expect(hook.result.current.activeVoiceName).toContain('Microsoft Madhur');

    // Simulate chosen voice failing -> should retry once with voice = null
    act(() => first.onerror?.());
    expect(speak).toHaveBeenCalledTimes(2);
    const retry = speak.mock.calls[1]?.[0] as MockUtterance;
    expect(retry.voice).toBeNull();
    expect(retry.volume).toBe(1);
    act(() => retry.onend?.());
    expect(hook.result.current.isSpeaking).toBe(false);

    // When active speech is playing (speaking=true), should call cancel() and wait 80ms before speaking
    synthMock.speaking = true;
    act(() => hook.result.current.setSelectedVoice('neerja-indic'));
    expect(localStorage.getItem(VOICE_PREF_KEY)).toBe('neerja-indic');
    act(() => hook.result.current.testVoice());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(79));
    expect(speak).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(1));
    expect(speak).toHaveBeenCalledTimes(3);

    const third = speak.mock.calls[2]?.[0] as MockUtterance;
    expect(third.voice).toBe(enInIndic);
    expect(third.lang).toBe('en-IN');
    expect(third.text).toBe('Mehta ji ka 1200 rupees baaki hai. Sahi hai?');
    localStorage.clear();
  });
});

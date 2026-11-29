import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVoice } from './use-voice';
class MockRecognition {
  static current: MockRecognition | null = null;
  lang = ''; continuous = false; interimResults = false;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  active = false;
  start() { this.active = true; MockRecognition.current = this; }
  abort() { this.active = false; this.onend?.(); }
  emit(text: string, isFinal: boolean) {
    const result = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ results: [result] });
  }
}
class MockUtterance {
  constructor(public text: string) {}
  lang = ''; rate = 1; voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); MockRecognition.current = null; });
function setup() {
  vi.stubGlobal('SpeechRecognition', MockRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), getVoices: () => [] });
  const onCommand = vi.fn(); const onTranscript = vi.fn();
  const hook = renderHook(() => useVoice(onCommand, vi.fn(), 'Hinglish', onTranscript));
  return { ...hook, onCommand, onTranscript, speak };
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
    const utterance: MockUtterance | undefined = speak.mock.calls[0]?.[0];
    if (!utterance) throw new Error('No spoken reply');
    expect(utterance.rate).toBe(1.05);
    act(() => { utterance.onend?.(); vi.advanceTimersByTime(500); });
    expect(MockRecognition.current?.active).toBe(true);
  });
});

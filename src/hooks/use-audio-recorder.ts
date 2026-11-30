import { useCallback, useRef, useState } from 'react';

export type AudioRecording = {
  base64: string;
  mimeType: string;
  durationMs: number;
};

const MAX_DURATION_MS = 6000;
const SILENCE_THRESHOLD = 0.01;
const SILENCE_DURATION_MS = 1500;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio'));
    reader.readAsDataURL(blob);
  });
}

export function useAudioRecorder() {
  const [recording, setRecording] = useState(false);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioContext = useRef<AudioContext | null>(null);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTime = useRef(0);

  const cleanupAudio = useCallback(() => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    if (maxTimer.current) clearTimeout(maxTimer.current);
    silenceTimer.current = null;
    maxTimer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (audioContext.current) {
      void audioContext.current.close().catch(() => {});
      audioContext.current = null;
    }
  }, []);

  const stop = useCallback((): void => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    if (maxTimer.current) clearTimeout(maxTimer.current);
    silenceTimer.current = null;
    maxTimer.current = null;
    if (mediaRecorder.current?.state === 'recording') {
      mediaRecorder.current.stop();
    } else {
      cleanupAudio();
      setRecording(false);
    }
  }, [cleanupAudio]);

  const start = useCallback(
    (): Promise<AudioRecording> =>
      new Promise((resolve, reject) => {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          reject(new Error('Audio recording not supported in this browser'));
          return;
        }

        void navigator.mediaDevices
          .getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              channelCount: 1,
              sampleRate: 16000,
            },
          })
          .then((mediaStream) => {
            stream.current = mediaStream;

            const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
              ? 'audio/webm;codecs=opus'
              : MediaRecorder.isTypeSupported('audio/webm')
                ? 'audio/webm'
                : MediaRecorder.isTypeSupported('audio/mp4')
                  ? 'audio/mp4'
                  : '';

            const recorder = mimeType
              ? new MediaRecorder(mediaStream, { mimeType })
              : new MediaRecorder(mediaStream);
            mediaRecorder.current = recorder;
            const resolvedMime = (mimeType || recorder.mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
            const chunks: Blob[] = [];

            recorder.ondataavailable = (e) => {
              if (e.data.size > 0) chunks.push(e.data);
            };

            recorder.onstop = async () => {
              cleanupAudio();
              try {
                const blob = new Blob(chunks, { type: resolvedMime });
                const base64 = await blobToBase64(blob);
                setRecording(false);
                resolve({
                  base64,
                  mimeType: resolvedMime,
                  durationMs: Date.now() - startTime.current,
                });
              } catch (err) {
                setRecording(false);
                reject(err);
              }
            };

            recorder.onerror = () => {
              cleanupAudio();
              setRecording(false);
              reject(new Error('Recording failed'));
            };

            // Silence detection via Web Audio API
            try {
              const ctx = new AudioContext();
              audioContext.current = ctx;
              const source = ctx.createMediaStreamSource(mediaStream);
              const analyserNode = ctx.createAnalyser();
              analyserNode.fftSize = 512;
              source.connect(analyserNode);

              const dataArray = new Float32Array(analyserNode.frequencyBinCount);
              let silentSince: number | null = null;

              const checkSilence = () => {
                if (mediaRecorder.current?.state !== 'recording') return;
                analyserNode.getFloatTimeDomainData(dataArray);
                const rms = Math.sqrt(dataArray.reduce((sum, v) => sum + v * v, 0) / dataArray.length);

                if (rms < SILENCE_THRESHOLD) {
                  if (silentSince === null) silentSince = Date.now();
                  else if (Date.now() - silentSince > SILENCE_DURATION_MS) {
                    stop();
                    return;
                  }
                } else {
                  silentSince = null;
                }
                silenceTimer.current = setTimeout(checkSilence, 150);
              };
              silenceTimer.current = setTimeout(checkSilence, 800);
            } catch {
              // Silence detection is best-effort
            }

            startTime.current = Date.now();
            recorder.start(250);
            setRecording(true);
            maxTimer.current = setTimeout(() => stop(), MAX_DURATION_MS);
          })
          .catch((err) => {
            cleanupAudio();
            setRecording(false);
            reject(err);
          });
      }),
    [cleanupAudio, stop],
  );

  return { recording, start, stop };
}

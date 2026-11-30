import { useCallback, useEffect, useRef, useState } from 'react';

export type EngineStatus = {
  aiEnabled: boolean;
  model: string;
};

export type VoiceEngineMode = 'auto' | 'local';

export type AiParseResult = {
  fallbackToLocal?: boolean;
  reason?: string;
  transcript?: string;
  confidence?: number;
  intent?: string;
  customerId?: string | null;
  candidateIds?: string[];
  newCustomerName?: string | null;
  amount?: number | null;
  dueDate?: string | null;
  spokenReply?: string;
  whatsappPreview?: string | null;
  engine?: string;
};

export function useAiEngine() {
  const [status, setStatus] = useState<EngineStatus>({ aiEnabled: false, model: '' });
  const [mode, setMode] = useState<VoiceEngineMode>('auto');
  const [loading, setLoading] = useState(true);
  const fetched = useRef(false);

  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    if (typeof fetch !== 'function') {
      setLoading(false);
      return;
    }
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Status unavailable'))))
      .then((data) => {
        if (data && typeof data.aiEnabled === 'boolean') {
          setStatus({ aiEnabled: data.aiEnabled, model: String(data.model ?? '') });
        }
      })
      .catch(() => setStatus({ aiEnabled: false, model: '' }))
      .finally(() => setLoading(false));
  }, []);

  const shouldUseAi = status.aiEnabled && mode === 'auto';

  const parseVoice = useCallback(
    async (payload: {
      audioBase64?: string;
      mimeType?: string;
      text?: string;
      customers: unknown[];
      activeDraft: unknown;
      language: string;
    }): Promise<AiParseResult> => {
      try {
        const response = await fetch('/api/parse-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!response.ok) return { fallbackToLocal: true, reason: `HTTP ${response.status}` };
        return await response.json();
      } catch {
        return { fallbackToLocal: true, reason: 'Network error' };
      }
    },
    [],
  );

  return { status, mode, setMode, loading, shouldUseAi, parseVoice };
}

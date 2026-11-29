import { AudioLines, Mic, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function VoiceWave({ active = false }: { active?: boolean }) {
  return <svg className={`voice-wave ${active ? 'is-active' : ''}`} viewBox="0 0 440 200" fill="none" aria-hidden="true">
    <path d="M0 100C42 100 41 100 63 100C85 100 81 91 99 91C119 91 106 118 125 118C149 118 130 54 155 54C180 54 159 160 183 160C207 160 184 24 210 24C237 24 214 177 239 177C265 177 242 57 268 57C291 57 275 130 296 130C319 130 302 86 325 86C347 86 338 100 360 100H440" />
    <path d="M0 105H58C82 105 84 110 100 110C122 110 106 76 128 76C151 76 132 145 158 145C183 145 162 35 187 35C212 35 188 174 214 174C240 174 218 20 243 20C268 20 246 140 271 140C296 140 280 73 303 73C324 73 311 117 332 117C351 117 346 105 369 105H440" />
    <path d="M0 96H62C84 96 82 83 100 83C120 83 107 127 129 127C152 127 133 65 156 65C182 65 157 173 183 173C210 173 187 12 212 12C236 12 216 160 241 160C267 160 246 47 270 47C293 47 277 140 300 140C322 140 310 92 331 92C352 92 342 96 368 96H440" />
    <path d="M0 101H59C81 101 79 115 98 115C121 115 108 67 130 67C152 67 132 157 157 157C183 157 160 48 185 48C210 48 187 187 212 187C237 187 216 37 242 37C267 37 247 152 272 152C294 152 276 62 299 62C321 62 306 111 329 111C350 111 344 101 367 101H440" />
    <path d="M0 99H62C80 99 84 97 102 97C120 97 108 112 127 112C149 112 137 85 157 85C179 85 163 130 184 130C206 130 191 64 212 64C234 64 221 144 242 144C264 144 250 78 270 78C292 78 280 116 301 116C320 116 314 98 333 98C352 98 352 99 369 99H440" />
  </svg>;
}
export function VoiceTrigger({ listening, speaking, busy, onClick, large = false, noisy = false }: { listening: boolean; speaking: boolean; busy: boolean; onClick: () => void; large?: boolean; noisy?: boolean }) {
  return <div className={`voice-trigger-wrap ${large ? 'large' : ''} ${listening ? 'listening' : ''} ${speaking ? 'speaking' : ''} ${noisy ? 'uncertain' : ''}`}>
    <span className="voice-ring ring-one" /><span className="voice-ring ring-two" />
    <Button variant="mic" className="voice-trigger" onClick={onClick} disabled={busy} aria-label={listening ? 'Stop listening' : 'Start listening'} title={listening ? 'Stop listening' : 'Start listening'}>{listening ? <Square fill="currentColor" /> : speaking ? <AudioLines /> : <Mic strokeWidth={1.7} />}</Button>
  </div>;
}

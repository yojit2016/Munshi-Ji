import { ArrowUpRight, Check, Headphones, Languages, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { languages } from '@/hooks/use-voice';
import type { ReactNode } from 'react';

export function IconControl({ label, children, onClick, station = false, expanded }: { label: string; children: ReactNode; onClick: () => void; station?: boolean; expanded?: boolean }) {
  return <Tooltip><TooltipTrigger asChild><Button variant={station ? 'station' : 'counter'} aria-label={label} {...(expanded !== undefined ? { 'aria-expanded': expanded } : {})} onClick={onClick}>{children}</Button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;
}
export function SettingsDialog({ open, onOpenChange, language, onLanguage, always, onAlways, muted, onMuted, onReset }: { open: boolean; onOpenChange: (v: boolean) => void; language: string; onLanguage: (v: string) => void; always: boolean; onAlways: (v: boolean) => void; muted: boolean; onMuted: (v: boolean) => void; onReset: () => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><span className="dialog-eyebrow">Make it yours</span><DialogTitle>Apne andaaz mein.</DialogTitle><DialogDescription>Your voice, your khata.</DialogDescription></DialogHeader>
    <div className="settings-list"><div className="setting-row"><div className="setting-label"><Languages /><div><strong>Voice language</strong><span>{language}</span></div></div><Select value={language} onValueChange={onLanguage}><SelectTrigger className="settings-select" aria-label="Voice language"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(languages).map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select></div>
    <div className="setting-row"><div className="setting-label"><Headphones /><div><strong>Always Listen</strong><span>A conversation, without extra taps</span></div></div><Switch checked={always} onCheckedChange={onAlways} aria-label="Always Listen" /></div>
    <div className="setting-row"><div className="setting-label">{muted ? <VolumeX /> : <Volume2 />}<div><strong>Mute Voice</strong><span>{muted ? 'Spoken replies are off' : 'Spoken replies are on'}</span></div></div><Switch checked={muted} onCheckedChange={onMuted} aria-label="Mute Voice" /></div></div>
    <Button variant="ghost" className="reset-setting" onClick={onReset}><RotateCcw />Reset Demo<ArrowUpRight className="ml-auto" /></Button>
    <Button variant="ledger" onClick={() => onOpenChange(false)}><Check />Done</Button>
  </DialogContent></Dialog>;
}
export function DemoDialog({ open, onOpenChange, utterances, onCommand, busy }: { open: boolean; onOpenChange: (v: boolean) => void; utterances: string[]; onCommand: (s: string) => void; busy: boolean }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="demo-dialog"><DialogHeader><span className="dialog-eyebrow"><Sparkles size={14} />A little test drive</span><DialogTitle>Ek baar bol ke dekho.</DialogTitle><DialogDescription>Demo Utterances</DialogDescription></DialogHeader><div className="demo-list">{utterances.map((text, i) => <Button key={text} variant="ghost" className="demo-phrase" disabled={busy} onClick={() => { onOpenChange(false); onCommand(text); }} aria-label={`${String(i + 1).padStart(2, '0')} ${text}`}><span className="demo-number">{String(i + 1).padStart(2, '0')}</span><span>{text}</span><ArrowUpRight /></Button>)}</div></DialogContent></Dialog>;
}

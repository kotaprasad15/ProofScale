// Ratecap adapter: keep the BoardUI export contract and use the requested WaveDots.
import { WaveDots } from '../../../../../ui/WaveDots';
export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export interface SpinnerProps { size?: SpinnerSize; track?: boolean; className?: string; 'aria-label'?: string; 'aria-hidden'?: boolean | 'true' | 'false'; }
export function SpinnerGlyph({ className }: SpinnerProps) { return <span aria-hidden className={className}><WaveDots /></span>; }
export function Spinner({ className, 'aria-label': label = 'Loading', 'aria-hidden': hidden }: SpinnerProps) { return <span className={className} aria-hidden={hidden}><WaveDots label={label}/></span>; }

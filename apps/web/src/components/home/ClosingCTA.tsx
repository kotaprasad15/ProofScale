import { ArrowUpRight } from 'lucide-react';
import { DitherBackground } from '../background/DitherBackground';
import { Button3D } from '../ui/Button3D';
export function ClosingCTA({ onStart }: { onStart: () => void }) {
  return <section data-section="Get started" className="closing-cta"><DitherBackground dim /><div className="container-shell closing-content"><div><span className="eyebrow">Your next release deserves evidence</span><h2>Ready is a result.<br /><span>Go measure it.</span></h2></div><div><Button3D onClick={onStart}>Run a readiness check <ArrowUpRight size={17}/></Button3D><p>Start with an authorized target.<br />Keep every request within bounds.</p></div></div></section>;
}

import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';

const STAGES = [
  'Kutubxona tayyorlanmoqda',
  'Sahifalar ochilmoqda',
  'Ustaxonangiz tayyorlanmoqda'
];

/**
 * Full-screen launch screen. Shown while the library state loads, then fades
 * away. Purely decorative, so the stage text is polite live status only.
 */
export function BootScreen({ leaving }: { leaving: boolean }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setStage((value) => (value + 1) % STAGES.length), 650);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className={`boot-screen ${leaving ? 'boot-leaving' : ''}`} role="status" aria-live="polite">
      <div className="boot-aurora" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <div className="boot-grid" aria-hidden />

      <div className="boot-inner">
        <div className="boot-mark">
          <span className="boot-ring boot-ring-1" aria-hidden />
          <span className="boot-ring boot-ring-2" aria-hidden />
          <span className="boot-glow" aria-hidden />
          <BrandMark size={92} animated />
        </div>
        <p className="boot-eyebrow">Yozish studiyasi &amp; tinch o&apos;qish xonasi</p>
        <h1 className="boot-title">My Studio</h1>
        <p className="boot-sub">Har bir so&apos;z o&apos;z sahifasini topadi.</p>

        <div className="boot-progress" aria-hidden>
          <span />
        </div>
        <p className="boot-stage" key={stage}>
          {STAGES[stage]}
          <span className="boot-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </p>
      </div>

      <p className="boot-foot">Lokal · Xususiy · Sokin</p>
    </div>
  );
}

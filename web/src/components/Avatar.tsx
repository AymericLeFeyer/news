// La tête d'un agent du QG, comme dans le QG : son personnage (couleur et tenue lues dans l'équipe du QG).
// Agent inconnu ou QG injoignable : son initiale dans une pastille.
import { useId } from 'react';
import type { TeamAgent } from '@shared/types';
import { CharacterArt } from './CharacterArt';

export function Avatar({ agent, name, size = 36 }: { agent?: TeamAgent; name: string; size?: number }) {
  const uid = useId().replace(/:/g, '');
  if (!agent) {
    return (
      <span className="grid shrink-0 place-items-center rounded-full bg-hud/15 font-mono text-xs text-hud" style={{ width: size, height: size }} aria-hidden>
        {name.replace(/^(le|la|l’|l')\s*/i, '').charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="inline-block shrink-0" style={{ width: size, height: size * 1.1 }} role="img" aria-label={agent.name}>
      <svg viewBox="0 0 100 110" width={size} height={size * 1.1} className="overflow-visible">
        <CharacterArt color={agent.color} look={agent.look} mood="idle" uid={uid} />
      </svg>
    </span>
  );
}

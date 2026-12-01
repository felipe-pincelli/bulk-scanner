import { useMemo, useState } from 'react';
import type { GameProvider, PriceInfo, Printing } from '../core/games/types';
import { formatBrl, type SessionEntry } from '../core/session/session';
import { CardThumb } from './CardThumb';

/**
 * Janela para corrigir uma carta escaneada: escolher outra versão (impressão) ou
 * excluir, se o app identificou a carta errada.
 */
export function VersionPicker({
  game,
  entry,
  price,
  onPick,
  onDelete,
  onClose,
}: {
  game: GameProvider;
  entry: SessionEntry;
  price: PriceInfo | undefined;
  onPick: (p: Printing) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const printings = price?.printings ?? (entry.printing ? [entry.printing] : []);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return printings;
    return printings.filter(
      (p) => p.setName.toLowerCase().includes(q) || p.set.toLowerCase().includes(q) || p.number.toLowerCase().includes(q),
    );
  }, [printings, query]);
  const current = entry.printing;
  const isCurrent = (p: Printing) => !!current && p.set === current.set && p.number === current.number;
  const label = (p: Printing) => {
    const parts = [formatBrl(p.usd ?? p.usdEtched ?? p.usdFoil, entry.usdBrl)];
    if (p.usdFoil !== null && p.usd !== null) parts.push(`${game.finishLabels.foil} ${formatBrl(p.usdFoil, entry.usdBrl)}`);
    return parts.join(' · ');
  };

  return (
    <div className="summary" role="dialog" aria-label={`Corrigir ${entry.cardName}`} onClick={onClose}>
      <div className="summary-inner picker" onClick={(ev) => ev.stopPropagation()}>
        <header className="picker-head">
          <CardThumb url={game.imageUrl(current ?? printings.find((p) => p.set === entry.set) ?? printings[0] ?? null, entry.cardName)} alt={entry.cardName} size="lg" />
          <div>
            <h2>{entry.cardName}</h2>
            {entry.printedName && <p className="muted">lido como: {entry.printedName}</p>}
            <p className="muted">
              {current ? `${current.setName} (${current.set.toUpperCase()}) · nº ${current.number}` : 'Versão não identificada'}
            </p>
            <button className="danger" onClick={onDelete}>
              Excluir esta carta
            </button>
          </div>
        </header>

        {printings.length > 1 ? (
          <>
            <p className="muted small">Toque na versão certa ({printings.length} versões):</p>
            {printings.length > 8 && (
              <input
                className="picker-search"
                type="search"
                placeholder="Buscar coleção ou número…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            <ul className="versions">
              {shown.map((p) => (
                <li key={`${p.set}|${p.number}`}>
                  <button className={`version ${isCurrent(p) ? 'on' : ''}`} onClick={() => onPick(p)}>
                    <CardThumb url={game.imageUrl(p, entry.cardName)} alt={`${p.setName} ${p.number}`} size="sm" />
                    <span className="version-text">
                      <b>{p.setName}</b>
                      <span className="muted small">
                        {p.set.toUpperCase().replace(/-\d+$/, '')} · nº {p.number}
                      </span>
                      <span className="small">{label(p)}</span>
                    </span>
                    {isCurrent(p) && <span className="badge check">atual</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted small">Esta carta tem uma versão só.</p>
        )}
        <div className="summary-actions">
          <button className="primary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

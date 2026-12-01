import { useEffect, useRef, useState } from 'react';

/**
 * Fila para imagens que passam pela API do Scryfall: no máximo ~8 por segundo
 * (o limite deles é 10/s). Imagens já vistas vêm do cache do aparelho.
 */
const SPACING_MS = 125;
let nextSlot = 0;
function whenAllowed(url: string, run: () => void): () => void {
  if (!url.includes('api.scryfall.com')) {
    run();
    return () => {};
  }
  const now = performance.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + SPACING_MS;
  const t = window.setTimeout(run, at - now);
  return () => window.clearTimeout(t);
}

/** Miniatura de carta: carrega só quando aparece na tela; cartão vazio se falhar. */
export function CardThumb({ url, alt, size = 'md' }: { url: string | null; alt: string; size?: 'sm' | 'md' | 'lg' }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSrc(null);
    setFailed(false);
    const el = holder.current;
    if (!url || !el) return;
    let cancel = () => {};
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      cancel = whenAllowed(url, () => setSrc(url));
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancel();
    };
  }, [url]);

  if (!url || failed) return <div className={`thumb thumb-${size} thumb-empty`} role="img" aria-label={alt} />;
  if (!src) return <div ref={holder} className={`thumb thumb-${size}`} role="img" aria-label={alt} />;
  return (
    <img
      className={`thumb thumb-${size}`}
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

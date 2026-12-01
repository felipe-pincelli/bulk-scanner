/**
 * Índice de One Piece Card Game a partir do TCGCSV (cópia diária do TCGplayer).
 *
 * No One Piece, as versões alternativas (Parallel/Alternate Art, Manga, SP…) têm
 * o MESMO código da carta comum ("OP11-041") e são produtos separados no
 * TCGplayer. Aqui elas viram UMA impressão com três preços:
 *   normal (campo usd) · parallel/alt art (campo foil) · especial (campo etched)
 * e o usuário marca qual é no resumo (ou por lote), como o foil no Magic.
 *
 * Para testar sem internet: --onepiece-fixture arquivo.json (mesmo formato do Pokémon).
 */
import { readFileSync } from 'node:fs';
import { IndexBuilder } from './lib/indexBuilder';
import { findCategoryId, priceValue, productNumber, tcgGroups, type Price } from './lib/tcgcsv';

type Variant = 'base' | 'parallel' | 'special';

/** Parênteses que são marcação do TCGplayer (versão/numeração), e não parte do nome. */
const NUMBERING = /^\s*(\d+|[A-Z]{1,4}\d{0,3}-\d{2,3}[a-z]?)\s*$/i; // "(060)", "(OP17-119)"
const PARALLEL = /parallel|alternate art|alt[ .-]?art/i;
/** Premiação/eventos: marcação mesmo colada no nome ("Issho(Winner)"). */
const EVENT = /winner|participant|judge|champion|finalist|\bpack\b|promo|prize|red bull|top \d+|\bvol\b|event|store|tournament/i;

/**
 * Parêntese que faz parte do NOME impresso (e não é marcação de versão):
 * colado na palavra ("Kurei(Bentham)"), com ponto ("(Daz.Bonez)") ou com
 * reticências/exclamações ("(...That Terrifies the Children Most!!!)").
 * O resto ("(Manga)", "(Heroine Leader)", "(Kentaro Yabuki)") é versão.
 */
function isPartOfName(full: string, index: number, inner: string): boolean {
  if (NUMBERING.test(inner) || PARALLEL.test(inner) || EVENT.test(inner)) return false;
  const attached = index > 0 && full[index - 1] !== ' ';
  // Ponto colado entre letras ("Daz.Bonez") é nome; "Vol. 1" é marcação.
  return attached || /[A-Za-z]\.[A-Za-z]/.test(inner) || /!!|\.\.\./.test(inner);
}

/** Marcações de versão do nome do produto (sem as que fazem parte do nome). */
function marksOf(name: string): string[] {
  const out: string[] = [];
  for (const m of name.matchAll(/\(([^)]*)\)|\[([^\]]*)\]/g)) {
    const inner = m[1] ?? m[2];
    if (m[1] !== undefined && isPartOfName(name, m.index!, inner)) continue;
    if (!NUMBERING.test(inner)) out.push(inner);
  }
  return out;
}

/** Classifica o produto: comum, parallel/alt art, ou outra versão especial. */
export function variantOf(name: string): Variant {
  const marks = marksOf(name);
  if (marks.some((m) => PARALLEL.test(m))) return 'parallel';
  return marks.length ? 'special' : 'base';
}

/**
 * Nome impresso na carta. Tira as marcações de versão do TCGplayer; parênteses
 * que fazem parte do nome ficam: "Mr.1 (Daz.Bonez)", "Mr.2.Bon.Kurei(Bentham)".
 */
export function cleanOnePieceName(name: string): string {
  return name
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*\(([^)]*)\)/g, (all: string, inner: string, offset: number) => {
      const parenAt = offset + all.indexOf('(');
      return isPartOfName(name, parenAt, inner) ? all : '';
    })
    .replace(/\s+-\s+[A-Z]{1,4}\d{0,3}-\d{2,3}[a-z]?\s*$/, '') // " - OP01-016"
    .replace(/\s+\(/g, '(') // "Mr.1 (Daz.Bonez)" e "Mr.1(Daz.Bonez)" são a mesma carta
    .replace(/\.\s+(?=\d)/g, '.') // "Mr. 1" → "Mr.1"
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cartas de premiação (troféus, US$ 10 mil+) nunca aparecem em bulk e distorcem o máximo. */
const MAX_PRICE = 10000;

/** Preço de um produto: versão normal; se só existir foil, a foil. */
function productPrice(prices: Price[]): number | null {
  const by = new Map(prices.map((p) => [p.subTypeName, priceValue(p)]));
  return by.get('Normal') ?? by.get('Foil') ?? [...by.values()].find((v) => v != null) ?? null;
}

export async function buildOnePiece(builder: IndexBuilder): Promise<string> {
  const fixtureArg = process.argv.indexOf('--onepiece-fixture');
  const fixture = fixtureArg > 0 ? JSON.parse(readFileSync(process.argv[fixtureArg + 1], 'utf8')) : null;
  const categoryId = fixture ? 0 : await findCategoryId(/one piece/i);
  console.log(`[onepiece] categoria TCGCSV: ${categoryId}`);

  let groups = 0;
  let cards = 0;
  const markSamples = new Set<string>();
  const keptParens = new Set<string>();
  let skippedPrize = 0;
  for await (const { group: g, set, products, pricesByProduct } of tcgGroups(categoryId, fixture)) {
    groups++;
    // Junta as versões de cada código ("OP11-041") numa impressão só.
    const byNumber = new Map<string, { name: string; base: number[]; parallel: number[]; special: number[]; image: number }>();
    for (const prod of products) {
      const number = productNumber(prod);
      if (!number) continue; // produtos selados (boosters, caixas)
      const name = cleanOnePieceName(prod.name);
      if (!name) continue;
      const variant = variantOf(prod.name);
      if (variant !== 'base' && markSamples.size < 15) markSamples.add(prod.name);
      const price = productPrice(pricesByProduct.get(prod.productId) ?? []);
      if (price !== null && price >= MAX_PRICE) {
        skippedPrize++;
        continue;
      }
      if (/\(/.test(name)) keptParens.add(name);
      let entry = byNumber.get(number);
      if (!entry) byNumber.set(number, (entry = { name, base: [], parallel: [], special: [], image: prod.productId }));
      if (variant === 'base') {
        entry.name = name;
        entry.image = prod.productId; // miniatura: a versão comum
      }
      if (price !== null) entry[variant].push(price);
      cards++;
    }
    for (const [number, e] of byNumber) {
      const all = [...e.base, ...e.parallel, ...e.special];
      // Se não existe a versão comum (ex.: promo só em parallel), a "normal" é a mais barata.
      const usd = e.base.length ? Math.min(...e.base) : all.length ? Math.min(...all) : null;
      const parallel = e.parallel.length ? Math.max(...e.parallel) : null;
      const special = e.special.length ? Math.max(...e.special) : null;
      builder.addName(e.name);
      builder.addPrinting(e.name, set, g.name, number, usd, parallel, special, e.image);
    }
  }
  console.log(`[onepiece] coleções: ${groups} · produtos de cartas: ${cards}`);
  console.log(`[onepiece] exemplos de versões: ${[...markSamples].join(' | ')}`);
  console.log(`[onepiece] nomes com parênteses (parte do nome): ${keptParens.size} · ${[...keptParens].slice(0, 15).join(' | ')}`);
  console.log(`[onepiece] cartas de premiação ignoradas (≥ US$ ${MAX_PRICE}): ${skippedPrize}`);
  for (const name of ['Nami', 'Monkey.D.Luffy', 'Roronoa Zoro', 'Shanks', 'Yamato']) {
    const r = builder.rows.get(name);
    if (r) console.log(`  ${name}: US$ ${r[1]} – ${r[3]} · ${builder.printings.get(name)?.length ?? 0} impressões · mais cara: ${r[5]} (${r[6]})`);
  }
  if (!fixture && cards < 1500) throw new Error(`só ${cards} produtos de cartas (esperado > 1500)`);
  return new Date().toISOString();
}

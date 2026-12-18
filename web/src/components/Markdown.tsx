// Rendu Markdown maison, sûr : le texte devient des éléments React (jamais de HTML injecté), les liens ne sont gardés
// qu'en http(s) ou mailto. Couvre ce qu'écrit le Journaliste : titres, paragraphes, listes (imbriquées), citations,
// code, tableaux, séparateurs ; gras, italique, barré, code, liens.
import { Fragment, type ReactNode } from 'react';
import { cx } from 'vibe-design';

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

function Ext({ href, children }: { href: string; children: ReactNode }) {
  if (!SAFE_URL.test(href)) return <>{children}</>;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-hud underline decoration-hud/40 underline-offset-2 hover:decoration-hud">{children}</a>;
}

// ── en ligne ──
const INLINE = new RegExp([
  /(`+)([^`]+?)\1/.source, // 1, 2 : code
  /!?\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.source, // 3, 4 : lien (ou image, montrée comme un lien)
  /\*\*(.+?)\*\*/.source, // 5 : gras
  /__(.+?)__/.source, // 6 : gras
  /~~(.+?)~~/.source, // 7 : barré
  /\*([^*\s](?:[^*]*?[^*\s])?)\*/.source, // 8 : italique
  /(?<![\p{L}\p{N}])_([^_\s](?:[^_]*?[^_\s])?)_(?![\p{L}\p{N}])/u.source, // 9 : italique
  /<(https?:\/\/[^>\s]+)>/.source, // 10 : lien entre chevrons
  /(https?:\/\/[^\s<]*[^\s<).,;:!?'"»])/.source, // 11 : adresse nue
].join('|'), 'gu');

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index;
    if (at > last) out.push(text.slice(last, at));
    const key = k++;
    if (m[2] !== undefined) out.push(<code key={key}>{m[2]}</code>);
    else if (m[4] !== undefined) out.push(<Ext key={key} href={m[4]}>{inline(m[3] || m[4])}</Ext>);
    else if (m[5] !== undefined || m[6] !== undefined) out.push(<strong key={key}>{inline((m[5] ?? m[6])!)}</strong>);
    else if (m[7] !== undefined) out.push(<s key={key}>{inline(m[7])}</s>);
    else if (m[8] !== undefined || m[9] !== undefined) out.push(<em key={key}>{inline((m[8] ?? m[9])!)}</em>);
    else if (m[10] !== undefined || m[11] !== undefined) { const u = (m[10] ?? m[11])!; out.push(<Ext key={key} href={u}>{u.replace(/^https?:\/\/(www\.)?/, '')}</Ext>); }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// ── blocs ──
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const indent = (s: string) => s.match(/^\s*/)![0].replace(/\t/g, '    ').length;
const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isBlockStart = (l: string, next?: string) =>
  FENCE.test(l) || HEADING.test(l) || HR.test(l) || QUOTE.test(l) || ITEM.test(l) || (l.includes('|') && !!next && TABLE_SEP.test(next));

function blocks(lines: string[], tight = false): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0, k = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const key = k++;

    if (FENCE.test(line)) {
      const fence = line.trim().slice(0, 3);
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trim().startsWith(fence); i++) code.push(lines[i]!);
      i++;
      out.push(<pre key={key} className="my-3 overflow-x-auto rounded-md border border-line bg-panel-2 p-3 font-mono text-[12px] leading-relaxed"><code className="!bg-transparent !p-0">{code.join('\n')}</code></pre>);
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      const level = h[1]!.length, content = inline(h[2]!);
      out.push(level <= 2 ? <h2 key={key}>{content}</h2> : level === 3 ? <h3 key={key}>{content}</h3> : <h4 key={key} className="mt-4 mb-1 font-semibold text-text">{content}</h4>);
      i++; continue;
    }
    if (HR.test(line)) { out.push(<hr key={key} className="my-5 border-line" />); i++; continue; }
    if (QUOTE.test(line)) {
      const inner: string[] = [];
      for (; i < lines.length && lines[i]!.trim() && QUOTE.test(lines[i]!); i++) inner.push(lines[i]!.replace(QUOTE, ''));
      out.push(<blockquote key={key}>{blocks(inner)}</blockquote>);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!)) {
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes('|') && lines[i]!.trim(); i++) rows.push(cells(lines[i]!));
      out.push(
        <div key={key} className="my-3 overflow-x-auto">
          <table className="!my-0"><thead><tr>{head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri}>{head.map((_, j) => <td key={j}>{inline(r[j] ?? '')}</td>)}</tr>)}</tbody></table>
        </div>,
      );
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const base = indent(line), ordered = /\d/.test(item[2]!);
      const items: string[][] = [];
      let loose = false;
      while (i < lines.length) {
        const l = lines[i]!;
        const m = ITEM.exec(l);
        if (m && indent(l) === base && /\d/.test(m[2]!) === ordered) { items.push([m[3]!]); i++; continue; }
        if (!l.trim()) {
          // ligne vide : la liste continue si la suite est encore dedans
          const n = lines[i + 1];
          if (n !== undefined && n.trim() && (indent(n) > base || (ITEM.test(n) && indent(n) === base))) { loose = true; items.at(-1)!.push(''); i++; continue; }
          break;
        }
        if (indent(l) > base || (!isBlockStart(l, lines[i + 1]) && items.at(-1)!.at(-1)?.trim())) { items.at(-1)!.push(l.slice(Math.min(indent(l), base + 2))); i++; continue; }
        break;
      }
      const lis = items.map((it, j) => <li key={j}>{blocks(it, !loose)}</li>);
      const start = ordered ? Number.parseInt(item[2]!, 10) : undefined;
      out.push(ordered ? <ol key={key} start={start !== 1 ? start : undefined}>{lis}</ol> : <ul key={key}>{lis}</ul>);
      continue;
    }
    // paragraphe : jusqu'à une ligne vide ou un autre bloc
    const para: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && (para.length === 0 || !isBlockStart(lines[i]!, lines[i + 1])); i++) para.push(lines[i]!.trim());
    const content = para.map((p, j) => <Fragment key={j}>{j > 0 && ' '}{inline(p)}</Fragment>);
    out.push(tight ? <span key={key}>{content}</span> : <p key={key}>{content}</p>);
  }
  return out;
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  return <div className={cx('prose-hud [&>:first-child]:mt-0!', className)}>{blocks(text.replace(/\r\n?/g, '\n').split('\n'))}</div>;
}

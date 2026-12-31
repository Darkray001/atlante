export const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function htmlToText(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('p, div, li, h1, h2, h3, h4, blockquote, tr').forEach((el) => {
    el.appendChild(document.createTextNode('\n'));
  });
  doc.querySelectorAll('br').forEach((el) => el.replaceWith(document.createTextNode('\n')));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

export function wordCount(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Wrap occurrences of `name` in text nodes with an entity mention span, without touching raw storage elsewhere. */
export function linkInHtml(html: string, name: string, entityId: string): string {
  if (!html || !name) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${escapeRegExp(name)})(?![\\p{L}\\p{N}])`, 'giu');
  const walker = document.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) {
    const el = (n as Text).parentElement;
    if (!el || el.closest('[data-entity-id]') || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    nodes.push(n as Text);
  }
  for (const node of nodes) {
    const text = node.nodeValue || '';
    re.lastIndex = 0;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const span = document.createElement('span');
      span.setAttribute('data-entity-id', entityId);
      span.className = 'entity-link';
      span.textContent = m[1];
      frag.appendChild(span);
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode?.replaceChild(frag, node);
  }
  return doc.body.innerHTML;
}

export function linkedEntityIdsInHtml(html: string): string[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('[data-entity-id]')).map((el) => el.getAttribute('data-entity-id') as string);
}

/** Minimal HTML -> Markdown for export (paragraphs, headings, lists, emphasis, links). */
export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const inline = (node: Node): string => {
    let out = '';
    node.childNodes.forEach((c) => {
      if (c.nodeType === 3) out += c.textContent || '';
      else if (c.nodeType === 1) {
        const el = c as HTMLElement; const inner = inline(el);
        const tag = el.tagName.toLowerCase();
        if (tag === 'strong' || tag === 'b') out += `**${inner}**`;
        else if (tag === 'em' || tag === 'i') out += `*${inner}*`;
        else if (tag === 'a') out += `[${inner}](${el.getAttribute('href') || '#'})`;
        else if (tag === 'br') out += '\n';
        else if (tag === 'span' && el.hasAttribute('data-entity-id')) out += `[[${inner}]]`;
        else out += inner;
      }
    });
    return out;
  };
  const lines: string[] = [];
  const walk = (node: Node) => {
    node.childNodes.forEach((c) => {
      if (c.nodeType !== 1) return;
      const el = c as HTMLElement; const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) lines.push(`${'#'.repeat(Number(tag[1]))} ${inline(el).trim()}`);
      else if (tag === 'blockquote') lines.push(`> ${inline(el).trim()}`);
      else if (tag === 'ul' || tag === 'ol') {
        Array.from(el.children).forEach((li, i) => lines.push(tag === 'ol' ? `${i + 1}. ${inline(li).trim()}` : `- ${inline(li).trim()}`));
      } else if (tag === 'hr') lines.push('---');
      else if (tag === 'p' || tag === 'div' || tag === 'li') { const t = inline(el).trim(); if (t) lines.push(t); }
      else if (tag === 'table') {
        Array.from(el.querySelectorAll('tr')).forEach((tr) => {
          lines.push('| ' + Array.from(tr.children).map((td) => inline(td).trim()).join(' | ') + ' |');
        });
      } else walk(el);
    });
  };
  walk(doc.body);
  return lines.join('\n\n');
}

export function yamlScalar(v: string): string {
  if (/[:#\[\]{}>|&*!%@`"']/.test(v) || /^\s|\s$/.test(v)) return JSON.stringify(v);
  return v;
}

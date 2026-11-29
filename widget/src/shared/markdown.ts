// Minimal, safe Markdown for agent answers: escape everything first, then re-add
// a few tags. Links only to site paths or https URLs.

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const inline = (s: string) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g, (_, t, u) =>
      `<a href="${u}"${u.startsWith('https:') ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);

export function renderMarkdown(src: string): string {
  let html = '';
  let list: 'ul' | 'ol' | null = null;
  let fence: string | null = null;
  let para: string[] = [];
  const flushP = () => { if (para.length) { html += `<p>${para.map(inline).join('<br>')}</p>`; para = []; } };
  const flushL = () => { if (list) { html += `</${list}>`; list = null; } };

  for (const line of src.replace(/\r\n/g, '\n').split('\n')) {
    if (fence !== null) {
      if (/^```/.test(line)) { html += `<pre><code>${esc(fence)}</code></pre>`; fence = null; }
      else fence += (fence ? '\n' : '') + line;
      continue;
    }
    if (/^```/.test(line)) { flushP(); flushL(); fence = ''; continue; }
    const h = line.match(/^#{1,3}\s+(.*)$/);
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (h) { flushP(); flushL(); html += `<h3>${inline(h[1])}</h3>`; }
    else if (ul || ol) {
      flushP();
      const want = ul ? 'ul' : 'ol';
      if (list !== want) { flushL(); list = want; html += `<${want}>`; }
      html += `<li>${inline((ul || ol)![1])}</li>`;
    } else if (!line.trim()) { flushP(); flushL(); }
    else para.push(line);
  }
  if (fence !== null) html += `<pre><code>${esc(fence)}</code></pre>`;
  flushP(); flushL();
  return html;
}

/* Markdown: minimal md → html, zero dependencies.
 * Supports: #-###### headings, **bold**, *italic*, `code`, ``` fenced blocks,
 * - lists, 1. lists, [links](url), ![images](src), | tables |, > blockquotes,
 * --- hr, paragraphs (consecutive plain lines merge into one <p>).
 *
 *   Markdown.render(md, { baseUrl })
 *     Relative image/link URLs are resolved against baseUrl (the md file's
 *     own URL), so documents render correctly from any host root or subpath.
 */
const Markdown = (() => {
  const escapeHtml = s => s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // text is already html-escaped when it gets here; only http(s)/relative
  // URLs survive (no javascript:/data: hrefs from a document)
  function resolveUrl(src, baseUrl) {
    const raw = src.replace(/&amp;/g, '&');
    if (/^\s*[a-z][a-z0-9+.-]*:/i.test(raw) && !/^\s*https?:/i.test(raw)) return '#';
    if (!baseUrl) return src;
    try { return new URL(raw, baseUrl).href.replace(/"/g, '%22'); } catch (e) { return src; }
  }

  function inline(t, baseUrl) {
    return escapeHtml(t)
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) =>
        '<img alt="' + alt + '" src="' + resolveUrl(src, baseUrl) + '">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, href) =>
        '<a href="' + resolveUrl(href, baseUrl) + '" target="_blank" rel="noopener">' + txt + '</a>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  const isTableRow = l => /^\|.*\|$/.test(l.trim());
  const isTableSep = l => /^\|[\s:\-|]+\|$/.test(l.trim());
  const parseRow = (l, baseUrl) =>
    l.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim(), baseUrl));

  function render(src, opts) {
    const baseUrl = opts && opts.baseUrl;
    const lines = src.split('\n');
    const out = [];
    let inCode = false;
    let codeBuf = [];
    let listType = null; // 'ul' | 'ol' | null
    let para = [];       // consecutive plain lines → one <p>
    let quote = [];      // consecutive > lines → one <blockquote>

    const closeList = () => {
      if (listType) { out.push(`</${listType}>`); listType = null; }
    };
    const flushPara = () => {
      if (para.length) { out.push('<p>' + inline(para.join('\n'), baseUrl) + '</p>'); para = []; }
    };
    const flushQuote = () => {
      if (quote.length) {
        // consecutive > lines are one paragraph; a bare ">" line separates paragraphs
        const paras = quote.join('\n').split(/\n\s*\n/).map(p => p.replace(/\n/g, ' ').trim()).filter(Boolean);
        out.push('<blockquote>' + paras.map(p => '<p>' + inline(p, baseUrl) + '</p>').join('') + '</blockquote>');
        quote = [];
      }
    };
    const flushAll = () => { flushPara(); flushQuote(); closeList(); };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.replace(/\s+$/, '');

      if (/^```/.test(line)) {
        if (inCode) {
          out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
          codeBuf = [];
          inCode = false;
        } else {
          flushAll();
          inCode = true;
        }
        continue;
      }
      if (inCode) { codeBuf.push(raw); continue; }

      if (line.trim() === '') { flushAll(); continue; }

      // table: header row immediately followed by a |---| separator row
      if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1].replace(/\s+$/, ''))) {
        flushAll();
        const head = parseRow(line, baseUrl);
        i++; // consume separator
        const bodyRows = [];
        while (i + 1 < lines.length && isTableRow(lines[i + 1].replace(/\s+$/, ''))) {
          i++;
          bodyRows.push(parseRow(lines[i], baseUrl));
        }
        let html = '<table><thead><tr>' + head.map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>';
        for (const r of bodyRows) html += '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>';
        out.push(html + '</tbody></table>');
        continue;
      }

      let m;
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        flushAll();
        const level = m[1].length;
        out.push(`<h${level}>${inline(m[2], baseUrl)}</h${level}>`);
      } else if ((m = line.match(/^>\s?(.*)$/))) {
        flushPara();
        closeList();
        quote.push(m[1]);
      } else if (/^---+\s*$/.test(line)) {
        flushAll();
        out.push('<hr>');
      } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
        flushPara();
        flushQuote();
        if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push(`<li>${inline(m[1], baseUrl)}</li>`);
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        flushPara();
        flushQuote();
        if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push(`<li>${inline(m[1], baseUrl)}</li>`);
      } else {
        flushQuote();
        closeList();
        para.push(line);
      }
    }
    flushAll();
    if (inCode) out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
    return out.join('\n');
  }

  /* toText(md): the same document as plain, readable text for a long text node
   * (which holds plain text only: no bold, no headings sizes). Hierarchy comes
   * from capitals and blank lines; tables become one block per row, each cell
   * on its own "header: value" line, so they read in a narrow window. Images are
   * dropped (they have their own image nodes); links keep their text. */
  function plainInline(t) {
    return t
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toText(src, opts) {
    const dropTitle = !opts || opts.dropTitle !== false;
    const lines = src.replace(/\r/g, '').split('\n');
    const blocks = [];
    let para = [], quote = [], list = [];   // raw lines; inline marks are stripped on flush
    let inCode = false, code = [];
    let firstHeading = true;
    const flushPara = () => { const p = plainInline(para.join(' ')); if (p) blocks.push(p); para = []; };
    const flushQuote = () => {
      const q = plainInline(quote.join(' '));
      if (q) blocks.push(/^["“'‘]/.test(q) ? q : '“' + q + '”');
      quote = [];
    };
    const flushList = () => {
      if (list.length) blocks.push(list.map(it => it.mark + plainInline(it.raw)).join('\n'));
      list = [];
    };
    const flush = () => { flushPara(); flushQuote(); flushList(); };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/\s+$/, '');
      if (/^```/.test(line)) {
        if (inCode) { blocks.push(code.join('\n')); code = []; inCode = false; }
        else { flush(); inCode = true; }
        continue;
      }
      if (inCode) { code.push(line); continue; }
      if (!line.trim()) { flush(); continue; }

      if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flush();
        const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => plainInline(c));
        const head = cells(line);
        i++;
        while (i + 1 < lines.length && isTableRow(lines[i + 1])) {
          i++;
          const row = cells(lines[i]);
          blocks.push(row.map((c, k) => (k === 0 || !head[k] || head.length === 2 ? c : head[k].toLowerCase() + ': ' + c)).filter(Boolean).join('\n'));
        }
        continue;
      }
      let m;
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        flush();
        const text = plainInline(m[2]);
        if (firstHeading && m[1].length === 1 && dropTitle) { firstHeading = false; continue; } // the node title names it
        firstHeading = false;
        blocks.push(text.toUpperCase());
      } else if (/^(---+|\*\*\*+)\s*$/.test(line)) {
        flush();
      } else if ((m = line.match(/^>\s?(.*)$/))) {
        flushPara(); flushList();
        if (m[1].trim()) quote.push(m[1]); else flushQuote();   // a bare ">" separates quoted paragraphs
      } else if ((m = line.match(/^(\s*)[-*+]\s+(.*)$/))) {
        flushPara(); flushQuote();
        list.push({ mark: m[1].length >= 2 ? '   · ' : '· ', raw: m[2] });
      } else if ((m = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
        flushPara(); flushQuote();
        list.push({ mark: (m[1].length >= 2 ? '   ' : '') + m[2] + '. ', raw: m[3] });
      } else if (/^!\[[^\]]*\]\([^)]*\)$/.test(line.trim())) {
        flush();                                       // a picture on its own line
      } else if (list.length && !para.length) {
        list[list.length - 1].raw += ' ' + line.trim(); // a wrapped list item continues
      } else if (quote.length) {
        quote.push(line);                              // lazy continuation of a quote
      } else {
        para.push(line);
      }
    }
    flush();
    if (inCode && code.length) blocks.push(code.join('\n'));
    return blocks.filter(b => b.trim()).join('\n\n');
  }

  return { render, toText };
})();

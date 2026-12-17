/* md.js - tiny terminal-style markdown renderer (vanilla, no deps)
   Supported: # headings, ``` code blocks, - lists, > quotes, --- hr,
   **bold**, `inline code`, [links](url).
   Single newlines are kept (terminal style, like `cat file.txt`). */
(function () {
  'use strict';

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
  }

  function inline(s) {
    s = s.replace(/`([^`]+)`/g, function (_, c) { return '<code>' + c + '</code>'; });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
      return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>';
    });
    return s;
  }

  function mdToHtml(md) {
    var lines = String(md).replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var para = [];
    var listOpen = false;
    var inCode = false;
    var codeBuf = [];

    function flushPara() {
      if (para.length) {
        out.push('<p>' + para.map(function (l) {
          return inline(escapeHtml(l));
        }).join('\n') + '</p>');
        para = [];
      }
    }

    function closeList() {
      if (listOpen) { out.push('</ul>'); listOpen = false; }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/\s+$/, '');

      if (inCode) {
        if (/^```\s*$/.test(line)) {
          out.push('<pre class="code">' + escapeHtml(codeBuf.join('\n')) + '</pre>');
          inCode = false;
          codeBuf = [];
        } else {
          codeBuf.push(lines[i]);
        }
        continue;
      }

      if (/^```/.test(line.trim())) { flushPara(); closeList(); inCode = true; continue; }

      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flushPara(); closeList();
        var lvl = Math.min(h[1].length, 3);
        out.push('<h' + lvl + '>' + inline(escapeHtml(h[2])) + '</h' + lvl + '>');
        continue;
      }

      if (/^(---|\*\*\*)\s*$/.test(line)) {
        flushPara(); closeList();
        out.push('<hr>');
        continue;
      }

      var li = line.match(/^\s*[-*]\s+(.*)$/);
      if (li) {
        flushPara();
        if (!listOpen) { out.push('<ul>'); listOpen = true; }
        out.push('<li>' + inline(escapeHtml(li[1])) + '</li>');
        continue;
      }

      var q = line.match(/^>\s?(.*)$/);
      if (q) {
        flushPara(); closeList();
        out.push('<blockquote>' + inline(escapeHtml(q[1])) + '</blockquote>');
        continue;
      }

      if (!line.trim()) { flushPara(); closeList(); continue; }

      para.push(line);
    }

    if (inCode) out.push('<pre class="code">' + escapeHtml(codeBuf.join('\n')) + '</pre>');
    flushPara();
    closeList();
    return out.join('\n');
  }

  if (typeof window !== 'undefined') window.mdToHtml = mdToHtml;
  if (typeof module !== 'undefined' && module.exports) module.exports = mdToHtml;
})();
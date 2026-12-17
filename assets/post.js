/* post.js - loads and renders a markdown post (post.html#file=NAME.md,
   legacy post.html?file=NAME.md links still work) */
(function () {
  'use strict';
  var body = document.getElementById('post-body');
  var cmd = document.getElementById('post-cmd');
  if (!body || !cmd) return;

  function showError(msg) {
    body.className = 'content';
    body.textContent = msg;
  }

  /* hash first: ?file= gets dropped by cleanUrls redirects (npx serve) */
  function fileFromUrl() {
    var m = (location.hash || '').match(/^#file=(.+)$/);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (e) { return ''; }
    }
    return new URLSearchParams(location.search).get('file') || '';
  }

  var file = fileFromUrl();

  /* no (or empty) file param: post.html alone is meaningless -> to the list */
  if (!file) {
    location.replace('blog.html');
    return;
  }

  /* only plain filenames inside posts/ are allowed (no paths, no traversal).
     real post names contain e.g. parentheses: Arch_Hardening_(1)_..._.md */
  if (!/\.md$/i.test(file) || /[\\/\0]/.test(file) ||
      file.indexOf('..') !== -1 || file.charAt(0) === '.') {
    cmd.textContent = '$ cat posts/' + file;
    showError('cat: posts/' + file + ': No such file or directory\n' +
              'invalid post name\n' +
              'hint: all posts are listed on blog.html');
    return;
  }

  cmd.textContent = '$ cat posts/' + file;
  document.title = file.replace(/\.md$/, '') + ' - rhjddjdbc blog';

  fetch('posts/' + encodeURIComponent(file))
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (text) {
      if (typeof mdToHtml !== 'function') throw new Error('renderer missing');
      body.innerHTML = mdToHtml(text);
      var h1 = body.querySelector('h1');
      if (h1) document.title = h1.textContent + ' - rhjddjdbc blog';
    })
    .catch(function (e) {
      if (location.protocol === 'file:') {
        showError('cat: posts/' + file + ': fetch blocked on file://\n' +
                  'hint: serve the folder locally (e.g. `python -m http.server`\n' +
                  'or VS Code Live Server) or open the site on GitHub Pages');
      } else {
        showError('cat: posts/' + file + ': No such file or directory (' + e.message + ')\n' +
                  'hint: all posts are listed on blog.html');
      }
    });
})();

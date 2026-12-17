/* ============================================================
   terminal.js - hyperterm: tiling terminal WM in the browser
   - multiple terminal panes with dwindle tiling (hyprland style)
   - top bar with pane tabs + clock, bottom status bar
   - shell with syntax-highlighted input, history, tab completion
   - vim navigation option (Esc = normal mode, i = insert)
   - i3-style keys: mod(Alt) Enter/hjkl/Shift+Q/f
   - no external dependencies, no web fonts
   ============================================================ */
(function () {
  'use strict';

  /* shared shell state -- declared first because the theme loader calls
     updateStatus(), and blog/post pages run the shell without the WM */
  var GAP = 10;
  var tree = null;          // leaf: {id} | container: {axis:'h'|'v', children:[]}
  var panes = {};           // id -> pane
  var paneSeq = 0;
  var focusedId = null;
  var vimMode = false;
  var loadTime = Date.now();  // for neofetch uptime

  /* ============ THEME ============ */
  /* each theme is a full palette: accent, bg, fg, cyan, green, pink,
     orange, red, yellow, comment, border (dracula = default) */
  var THEMES = {
    dracula: {
      accent: '#bd93f9', bg: 'rgba(40, 42, 54, 0.9)', fg: '#f8f8f2',
      cyan: '#8be9fd', green: '#50fa7b', pink: '#ff79c6', orange: '#ffb86c',
      red: '#ff5555', yellow: '#f1fa8c', comment: '#6272a4',
      border: 'rgba(98, 114, 164, 0.45)'
    },
    green: {
      accent: '#00ff00', bg: 'rgba(0, 8, 0, 0.9)', fg: '#ffffff',
      cyan: '#7fd7ff', green: '#00ff00', pink: '#ff79c6', orange: '#ffb86c',
      red: '#ff5555', yellow: '#ffd479', comment: '#8a8a8a',
      border: 'rgba(255, 255, 255, 0.14)'
    },
    amber: {
      accent: '#ffb000', bg: 'rgba(20, 10, 0, 0.9)', fg: '#ffe8c8',
      cyan: '#7fd7ff', green: '#b8e05a', pink: '#ff79c6', orange: '#ffb000',
      red: '#ff5555', yellow: '#ffd479', comment: '#9a7a4a',
      border: 'rgba(255, 176, 0, 0.3)'
    },
    cyan: {
      accent: '#00e5ff', bg: 'rgba(0, 15, 20, 0.9)', fg: '#e8ffff',
      cyan: '#00e5ff', green: '#50fa7b', pink: '#ff79c6', orange: '#ffb86c',
      red: '#ff5555', yellow: '#f1fa8c', comment: '#5a8a94',
      border: 'rgba(0, 229, 255, 0.3)'
    },
    white: {
      accent: '#e8e8e8', bg: 'rgba(10, 10, 12, 0.9)', fg: '#ffffff',
      cyan: '#7fd7ff', green: '#9ece6a', pink: '#ff79c6', orange: '#ffb86c',
      red: '#ff5555', yellow: '#ffd479', comment: '#8a8a8a',
      border: 'rgba(255, 255, 255, 0.2)'
    },
    nord: {
      accent: '#88c0d0', bg: 'rgba(46, 52, 64, 0.9)', fg: '#eceff4',
      cyan: '#8fbcbb', green: '#a3be8c', pink: '#b48ead', orange: '#d08770',
      red: '#bf616a', yellow: '#ebcb8b', comment: '#616e88',
      border: 'rgba(216, 222, 233, 0.2)'
    },
    'tokyo-night': {
      accent: '#7aa2f7', bg: 'rgba(26, 27, 38, 0.9)', fg: '#c0caf5',
      cyan: '#7dcfff', green: '#9ece6a', pink: '#bb9af7', orange: '#ff9e64',
      red: '#f7768e', yellow: '#e0af68', comment: '#565f89',
      border: 'rgba(122, 162, 247, 0.3)'
    },
    monokai: {
      accent: '#f92672', bg: 'rgba(39, 40, 34, 0.9)', fg: '#f8f8f2',
      cyan: '#66d9ef', green: '#a6e22e', pink: '#ae81ff', orange: '#fd971f',
      red: '#f92672', yellow: '#e6db74', comment: '#75715e',
      border: 'rgba(249, 38, 114, 0.3)'
    },
    solarized: {
      accent: '#268bd2', bg: 'rgba(0, 43, 54, 0.9)', fg: '#eee8d5',
      cyan: '#2aa198', green: '#859900', pink: '#d33682', orange: '#cb4b16',
      red: '#dc322f', yellow: '#b58900', comment: '#586e75',
      border: 'rgba(38, 139, 210, 0.3)'
    }
  };

  var currentTheme = 'dracula';

  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    return parseInt(h.substr(0, 2), 16) + ',' +
           parseInt(h.substr(2, 2), 16) + ',' +
           parseInt(h.substr(4, 2), 16);
  }

  function applyTheme(name) {
    var t = THEMES[name];
    if (!t) return false;
    currentTheme = name;
    var root = document.documentElement;
    Object.keys(t).forEach(function (k) {
      root.style.setProperty('--' + k, t[k]);
    });
    root.style.setProperty('--glow', 'rgba(' + hexToRgb(t.accent) + ',0.55)');
    try { localStorage.setItem('term-theme', name); } catch (e) { /* private mode */ }
    updateStatus();  /* keep the theme indicator in the status bar in sync */
    return true;
  }

  try {
    var savedTheme = localStorage.getItem('term-theme');
    if (savedTheme && THEMES[savedTheme]) {
      applyTheme(savedTheme);
    } else {
      applyTheme('dracula');
    }
  } catch (e) {
    applyTheme('dracula');
  }

  /* ============ DATA ============ */
  var PROJECTS = [
    { name: 'elf_fuzzer',    tag: 'Pentest',     lang: 'Rust', desc: 'Mutation fuzzer for discovering crashes in ELF binaries',            url: 'https://github.com/rhjddjdbc/elf_fuzzer' },
    { name: 'http-rust',     tag: 'Networking',  lang: 'Rust', desc: 'Multithread HTTP server with rate limiting',                         url: 'https://github.com/rhjddjdbc/http-rust' },
    { name: 'eba',           tag: 'Security/RE', lang: 'C',    desc: 'ELF Analyzer - headers, entropy, disassembly, strings and more',     url: 'https://github.com/rhjddjdbc/eba' },
    { name: 'viscan',        tag: 'Security',    lang: 'C',    desc: 'Lightweight malware scanner using ClamAV signatures',                url: 'https://github.com/rhjddjdbc/viscan' },
    { name: 'lms-cli',       tag: 'Crypto',      lang: 'C',    desc: 'Lightweight RFC 8554 compliant LMS signature tool',                  url: 'https://github.com/rhjddjdbc/lms-cli' },
    { name: 'Crawldork',     tag: 'Recon',       lang: 'Bash', desc: 'URL discovery with sitemap + optional JS rendering',                 url: 'https://github.com/rhjddjdbc/crawldork' },
    { name: 'Reverse-shell', tag: 'Networking',  lang: 'Bash', desc: 'Encrypted GPG + SSH reverse shell',                                  url: 'https://github.com/rhjddjdbc/Reverse-shell' },
    { name: 'LocalNetScan',  tag: 'Networking',  lang: 'Bash', desc: 'Fast network and port scanner with optional MAC spoofing',           url: 'https://github.com/rhjddjdbc/LocalNetScan' },
    { name: 'arch-hardened', tag: 'Hardening',   lang: 'Bash', desc: 'Arch Linux hardening using AppArmor, audit, AIDE',                   url: 'https://github.com/rhjddjdbc/arch-hardened' },
    { name: 'VaultX',        tag: 'Crypto',      lang: 'Bash', desc: 'AES-256 / RSA password manager with HIBP check',                     url: 'https://github.com/rhjddjdbc/vaultx' },
    { name: 'pwny',          tag: 'Pentest',     lang: 'Bash', desc: 'Bash scanner for XSS, SQLI, LFI, etc.',                              url: 'https://github.com/rhjddjdbc/pwny' },
    { name: 'dcg',           tag: 'Container',   lang: 'Bash', desc: 'Dev container generator with profiles, rootless users and oh-my-zsh', url: 'https://github.com/rhjddjdbc/dcg' },
    { name: 'otp-asm',       tag: 'Crypto',      lang: 'asm',  desc: 'One Time Pad CLI tool in x86-64 Assembly',                           url: 'https://github.com/rhjddjdbc/otp-asm' },
    { name: 'Tengwar',       tag: 'Editor',      lang: 'Rust', desc: 'Native Markdown editor with 19 Rust-native diagrams, MathML LaTeX, Git and Vim', url: 'https://github.com/rhjddjdbc/Tengwar', fun: true },
    { name: 'Term-Pet',      tag: 'CLI/Fun',     lang: 'Rust', desc: 'Tamagotchi for the terminal -- zero dependencies, five pets, ANSI & ASCII art', url: 'https://github.com/rhjddjdbc/Term-Pet', fun: true },
    { name: 'Excel-Chess',   tag: 'Game',        lang: 'JS',   desc: 'Chess in the browser against a macro-free Excel workbook recalculated by LibreOffice', url: 'https://github.com/rhjddjdbc/Excel-Chess', fun: true },
    { name: 'UMBRA-VALE',    tag: 'Game',        lang: 'Rust', desc: 'A dark terminal adventure where you explore an endless night with the last burning lantern', url: 'https://github.com/rhjddjdbc/UMBRA-VALE', fun: true }
  ];

  var POSTS = [
    'eba_ELF_Binaries_Analyzer',
    'eba_ELF_Binaries_Analyzer_2',
    'Arch_Hardening_(1)_Defense_in_Depth',
    'Arch_Hardening_(2)_Defense_in_Depth',
    'Arch_Hardening_(3)_Defense_in_Depth',
    'OTP_Math',
    'the-assembled-loci-a-systems-story'
  ];

  /* post titles come from posts/posts.json (fetched in the background when
     served over http; on file:// the names are used as fallback) */
  var POST_TITLES = {};
  if (typeof fetch === 'function') {
    try {
      fetch('posts/posts.json')
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (list) {
          (list || []).forEach(function (m) {
            if (m && m.file && m.title) { POST_TITLES[m.file] = m.title; }
          });
        })
        .catch(function () { /* file:// or offline: names are fine */ });
    } catch (e) { /* ignore */ }
  }

  /* history persists across reloads (localStorage, capped at 100 entries).
     NOTE: declared BEFORE the !wm early return below -- var assignments do
     not hoist, and the single-page shell calls run() after that return. */
  var HIST_KEY = 'term-history';
  function loadHistory() {
    try {
      var h = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
      return Array.isArray(h) ? h.filter(function (x) { return typeof x === 'string'; }).slice(-100) : [];
    } catch (e) { return []; }
  }
  function saveHistory(h) {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(-100))); } catch (e) { /* private mode */ }
  }

  /* short aliases: q, c, h, .., ~, back (expanded before dispatch) */
  var ALIASES = {
    q: 'exit', c: 'clear', h: 'help',
    '..': 'cd ..', '~': 'cd ~', back: 'cd ..'
  };

  var TOOLS_BLOCK =
    'OS/\n' +
    '  - Linux (Arch, NixOS, Proxmox) / FreeBSD / OpenBSD / GNU Hurd / TempleOS\n' +
    '\n' +
    'vm & container/\n' +
    '  - Xen, KVM, QEMU, Docker/Podman, LXC\n' +
    '\n' +
    'ci/cd & automation/\n' +
    '  - Jenkins, Kubernetes, make, n8n\n' +
    '\n' +
    'version control/\n' +
    '  - Git, Jujutsu\n' +
    '\n' +
    'reverse engineering/\n' +
    '  - Ghidra, radare2, GDB\n' +
    '\n' +
    'database/\n' +
    '  - SQLite, MongoDB, MySQL, PostgreSQL\n' +
    '\n' +
    'data structures/\n' +
    '  - JSON, YAML, TOML, CSV, XML\n' +
    '\n' +
    'markup & style/\n' +
    '  - Markdown, CSS, HTML, LaTeX\n' +
    '\n' +
    'programming/\n' +
    '  - Bash, C, Assembly, Rust, JS';

  var ABOUT =
    'Passionate about low-level tooling, security, and automation.\n' +
    'Building tools (for the terminal) with x86-64 Assembly, C, Rust and Bash.\n' +
    'Occasionally shipping things that are just for fun -- because tooling\n' +
    'should be enjoyable too.\n' +
    'I publish technical articles on: rhjddjdbc.github.io\n' +
    '\n' +
    TOOLS_BLOCK;

  var COMMANDS = [
    'help', 'whoami', 'about', 'ls', 'cd', 'pwd', 'cat', 'open', 'blog', 'home',
    'tree', 'find', 'grep', 'theme', 'neofetch', 'banner', 'date', 'echo',
    'history', 'clear', 'uname', 'sudo', 'memes', 'github', 'fortune', 'cowsay',
    'matrix', 'install', 'touch', 'mkdir', 'rm', 'exit',
    'split', 'close', 'focus', 'fullscreen', 'vim'
  ];

  /* ============ VIRTUAL FILESYSTEM ============ */
  var FS_ROOT = {
    type: 'dir',
    entries: {
      'about.txt': { type: 'file', cat: function (pane) { print(pane, ABOUT); } },
      'tools.txt': { type: 'file', cat: function (pane) { print(pane, TOOLS_BLOCK); } },
      'blog': {
        type: 'file',
        goto: true,  /* internal page: cd/open/cat navigate in the same tab */
        cat: function (pane) { print(pane, 'opening blog ...'); window.location.href = 'blog.html'; },
        open: function (pane) { print(pane, 'opening blog ...'); window.location.href = 'blog.html'; }
      },
      'projects': { type: 'dir', entries: {} },
      'fun': { type: 'dir', entries: {} },
      'posts': { type: 'dir', entries: {} },
      'memes': {
        type: 'file',  /* opens the in-page meme file manager (TUI) */
        cat: function (pane) { openMemeFM(pane); },
        open: function (pane) { openMemeFM(pane); }
      }
    }
  };

  PROJECTS.forEach(function (p) {
    var dir = p.fun ? FS_ROOT.entries.fun.entries : FS_ROOT.entries.projects.entries;
    dir[p.name] = {
      type: 'file',
      cat: function (pane) {
        print(pane, '[' + p.tag + '][' + p.lang + '] ' + p.name + '\n' +
          p.desc + '\n' + p.url + '\n\ntip: open ' + p.name + '  -> opens github');
      },
      open: function (pane) {
        print(pane, 'opening ' + p.url + ' ...');
        window.open(p.url, '_blank');
      }
    };
  });

  POSTS.forEach(function (p) {
    /* #file instead of ?file: `npx serve` cleanUrls 301s /post.html to /post
       and drops the query string -- the hash survives every redirect */
    var postUrl = 'post.html#file=' + encodeURIComponent(p) + '.md';
    FS_ROOT.entries.posts.entries[p + '.md'] = {
      type: 'file',
      goto: true,  /* internal page: cd/open/cat navigate in the same tab */
      cat: function (pane) { readPost(pane, p); },
      open: function (pane) {
        print(pane, 'opening posts/' + p + '.md ...');
        window.location.href = postUrl;
      }
    };
  });

  /* read a post inside the terminal: fetch + simple markdown rendering */
  function readPost(pane, name) {
    print(pane, 'loading posts/' + name + '.md ...');
    if (typeof fetch !== 'function') {
      print(pane, 'cat: posts/' + name + '.md: fetch not available here.');
      print(pane, 'tip: open ' + name + '.md   <- opens the rendered page');
      return;
    }
    fetch('posts/' + encodeURIComponent(name) + '.md')
      .then(function (r) {
        if (!r.ok) { throw new Error('HTTP ' + r.status); }
        return r.text();
      })
      .then(function (text) { renderMarkdown(pane, name, text); })
      .catch(function () {
        print(pane, 'cat: posts/' + name + '.md: not readable here (file:// blocks fetch).');
        print(pane, 'tip: open ' + name + '.md   <- opens the rendered page');
      });
  }

  /* markdown -> colored terminal html (headings, code, quotes, links) */
  function renderMarkdown(pane, name, md) {
    var lines = String(md).replace(/\r\n/g, '\n').split('\n');
    var html = [];
    var inCode = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/^```/.test(l.trim())) {
        html.push(inCode ? '</div>' : '<div class="md-code">');
        inCode = !inCode;
        continue;
      }
      var e = escapeHtml(l);
      if (inCode) { html.push(e); continue; }
      if (/^#{1,6}\s/.test(l)) {
        html.push('<span class="md-head">' + e + '</span>');
        continue;
      }
      if (/^\s*[-*]\s+/.test(l)) {
        html.push('<span class="md-list">' + e.replace(/^(\s*)[-*]\s+/, '$1* ') + '</span>');
        continue;
      }
      if (/^\s*>\s?/.test(l)) {
        html.push('<span class="md-quote">' + e + '</span>');
        continue;
      }
      if (/^\s*(-{3,}|={3,})\s*$/.test(l)) {
        html.push('<span class="md-quote">' + e + '</span>');
        continue;
      }
      e = e.replace(/`([^`]+)`/g, '<span class="md-inline-code">$1</span>');
      e = e.replace(/\*\*([^*]+)\*\*/g, '<span class="md-bold">$1</span>');
      e = e.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,
        '<span class="md-link">$1</span> <span class="md-url">($2)</span>');
      html.push(e);
    }
    if (inCode) { html.push('</div>'); }
    var d = document.createElement('div');
    d.className = 'content md-out';
    var title = POST_TITLES[name + '.md'];
    d.innerHTML = (title ? '<span class="md-head"># ' + escapeHtml(title) + '</span>\n' : '') +
      html.join('\n');
    pane.out.appendChild(d);
    scrollBottom(pane);
  }

  /* ============ MEME FILE MANAGER (TUI, ranger style) ============ */
  /* lists rhjddjdbc/meme through the github contents api and previews the
     files right inside the terminal -- images as real <img>, text as text */
  var MEME_REPO = 'rhjddjdbc/meme';
  var MEME_BRANCH = 'main';
  var MEME_IMAGE_RE = /\.(jpe?g|png|gif|webp|avif|svg|bmp)$/i;
  var MEME_TEXT_RE = /\.(md|txt|json)$/i;
  var memeCache = {};
  var fm = null;   /* the open meme file manager */

  function humanSize(n) {
    if (typeof n !== 'number' || isNaN(n)) return '';
    if (n < 1024) return n + 'B';
    if (n < 1048576) return (n / 1024).toFixed(1) + 'K';
    return (n / 1048576).toFixed(1) + 'M';
  }

  function memeUrl(pathSegs, asApi) {
    var p = pathSegs.length ? '/' + pathSegs.map(encodeURIComponent).join('/') : '';
    return asApi
      ? 'https://api.github.com/repos/' + MEME_REPO + '/contents' + p + '?ref=' + MEME_BRANCH
      : 'https://raw.githubusercontent.com/' + MEME_REPO + '/' + MEME_BRANCH + p;
  }

  /* the live api is rate limited (60/h) and the repo must stay public --
     assets/memes.json is a snapshot that ships with the site, so the manager
     still lists everything on plain github pages without the api */
  var MEME_SNAPSHOT = 'assets/memes.json';
  var memeCacheSrc = {};
  var memeSnap = null;        /* parsed snapshot */
  var memeSnapState = 0;      /* 0 new | 1 loading | 2 ready | 3 failed */
  var memeSnapErr = '';
  var memeSnapWaiters = [];

  function memeSort(a, b) {
    if ((a.type === 'dir') !== (b.type === 'dir')) return a.type === 'dir' ? -1 : 1;
    return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
  }

  function memeLoadSnapshot(cb) {
    if (memeSnapState === 2) { cb(null); return; }
    if (memeSnapState === 3) { cb(memeSnapErr || 'snapshot not available'); return; }
    memeSnapWaiters.push(cb);
    if (memeSnapState === 1) { return; }
    memeSnapState = 1;
    var done = function (err) {
      var waiters = memeSnapWaiters;
      memeSnapWaiters = [];
      waiters.forEach(function (w) { w(err); });
    };
    if (typeof fetch !== 'function') {
      memeSnapState = 3;
      memeSnapErr = 'fetch is not available here';
      done(memeSnapErr);
      return;
    }
    fetch(MEME_SNAPSHOT)
      .then(function (r) {
        if (!r.ok) { throw new Error('assets/memes.json: HTTP ' + r.status); }
        return r.json();
      })
      .then(function (json) {
        memeSnap = json && json.dirs ? json : null;
        memeSnapState = memeSnap ? 2 : 3;
        if (!memeSnap) { memeSnapErr = 'assets/memes.json is not a valid snapshot'; }
        done(memeSnap ? null : memeSnapErr);
      })
      .catch(function (e) {
        memeSnapState = 3;
        memeSnapErr = e && e.message ? e.message : String(e);
        done(memeSnapErr);
      });
  }

  /* directory listing from the bundled snapshot (absolute raw urls) */
  function memeFromSnapshot(pathSegs, cb) {
    memeLoadSnapshot(function (err) {
      if (err) { cb(err); return; }
      var rows = (memeSnap.dirs && memeSnap.dirs[pathSegs.join('/')]) || null;
      if (!rows) { cb('not in the snapshot'); return; }
      cb(null, rows.map(function (r) {
        var full = pathSegs.concat([r[0]]);
        return {
          name: r[0],
          type: r[1] === 'dir' ? 'dir' : 'file',
          size: r[2] || 0,
          url: memeUrl(full, false),
          html: 'https://github.com/' + MEME_REPO + '/blob/' + MEME_BRANCH + '/' + full.join('/')
        };
      }).sort(memeSort));
    });
  }

  /* live listing first, bundled snapshot as fallback; cb(err, items, source) */
  function memeFetchDir(pathSegs, cb) {
    var key = pathSegs.join('/');
    if (memeCache[key]) { cb(null, memeCache[key], memeCacheSrc[key] || 'cache'); return; }
    if (typeof fetch !== 'function') {
      memeFromSnapshot(pathSegs, function (err2, items) { cb(err2 || null, items, 'snapshot'); });
      return;
    }
    fetch(memeUrl(pathSegs, true), { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) {
        if (!r.ok) {
          throw new Error(r.status === 403 || r.status === 429
            ? 'github api limit reached (60/h)'
            : 'github api: HTTP ' + r.status);
        }
        return r.json();
      })
      .then(function (list) {
        var items = (Array.isArray(list) ? list : []).map(function (it) {
          return {
            name: it.name,
            type: it.type,
            size: it.size,
            url: it.download_url || memeUrl(pathSegs.concat([it.name]), false),
            html: it.html_url
          };
        }).sort(memeSort);
        memeCache[key] = items;
        memeCacheSrc[key] = 'live';
        cb(null, items, 'live');
      })
      .catch(function (err) {
        var liveErr = err && err.message ? err.message : String(err);
        memeFromSnapshot(pathSegs, function (err2, items) {
          if (err2) { cb(liveErr + ' / ' + err2); return; }
          memeCache[key] = items;
          memeCacheSrc[key] = 'snapshot';
          cb(null, items, 'snapshot');
        });
      });
  }

  /* keep the overlay exactly on top of the pane it belongs to */
  function fmPlace() {
    if (!fm) return;
    var r = fm.pane.el.getBoundingClientRect();
    var s = fm.el.style;
    s.left = r.left + 'px';
    s.top = r.top + 'px';
    s.width = r.width + 'px';
    s.height = r.height + 'px';
  }

  function fmBreadcrumb() {
    return '~/memes' + (fm.path.length ? '/' + fm.path.join('/') : '');
  }

  function fmSel() {
    return (fm && fm.items[fm.idx]) || null;
  }

  function fmRender() {
    if (!fm) return;
    var sel = fmSel();
    fm.titleEl.textContent = fmBreadcrumb();
    fm.countEl.textContent = fm.loading ? 'loading ...'
      : (fm.items.length + (fm.items.length === 1 ? ' entry' : ' entries'));
    if (fm.footEl) {
      fm.footEl.textContent = 'meme-tree ~ ' + MEME_REPO + ' @ ' + MEME_BRANCH +
        '  [' + (fm.source || 'live') + ']  --  github.com/' + MEME_REPO;
    }

    if (fm.loading) {
      fm.listEl.innerHTML = '<div class="mfm-note">loading ' + escapeHtml(fmBreadcrumb()) + ' ...</div>';
    } else if (fm.error) {
      fm.listEl.innerHTML = '<div class="mfm-note err">' + escapeHtml(fm.error) + '</div>' +
        '<div class="mfm-note">r = retry | m = open the repo on github | q = quit</div>';
    } else if (!fm.items.length) {
      fm.listEl.innerHTML = '<div class="mfm-note">empty directory</div>';
    } else {
      fm.listEl.innerHTML = fm.items.map(function (it, i) {
        var dir = it.type === 'dir';
        return '<div class="mfm-row' + (i === fm.idx ? ' sel' : '') + (dir ? ' dir' : '') +
          '" data-i="' + i + '">' +
          '<span class="mfm-name">' + escapeHtml(it.name) + (dir ? '/' : '') + '</span>' +
          '<span class="mfm-size">' + (dir ? 'DIR' : humanSize(it.size)) + '</span></div>';
      }).join('');
      var row = fm.listEl.children[fm.idx];
      if (row && row.scrollIntoView) { row.scrollIntoView({ block: 'nearest' }); }
    }
    fmRenderPreview(sel);
  }

  function fmRenderPreview(sel) {
    var box = fm.prevEl;
    if (!sel) {
      box.innerHTML = '<div class="mfm-note">nothing selected</div>';
      return;
    }
    var meta = '<b>' + escapeHtml(sel.name) + '</b>  <span>' +
      (sel.type === 'dir' ? 'directory' : humanSize(sel.size)) + '</span>';
    if (sel.type === 'dir') {
      box.innerHTML = '<div class="mfm-imgwrap"><div class="mfm-note">[dir]<br>' +
        escapeHtml(sel.name) + '<br><br>enter / l = open</div></div>' +
        '<div class="mfm-meta">' + meta + '</div>';
      return;
    }
    if (MEME_IMAGE_RE.test(sel.name)) {
      box.innerHTML = '<div class="mfm-imgwrap"><img class="mfm-img" alt="' +
        escapeHtml(sel.name) + '" src="' + escapeHtml(sel.url) + '"></div>' +
        '<div class="mfm-meta">' + meta + '  <span>enter = full view | o = new tab</span></div>';
      var img = box.querySelector('.mfm-img');
      if (img) {
        img.addEventListener('error', function () {
          var w = box.querySelector('.mfm-imgwrap');
          if (w) { w.innerHTML = '<div class="mfm-note err">could not load the image</div>'; }
        });
      }
      return;
    }
    if (MEME_TEXT_RE.test(sel.name) && typeof fetch === 'function') {
      box.innerHTML = '<div class="mfm-text">loading text ...</div>' +
        '<div class="mfm-meta">' + meta + '</div>';
      var want = sel;
      fetch(want.url).then(function (r) { return r.text(); }).then(function (txt) {
        if (!fm || fmSel() !== want) return;
        var tEl = box.querySelector('.mfm-text');
        if (!tEl) return;
        tEl.innerHTML = String(txt).replace(/\r\n/g, '\n').split('\n')
          .slice(0, 200).map(escapeHtml).join('\n');
      }).catch(function () { /* keep the loading note */ });
      return;
    }
    box.innerHTML = '<div class="mfm-imgwrap"><div class="mfm-note">no inline preview<br>' +
      'o = open in a new tab</div></div>' +
      '<div class="mfm-meta">' + meta + '</div>';
  }

  function fmMove(d) {
    if (!fm || !fm.items.length) return;
    fm.idx = Math.max(0, Math.min(fm.items.length - 1, fm.idx + d));
    fmRender();
  }

  function fmOpen() {
    var sel = fmSel();
    if (!sel) return;
    if (sel.type === 'dir') {
      fm.path = fm.path.concat([sel.name]);
      fm.idx = 0;
      fmLoad();
      return;
    }
    if (MEME_IMAGE_RE.test(sel.name)) {
      /* full view: hide the list, let the image use the whole terminal */
      fm.el.classList.toggle('max');
      fmRender();
      return;
    }
    if (!MEME_TEXT_RE.test(sel.name)) { fmRaw(); }
  }

  function fmUp() {
    if (!fm) return;
    if (fm.path.length) {
      fm.path = fm.path.slice(0, -1);
      fm.idx = 0;
      fmLoad();
    } else {
      fmClose();
    }
  }

  function fmRaw() {
    var sel = fmSel();
    if (!sel || !fm) return;
    if (sel.type === 'dir') { fmOpen(); return; }
    window.open(sel.url, '_blank');
    print(fm.pane, 'opening ' + sel.name + ' in a new tab ...');
  }

  function fmLoad() {
    if (!fm) return;
    fm.loading = true;
    fm.error = null;
    fm.items = [];
    fmRender();
    var wantPath = fm.path.slice();
    memeFetchDir(wantPath, function (err, items, source) {
      if (!fm || fm.path.join('/') !== wantPath.join('/')) return;  /* stale answer */
      fm.loading = false;
      fm.source = source || 'live';
      if (err) {
        fm.error = err;
        fm.items = [];
      } else {
        fm.error = null;
        fm.items = items;
      }
      if (fm.idx >= fm.items.length) { fm.idx = Math.max(0, fm.items.length - 1); }
      fmRender();
    });
  }

  function fmReload() {
    if (!fm) return;
    delete memeCache[fm.path.join('/')];
    delete memeCacheSrc[fm.path.join('/')];
    if (memeSnapState === 3) { memeSnapState = 0; memeSnapErr = ''; }  /* retry the snapshot too */
    fmLoad();
  }

  function fmClose() {
    if (!fm) return;
    document.removeEventListener('keydown', fmKey, true);
    window.removeEventListener('resize', fmPlace);
    if (fm.el.parentNode) { fm.el.parentNode.removeChild(fm.el); }
    var pane = fm.pane;
    fm = null;
    if (pane && pane.input) { pane.input.focus(); }
    print(pane, 'meme-tree closed.');
  }

  /* keys while the manager is open (captured before the shell input) */
  function fmKey(e) {
    if (!fm || e.ctrlKey || e.altKey || e.metaKey) return;
    var k = e.key;
    var handled = true;
    if (k === 'j' || k === 'ArrowDown') { fmMove(1); }
    else if (k === 'k' || k === 'ArrowUp') { fmMove(-1); }
    else if (k === 'g') { fmMove(-1e9); }
    else if (k === 'G') { fmMove(1e9); }
    else if (k === 'PageDown') { fmMove(10); }
    else if (k === 'PageUp') { fmMove(-10); }
    else if (k === 'l' || k === 'ArrowRight' || k === 'Enter') { fmOpen(); }
    else if (k === 'h' || k === 'ArrowLeft' || k === 'Backspace') { fmUp(); }
    else if (k === 'o') { fmRaw(); }
    else if (k === 'm') { window.open('https://github.com/' + MEME_REPO, '_blank'); }
    else if (k === 'r') { fmReload(); }
    else if (k === 'q' || k === 'Escape') { fmClose(); }
    else { handled = false; }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /* open the file manager: an overlay pinned exactly onto the pane that
     asked for it (works in the WM and on the single-page shell) */
  function openMemeFM(pane) {
    if (fm) { fmRender(); return; }
    var el = document.createElement('div');
    el.className = 'mfm';
    el.innerHTML =
      '<div class="mfm-head">' +
        '<span class="mfm-title"></span>' +
        '<span class="mfm-count"></span>' +
        '<span class="mfm-keys">j/k move  enter open  h up  o raw  m repo  r reload  q quit</span>' +
      '</div>' +
      '<div class="mfm-body">' +
        '<div class="mfm-list"></div>' +
        '<div class="mfm-prev"></div>' +
      '</div>' +
      '<div class="mfm-foot">meme-tree ~ ' + MEME_REPO + ' @ ' + MEME_BRANCH +
        ' -- github.com/' + MEME_REPO + '</div>';
    document.body.appendChild(el);
    fm = {
      pane: pane,
      el: el,
      path: [],
      items: [],
      idx: 0,
      loading: true,
      error: null,
      source: 'live',
      titleEl: el.querySelector('.mfm-title'),
      countEl: el.querySelector('.mfm-count'),
      listEl: el.querySelector('.mfm-list'),
      prevEl: el.querySelector('.mfm-prev'),
      footEl: el.querySelector('.mfm-foot')
    };
    fm.listEl.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.mfm-row') : null;
      if (!row || !fm) return;
      fm.idx = Number(row.getAttribute('data-i')) || 0;
      fmRender();
    });
    fm.listEl.addEventListener('dblclick', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.mfm-row') : null;
      if (!row || !fm) return;
      fm.idx = Number(row.getAttribute('data-i')) || 0;
      fmRender();
      fmOpen();
    });
    fmPlace();
    document.addEventListener('keydown', fmKey, true);
    window.addEventListener('resize', fmPlace);
    print(pane, 'meme-tree -> ~/memes  (j/k move, enter open, h up, q quit)');
    fmLoad();
  }

  function dirAt(cwd) {
    var node = FS_ROOT;
    for (var i = 0; i < cwd.length; i++) {
      node = node.entries[cwd[i]];
      if (!node || node.type !== 'dir') return null;
    }
    return node;
  }

  function cwdString(cwd) {
    return cwd.length ? '~/' + cwd.join('/') : '~';
  }

  /* prompt path: real cwd wins; on single pages (blog/post) the page path
     is shown until the user cds somewhere else */
  function promptString(pane) {
    if (pane.cwd.length) { return cwdString(pane.cwd); }
    return pane.pagePath ? '~/' + pane.pagePath : '~';
  }

  function updatePrompt(pane) {
    if (pane.pathEl) {
      /* \u00A0 instead of a normal space: .input-line is display:flex, so a
         plain trailing space collapses and the cursor would touch the $ */
      pane.pathEl.textContent = ':' + promptString(pane) + '$\u00A0';
    }
  }

  /* resolve a target path (supports .., ., ~, nested a/b) against cwd */
  function normalizePath(cwd, target) {
    var path;
    var parts;
    if (target === '~' || target.indexOf('~/') === 0) {
      path = [];
      parts = target.replace(/^~\/?/, '').split('/');
    } else {
      path = cwd.slice();
      parts = target.split('/');
    }
    parts = parts.filter(function (p) { return p && p !== '.'; });
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part === '..') { path.pop(); continue; }
      var node = dirAt(path);
      var next = node && node.entries[part];
      if (!next) return { path: null, err: part };
      path.push(part);
    }
    return { path: path, err: null };
  }

  function lookupFile(cwd, target) {
    /* like normalizePath, but the final node may be a file */
    var parts;
    var path;
    if (target === '~' || target.indexOf('~/') === 0) {
      path = [];
      parts = target.replace(/^~\/?/, '').split('/');
    } else {
      path = cwd.slice();
      parts = target.split('/');
    }
    parts = parts.filter(function (p) { return p && p !== '.'; });
    var node = dirAt(path);
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part === '..') {
        path.pop();
        node = dirAt(path);
        continue;
      }
      if (!node || !node.entries || !node.entries[part]) return null;
      node = node.entries[part];
    }
    /* a trailing slash implies a directory: cat blog.html/ or cd blog.html/
       must fail instead of silently resolving the file */
    if (target.slice(-1) === '/' && node && node.type !== 'dir') return null;
    return node;
  }

  function lev(a, b) {
    var m = a.length;
    var n = b.length;
    var dp = [];
    var i;
    var j;
    for (i = 0; i <= m; i++) { dp[i] = [i]; }
    for (j = 0; j <= n; j++) { dp[0][j] = j; }
    for (i = 1; i <= m; i++) {
      for (j = 1; j <= n; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
    }
    return dp[m][n];
  }

  /* completion inside directories: returns full completions for fragment */
  function completeInDir(cwd, fragment, filterFn, dirSuffix) {
    var slash = fragment.lastIndexOf('/');
    var dirPart = slash === -1 ? '' : fragment.slice(0, slash + 1);
    var namePart = slash === -1 ? fragment : fragment.slice(slash + 1);
    var r = dirPart ? normalizePath(cwd, dirPart) : { path: cwd.slice(), err: null };
    if (r.err || r.path === null) return [];
    var d = dirAt(r.path);
    if (!d) return [];
    return Object.keys(d.entries).filter(function (n) {
      return filterFn(d.entries[n], n) && n.indexOf(namePart) === 0;
    }).map(function (n) {
      return dirPart + n + (d.entries[n].type === 'dir' && dirSuffix ? '/' : '');
    });
  }

  /* ============ BOOT HTML (first pane) ============ */
  function projectsBootHtml(fun) {
    return PROJECTS.filter(function (p) { return !!p.fun === !!fun; })
      .map(function (p) {
        return '[' + p.tag + '][' + p.lang + '] <a href="' + p.url + '" target="_blank">' +
          p.name + '</a> -> ' + p.desc;
      }).join('\n');
  }

  var BOOT_HTML =
    '<div id="boot">' +
    '<div class="section"><div class="prompt">$ whoami</div><div class="content">' +
    '<a href="https://github.com/rhjddjdbc" target="_blank">rhjddjdbc</a> ' +
    '<a href="blog.html">blog/</a> ' +
    /* memes opens the in-page file manager (like typing "memes") */
    '<span class="t-link accent" data-cmd="memes" role="link" tabindex="0"' +
    ' title="open the meme file manager">memes/</span>\n' +
    '(Sec)DevOps - Linux - IT Security - Reverse Engineering</div></div>' +
    '<div class="section"><div class="prompt">$ cat about.txt</div><div class="content">' +
    'Passionate about low-level tooling, security, and automation.\n' +
    'Building tools (for the terminal) with x86-64 Assembly, C, Rust and Bash.\n' +
    'Occasionally shipping things that are just for fun -- because tooling\n' +
    'should be enjoyable too.\n' +
    'I publish technical articles on: <a href="blog.html">rhjddjdbc.github.io</a>\n\n' +
    TOOLS_BLOCK + '</div></div>' +
    '<div class="section"><div class="prompt">$ ls projects</div><div class="content">' +
    projectsBootHtml(false) + '</div></div>' +
    '<div class="section"><div class="prompt">$ ls fun</div><div class="content">' +
    projectsBootHtml(true) + '</div></div>' +
    '</div>';

  /* ============ WM ELEMENTS ============ */
  var wm = document.getElementById('wm');

  var barPanes = document.getElementById('bar-panes');
  var barCount = document.getElementById('bar-count');
  var barClock = document.getElementById('bar-clock');
  var barVim = document.getElementById('bar-vim');
  var barTheme = document.getElementById('bar-theme');
  var barMode = document.getElementById('bar-mode');

  function tick() {
    if (!barClock) return;
    var d = new Date();
    var pad = function (n) { return ('0' + n).slice(-2); };
    barClock.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  setInterval(tick, 1000);
  tick();

  /* top bar shortcut: clicking "memes" opens the in-page file manager in the
     focused pane (works in the WM and on the single-page shell) */
  var barMemes = document.getElementById('bar-memes');
  if (barMemes) {
    var openBarMemes = function (e) {
      if (e) { e.preventDefault(); }
      var pane = panes[focusedId];
      if (!pane) {
        var ids = Object.keys(panes);
        pane = ids.length ? panes[ids[0]] : null;
      }
      if (pane) { openMemeFM(pane); }
    };
    barMemes.addEventListener('click', openBarMemes);
    barMemes.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { openBarMemes(e); }
    });
  }

  /* blog / post pages: no WM, but the full shell runs in the page terminal.
     data-cwd on <body> names the page as a pseudo directory in the prompt */
  if (!wm) {
    var termEl = document.getElementById('terminal');
    var pagePath = '';
    if (document.body && document.body.getAttribute) {
      pagePath = document.body.getAttribute('data-cwd') || '';
    }
    if (termEl) { attachSingleShell(termEl, pagePath); }
    var listEl = document.getElementById('post-list');
    if (listEl) { fillPostList(listEl); }
    updateStatus();
    return;
  }

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* shell syntax highlighting for the input mirror */
  function highlightInput(text) {
    if (!text) return '';
    var out = '';
    var re = /("[^"]*"|'[^']*'|\S+)/g;
    var m;
    var last = 0;
    var first = true;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) out += escapeHtml(text.slice(last, m.index));
      var tok = m[0];
      var cls;
      if (first) { cls = 'hl-cmd'; first = false; }
      else if (/^["']/.test(tok)) { cls = 'hl-str'; }
      else if (/^-{1,2}[A-Za-z-]+/.test(tok)) { cls = 'hl-flag'; }
      else if (/[\/.]/.test(tok)) { cls = 'hl-path'; }
      else { cls = 'hl-arg'; }
      out += '<span class="' + cls + '">' + escapeHtml(tok) + '</span>';
      last = m.index + tok.length;
    }
    if (last < text.length) out += escapeHtml(text.slice(last));
    return out;
  }

  /* ============ TREE / LAYOUT ============ */
  function leafIds(node) {
    if (node.id != null) return [node.id];
    var out = [];
    node.children.forEach(function (c) { out = out.concat(leafIds(c)); });
    return out;
  }

  function findPath(node, id, acc) {
    if (node.id != null) return node.id === id ? acc : null;
    for (var i = 0; i < node.children.length; i++) {
      var res = findPath(node.children[i], id, acc.concat([{ node: node, index: i }]));
      if (res) return res;
    }
    return null;
  }

  function firstLeaf(node) {
    return node.id != null ? node.id : firstLeaf(node.children[0]);
  }

  function lastLeaf(node) {
    return node.id != null ? node.id : lastLeaf(node.children[node.children.length - 1]);
  }

  function layout() {
    var r = wm.getBoundingClientRect();
    applyLayout(tree, 0, 0, r.width, r.height);
  }

  function applyLayout(node, x, y, w, h) {
    if (node.id != null) {
      var p = panes[node.id];
      if (p && !p.fullscreen) {
        p.el.style.left = x + 'px';
        p.el.style.top = y + 'px';
        p.el.style.width = w + 'px';
        p.el.style.height = h + 'px';
      }
      return;
    }
    var a = node.children[0];
    var b = node.children[1];
    if (node.axis === 'h') {
      var halfW = (w - GAP) / 2;
      applyLayout(a, x, y, halfW, h);
      applyLayout(b, x + halfW + GAP, y, halfW, h);
    } else {
      var halfH = (h - GAP) / 2;
      applyLayout(a, x, y, w, halfH);
      applyLayout(b, x, y + halfH + GAP, w, halfH);
    }
  }

  window.addEventListener('resize', layout);

  /* dwindle: split along the longer axis of the focused pane */
  function dwindleAxis(el) {
    return el.clientWidth >= el.clientHeight ? 'h' : 'v';
  }

  function insertAtFocused(newId) {
    if (tree.id != null && tree.id === focusedId) {
      tree = {
        axis: dwindleAxis(panes[focusedId].el),
        children: [{ id: focusedId }, { id: newId }]
      };
      return;
    }
    replaceLeaf(tree, focusedId, newId);
  }

  function replaceLeaf(node, id, newId) {
    if (node.id != null) return false;
    for (var i = 0; i < node.children.length; i++) {
      var c = node.children[i];
      if (c.id === id) {
        node.children[i] = {
          axis: dwindleAxis(panes[id].el),
          children: [c, { id: newId }]
        };
        return true;
      }
      if (replaceLeaf(c, id, newId)) return true;
    }
    return false;
  }

  function removeFromTree(node, id) {
    if (node.id != null) return false;
    for (var i = 0; i < node.children.length; i++) {
      var c = node.children[i];
      if (c.id === id) {
        node.children.splice(i, 1);
        if (node.children.length === 1) {
          var only = node.children[0];
          node.id = only.id;
          node.axis = only.axis;
          node.children = only.children || [];
        }
        return true;
      }
      if (removeFromTree(c, id)) return true;
    }
    return false;
  }

  /* ============ PANES ============ */
  function createPane(opts) {
    opts = opts || {};
    paneSeq += 1;
    var id = paneSeq;
    var el = document.createElement('div');
    el.className = 'pane';
    el.innerHTML =
      '<div class="pane-out">' + (opts.boot ? BOOT_HTML : '') + '</div>' +
      '<div class="input-line">' +
        '<span class="user">visitor@rhjddjdbc</span><span class="path">:~$&nbsp;</span>' +
        '<span class="mirror"></span><span class="cursor"></span>' +
        '<input class="cmd" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="terminal input">' +
      '</div>';
    wm.appendChild(el);

    var pane = {
      id: id,
      el: el,
      out: el.querySelector('.pane-out'),
      inputLine: el.querySelector('.input-line'),
      input: el.querySelector('.cmd'),
      mirror: el.querySelector('.mirror'),
      pathEl: el.querySelector('.path'),
      cwd: [],
      history: loadHistory(),
      histIdx: 0,
      mode: 'insert',
      fullscreen: false,
      userScrolled: false
    };
    panes[id] = pane;
    updatePrompt(pane);

    el.addEventListener('click', function () {
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.toString().length) return;
      focusPane(id);
    });

    bindClickNav(pane);

    pane.input.addEventListener('input', function () {
      pane.mirror.innerHTML = highlightInput(pane.input.value);
      scrollBottom(pane);
    });
    pane.input.addEventListener('keydown', function (e) { onKey(pane, e); });
    pane.input.addEventListener('focus', function () { pane.inputLine.classList.remove('unfocused'); });
    pane.input.addEventListener('blur', function () { pane.inputLine.classList.add('unfocused'); });

    /* manual scrolling pauses the auto-follow until the next command */
    el.addEventListener('scroll', function () {
      var nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      pane.userScrolled = !nearBottom;
    });

    if (opts.boot) {
      bootAnimate(pane);
    } else {
      pane.inputLine.classList.add('ready');
    }

    if (!tree) {
      tree = { id: id };
    } else {
      insertAtFocused(id);
    }

    focusPane(id);
    layout();

    if (!opts.boot && !opts.silent) {
      print(pane, '+-----------------------------------------+');
      print(pane, '|  pane ' + id + ' opened - type "help"      |');
      print(pane, '+-----------------------------------------+');
    }
    return pane;
  }

  function closePane(id) {
    if (!tree) return; // single-page shell: nothing to close
    if (!panes[id]) return;
    if (Object.keys(panes).length === 1) {
      print(panes[id], 'cannot close the last pane. nice try.');
      return;
    }
    if (Number(id) === rickPaneId) stopRick();
    if (Number(id) === matrixPaneId) stopMatrix();
    if (installEl && panes[id] && installEl.parentNode === panes[id].out) stopInstall();
    panes[id].el.remove();
    delete panes[id];
    removeFromTree(tree, id);
    var remaining = Object.keys(panes);
    focusPane(Number(remaining[remaining.length - 1]));
    layout();
    renderBar();
  }

  function splitFocused() {
    createPane({});
  }

  /* single-page shell for blog.html / post.html:
     appends an interactive shell to the existing .terminal element */
  function fillPostList(listEl) {
    listEl.innerHTML = '';
    POSTS.forEach(function (p) {
      var a = document.createElement('a');
      a.href = 'post.html#file=' + encodeURIComponent(p) + '.md';
      a.textContent = p + '.md';
      listEl.appendChild(a);
      listEl.appendChild(document.createTextNode('\n'));
    });
  }

  function attachSingleShell(el, pagePath) {
    paneSeq += 1;
    var id = paneSeq;
    var out = document.createElement('div');
    var line = document.createElement('div');
    line.className = 'input-line ready';
    line.innerHTML =
      '<span class="user">visitor@rhjddjdbc</span><span class="path">:~$&nbsp;</span>' +
      '<span class="mirror"></span><span class="cursor"></span>' +
      '<input class="cmd" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="terminal input">';
    el.appendChild(out);
    el.appendChild(line);

    var pane = {
      id: id,
      el: el,
      out: out,
      inputLine: line,
      input: line.querySelector('.cmd'),
      mirror: line.querySelector('.mirror'),
      pathEl: line.querySelector('.path'),
      cwd: [],
      pagePath: pagePath || '',
      history: loadHistory(),
      histIdx: 0,
      mode: 'insert',
      fullscreen: false,
      userScrolled: false
    };
    panes[id] = pane;
    updatePrompt(pane);
    focusedId = id;
    el.classList.add('focused');

    el.addEventListener('click', function () {
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.toString().length) return;
      pane.input.focus();
    });

    pane.input.addEventListener('input', function () {
      pane.mirror.innerHTML = highlightInput(pane.input.value);
      scrollBottom(pane);
    });
    pane.input.addEventListener('keydown', function (e) { onKey(pane, e); });
    pane.input.addEventListener('focus', function () { pane.inputLine.classList.remove('unfocused'); });
    pane.input.addEventListener('blur', function () { pane.inputLine.classList.add('unfocused'); });

    /* manual scrolling pauses the auto-follow until the next command */
    el.addEventListener('scroll', function () {
      var nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      pane.userScrolled = !nearBottom;
    });

    pane.out.innerHTML = '';   /* start empty: bootSingle adds the boot sections */
    bindClickNav(pane);
    bootSingle(pane);
    return pane;
  }

  function focusPane(id) {
    if (!panes[id]) return;
    focusedId = Number(id);
    Object.keys(panes).forEach(function (k) {
      panes[k].el.classList.toggle('focused', Number(k) === focusedId);
    });
    panes[id].input.focus();
    renderBar();
  }

  function focusDir(dir) {
    if (!tree) return; // single-page shell: no neighbors
    var path = findPath(tree, focusedId, []);
    if (!path) return;
    var horiz = (dir === 'h' || dir === 'l');
    var forward = (dir === 'l' || dir === 'j');
    for (var i = path.length - 1; i >= 0; i--) {
      var step = path[i];
      if ((step.node.axis === 'h') === horiz) {
        var sib = forward ? step.index + 1 : step.index - 1;
        if (sib >= 0 && sib < step.node.children.length) {
          var target = forward
            ? firstLeaf(step.node.children[sib])
            : lastLeaf(step.node.children[sib]);
          focusPane(target);
          return;
        }
      }
    }
  }

  function toggleFullscreen() {
    var p = panes[focusedId];
    if (!p) return;
    p.fullscreen = !p.fullscreen;
    p.el.classList.toggle('fullscreen', p.fullscreen);
  }

  /* ============ BAR ============ */
  function renderBar() {
    if (!tree) { updateStatus(); return; } // single-page shell: static tab
    if (!barPanes) return;
    barPanes.innerHTML = '';
    leafIds(tree).forEach(function (id) {
      var t = document.createElement('span');
      t.className = 'bar-pane' + (id === focusedId ? ' active' : '');
      t.textContent = id + ':~';
      t.addEventListener('click', function () { focusPane(id); });
      barPanes.appendChild(t);
    });
    var n = Object.keys(panes).length;
    if (barCount) barCount.textContent = n + (n === 1 ? ' pane' : ' panes');
    updateStatus();
  }

  function updateStatus() {
    if (barVim) barVim.textContent = vimMode ? 'on' : 'off';
    if (barTheme) barTheme.textContent = currentTheme;
    var fp = panes[focusedId];
    if (barMode) barMode.textContent = (vimMode && fp && fp.mode === 'normal') ? 'normal' : 'insert';
  }

  /* ============ OUTPUT ============ */
  /* auto-scroll: every new output scrolls to the bottom, but the user can
     always scroll up freely; scrolling stops following until the next
     command is entered (Enter), then it snaps down once again */
  function scrollBottom(pane, force) {
    if (force) {
      pane.userScrolled = false;
      pane.el.scrollTop = pane.el.scrollHeight;
      return;
    }
    if (pane.userScrolled) return;
    pane.el.scrollTop = pane.el.scrollHeight;
  }

  function print(pane, text) {
    var d = document.createElement('div');
    d.className = 'content';
    d.textContent = text;
    pane.out.appendChild(d);
    scrollBottom(pane);
    return d;
  }

  /* colored output -- html must already be escaped by the caller */
  function printHtml(pane, html) {
    var d = document.createElement('div');
    d.className = 'content';
    d.innerHTML = html;
    pane.out.appendChild(d);
    scrollBottom(pane);
    return d;
  }

  /* error output (red) */
  function printErr(pane, text) {
    var d = print(pane, text);
    d.classList.add('t-err');
    return d;
  }

  /* clickable output entries (ls: click a dir to cd into it, a file to cat it) */
  function bindClickNav(pane) {
    function cmdNode(target) {
      var node = target;
      while (node && node !== pane.out) {
        if (node.getAttribute && node.getAttribute('data-cmd')) { return node; }
        node = node.parentNode;
      }
      return null;
    }
    pane.out.addEventListener('click', function (ev) {
      var node = cmdNode(ev.target);
      if (!node) return;
      var sel = window.getSelection && window.getSelection();
      if (sel && sel.toString().length) return;
      ev.preventDefault();
      run(pane, node.getAttribute('data-cmd'));
    });
    /* data-cmd items with tabindex are keyboard reachable too */
    pane.out.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var node = cmdNode(ev.target);
      if (!node) return;
      ev.preventDefault();
      run(pane, node.getAttribute('data-cmd'));
    });
  }

  function printPrompt(pane, cmdText) {
    var d = document.createElement('div');
    d.className = 'prompt';
    d.innerHTML = '<span class="user">visitor@rhjddjdbc</span>' +
      '<span class="path">:' + promptString(pane) + '$&nbsp;</span>' + escapeHtml(cmdText);
    pane.out.appendChild(d);
    scrollBottom(pane);
  }

  function setInput(pane, value) {
    pane.input.value = value;
    pane.mirror.innerHTML = highlightInput(value);
  }

  /* ============ BOOT ANIMATION ============ */
  function finishBoot(pane) {
    pane.inputLine.classList.add('ready');
    pane.input.focus();
    scrollBottom(pane, true);
  }

  function bootAnimate(pane) {
    var sections = Array.prototype.slice.call(pane.out.querySelectorAll('#boot > .section'));
    if (reduceMotion || !sections.length) { finishBoot(pane); return; }

    sections.forEach(function (s) { s.classList.add('boot-pending'); });

    var i = 0;
    function next() {
      if (i >= sections.length) { finishBoot(pane); return; }
      var s = sections[i++];
      s.classList.remove('boot-pending');
      s.classList.add('boot-typing');
      var p = s.querySelector('.prompt');
      if (!p) { s.classList.remove('boot-typing'); setTimeout(next, 120); return; }

      var full = p.textContent;
      p.textContent = '';
      var j = 0;
      var t = setInterval(function () {
        j += 1;
        p.textContent = full.slice(0, j);
        if (j >= full.length) {
          clearInterval(t);
          s.classList.remove('boot-typing');
          setTimeout(next, 140);
        }
      }, 20);
    }
    next();
  }

  /* post page: the article (#post-body) is rendered inside the same
     .terminal element, above the appended shell */
  function isPostPage() {
    return !!(document.getElementById && document.getElementById('post-body'));
  }

  /* small boot sequence for the single-page shells (blog / post):
     two typed sections, then the ready hint -- reduced motion skips it */
  function bootSingle(pane) {
    var reduce = typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* on the post page a whoami/pwd boot would sit below the article and
       scroll it out of view -> skip straight to the ready hint */
    if (isPostPage()) { finishSingle(pane); return; }
    var boot = document.createElement('div');
    boot.id = 'boot';
    var sections = [];
    function addSection(promptText, contentText) {
      var s = document.createElement('div');
      s.className = 'section';
      s.innerHTML = '<div class="prompt">' + escapeHtml(promptText) + '</div>' +
        '<div class="content">' + escapeHtml(contentText) + '</div>';
      boot.appendChild(s);
      sections.push(s);
    }
    addSection('$ whoami', 'visitor@rhjddjdbc');
    addSection('$ pwd', '~' + (pane.pagePath ? '/' + pane.pagePath : ''));
    pane.out.appendChild(boot);

    if (reduce) { finishSingle(pane); return; }
    sections.forEach(function (s) { s.classList.add('boot-pending'); });
    var i = 0;
    function next() {
      if (i >= sections.length) { finishSingle(pane); return; }
      var s = sections[i++];
      s.classList.remove('boot-pending');
      var p = s.querySelector('.prompt');
      if (!p) { setTimeout(next, 120); return; }
      var full = p.textContent;
      p.textContent = '';
      var j = 0;
      var t = setInterval(function () {
        if (!panes[pane.id]) { clearInterval(t); return; }
        j += 1;
        p.textContent = full.slice(0, j);
        if (j >= full.length) {
          clearInterval(t);
          setTimeout(next, 140);
        }
      }, 20);
    }
    next();
  }

  function finishSingle(pane) {
    var boot = pane.out.querySelector('#boot');
    if (boot && boot.parentNode) { boot.parentNode.removeChild(boot); }
    printHtml(pane, '<span class="t-dim">type "help" for commands | this shell runs on every page</span>');
    pane.inputLine.classList.add('ready');
    if (isPostPage()) {
      /* keep the view on the article: no forced scroll to the shell and no
         input focus (focusing would scroll the hidden bottom input into view) */
      pane.el.scrollTop = 0;
      return;
    }
    pane.input.focus();
    scrollBottom(pane, true);
  }

  /* ============ ANIMATIONS (matrix / install) ============ */
  var matrixTimer = null;
  var matrixEl = null;
  var matrixPaneId = null;
  var matrixFrames = 0;
  var installTimer = null;
  var installEl = null;

  function stopMatrix() {
    if (matrixTimer) { clearInterval(matrixTimer); matrixTimer = null; }
    if (matrixEl && matrixEl.parentNode) { matrixEl.parentNode.removeChild(matrixEl); }
    matrixEl = null;
    matrixPaneId = null;
  }

  function stopInstall() {
    if (installTimer) { clearInterval(installTimer); installTimer = null; }
    installEl = null;
  }

  /* one Ctrl+C / clear stops everything that moves */
  function stopAnims() {
    stopRick();
    stopMatrix();
    stopInstall();
  }

  function startMatrix(pane) {
    if (matrixTimer) return;
    stopRick();
    print(pane, 'entering the matrix ... (Ctrl+C or clear to exit)');
    var el = document.createElement('div');
    el.className = 'content matrix';
    pane.out.appendChild(el);
    matrixEl = el;
    matrixPaneId = pane.id;
    matrixFrames = 0;
    var chars = '01<>{}[]()$#*+=-;:./\\|'.split('');
    function frame() {
      if (!panes[pane.id]) { stopMatrix(); return; }
      var rows = [];
      for (var r = 0; r < 14; r++) {
        var row = '';
        for (var c = 0; c < 62; c++) {
          row += Math.random() < 0.45 ? chars[(Math.random() * chars.length) | 0] : ' ';
        }
        rows.push(row);
      }
      if (matrixEl) { matrixEl.textContent = rows.join('\n'); }
      scrollBottom(pane);
      matrixFrames += 1;
      if (matrixFrames > 120) { stopMatrix(); }
    }
    frame();
    matrixTimer = setInterval(frame, 90);
  }

  function progressBar(pct) {
    var n = Math.round(pct / 5);
    var s = '';
    for (var i = 0; i < 20; i++) { s += i < n ? '#' : '-'; }
    return s;
  }

  function startInstall(pane, proj) {
    stopInstall();
    print(pane, 'installing ' + proj.name + ' from ' + proj.url + ' ...');
    var el = document.createElement('div');
    el.className = 'content';
    pane.out.appendChild(el);
    installEl = el;
    var pct = 0;
    installTimer = setInterval(function () {
      if (!panes[pane.id]) { stopInstall(); return; }
      pct += 5 + ((Math.random() * 10) | 0);
      if (pct >= 100) {
        pct = 100;
        stopInstall();
        if (installEl) { installEl.textContent = '[' + progressBar(100) + '] 100%  done.'; }
        print(pane, 'installed. (not really -- grab it at ' + proj.url + ')');
        installEl = null;
      } else if (installEl) {
        installEl.textContent = '[' + progressBar(pct) + '] ' + pct + '%  cloning ' + proj.name + ' ...';
      }
      scrollBottom(pane);
    }, 120);
  }

  /* ============ COMMANDS ============ */
  function neofetch(pane) {
    var logo = [
      '                   -`          ',
      '                  .o+`         ',
      '                 `ooo/         ',
      '                `+oooo:        ',
      '               `+oooooo:       ',
      '               -+oooooo+:      ',
      '             `/:-:++oooo+:     ',
      '            `/++++/+++++++:    ',
      '           `/++++++++++++++:   ',
      '          `/+++ooooooooooooo/` ',
      '         ./ooosssso++osssssso+`',
      '        .oossssso-````/ossssss+`',
      '       -osssssso.      :ssssssso.',
      '      :osssssss/        osssso+++.',
      '     /ossssssss/        +ssssooo/-',
      '   `/ossssso+/:-        -:/+osssso+-',
      '  `+sso+:-`                 `.-/+oso:',
      ' `++:.                           `-/+/',
      ' .`                                 `/'
    ];
    var up = Math.floor((Date.now() - loadTime) / 1000);
    var upStr = Math.floor(up / 60) + 'm ' + (up % 60) + 's';
    var info = [
      'visitor@rhjddjdbc',
      '-----------------',
      'OS:       Arch Linux x86_64 (btw)',
      'Kernel:   6.12.4-arch1-1',
      'Uptime:   ' + upStr,
      'Packages: 42 (explicit), 0 orphans',
      'WM:       hyperterm.js (dwindle)',
      'Shell:    zsh',
      'Editor:   vim',
      'Panes:    ' + Object.keys(panes).length,
      'Vim mode: ' + (vimMode ? 'on' : 'off'),
      'Theme:    ' + currentTheme
    ];
    var rows = [];
    var n = Math.max(logo.length, info.length);
    for (var i = 0; i < n; i++) {
      var logoPart = (logo[i] || '').padEnd(37);
      var infoPart = info[i] || '';
      var ci = infoPart.indexOf(':');
      if (i === 0) {
        rows.push('<span class="accent">' + escapeHtml(logoPart) + escapeHtml(infoPart) + '</span>');
      } else if (i === 1) {
        rows.push('<span class="t-dim">' + escapeHtml(logoPart) + escapeHtml(infoPart) + '</span>');
      } else if (ci !== -1) {
        rows.push(escapeHtml(logoPart) +
          '<span class="t-dim">' + escapeHtml(infoPart.slice(0, ci + 1)) + '</span>' +
          '<span class="t-ok">' + escapeHtml(infoPart.slice(ci + 1)) + '</span>');
      } else {
        rows.push(escapeHtml(logoPart) + escapeHtml(infoPart));
      }
    }
    printHtml(pane, rows.join('\n'));
  }

  function banner(pane) {
    var title = ' rhjddjdbc - dev & security terminal ';
    var line  = '-'.repeat(title.length);
    print(pane, '+' + line + '+\n|' + title + '|\n+' + line + '+');
  }

  function clearScreen(pane) {
    stopAnims();
    pane.out.innerHTML = '';
    scrollBottom(pane, true);
  }

  /* ============ RICKROLL ============ */
  var rickFrames = null;
  var rickTimer = null;
  var rickIdx = 0;
  var rickEl = null;
  var rickPaneId = null;

  function loadRick(cb) {
    if (rickFrames) { cb(true); return; }
    var s = document.createElement('script');
    s.src = 'assets/rick.js';
    s.onload = function () {
      rickFrames = (typeof window.RICK_FRAMES !== 'undefined') ? window.RICK_FRAMES : null;
      cb(!!rickFrames);
    };
    s.onerror = function () { cb(false); };
    document.head.appendChild(s);
  }

  function stopRick() {
    if (rickTimer) { clearInterval(rickTimer); rickTimer = null; }
    if (rickEl && rickEl.parentNode) { rickEl.parentNode.removeChild(rickEl); }
    rickEl = null;
    rickPaneId = null;
  }

  function playRick(pane) {
    if (rickTimer) { return; } // already playing somewhere
    print(pane, '[sudo] password for visitor: ******');
    print(pane, 'authentication failed... deploying countermeasure');
    loadRick(function (ok) {
      if (!ok || !panes[pane.id]) { print(pane, 'rick.js failed to load (offline?). you were spared.'); return; }
      var el = document.createElement('div');
      el.className = 'content rick';
      pane.out.appendChild(el);
      rickEl = el;
      rickPaneId = pane.id;
      print(pane, 'ascii art: J.S - github.com/johnsoupir/ASCII_Rickroll');
      print(pane, 'press Ctrl+C or type clear to abort');
      rickIdx = 0;
      el.textContent = rickFrames[0];
      scrollBottom(pane, true);
      rickTimer = setInterval(function () {
        rickIdx = (rickIdx + 1) % rickFrames.length;
        if (rickEl) { rickEl.textContent = rickFrames[rickIdx]; }
        if (panes[pane.id]) { scrollBottom(pane); }
        if (rickIdx === rickFrames.length - 1) { stopRick(); }
      }, 115);
    });
  }

  /* ============ RUN ============ */
  function run(pane, line) {
    printPrompt(pane, line);
    if (!line.trim()) return;

    /* !! repeats the last real command */
    if (line.trim() === '!!') {
      var prev = '';
      for (var hi = pane.history.length - 1; hi >= 0; hi--) {
        if (pane.history[hi].trim() !== '!!') { prev = pane.history[hi]; break; }
      }
      if (!prev) { print(pane, '!!: no previous command in history'); return; }
      print(pane, prev);
      run(pane, prev);
      return;
    }

    pane.history.push(line);
    pane.histIdx = pane.history.length;
    pane.histPrefix = '';
    saveHistory(pane.history);

    var parts = line.trim().split(/\s+/);
    var cmd = parts[0].toLowerCase();
    var args = parts.slice(1);

    /* expand aliases (history keeps what the user actually typed) */
    if (ALIASES[cmd]) {
      line = ALIASES[cmd] + (args.length ? ' ' + args.join(' ') : '');
      parts = line.trim().split(/\s+/);
      cmd = parts[0].toLowerCase();
      args = parts.slice(1);
    }

    switch (cmd) {
      case 'help': {
        var helpText =
          'commands:\n' +
          '  help              this text\n' +
          '  whoami            who you are on this site\n' +
          '  about             short bio + tools\n' +
          '  ls [dir] [-l]     list directory (-l = posts with titles)\n' +
          '  cd <dir>          change directory (projects | fun | posts | .. | ~ | blog)\n' +
          '  pwd               print working directory\n' +
          '  cat <file>        print a file -- cat posts/x.md reads it right here\n' +
          '  open <name>       open a post / project on github / the blog\n' +
          '  blog              open the blog\n' +
          '  home              back to the start page\n' +
          '  tree              directory tree from here\n' +
          '  find <pattern>    search file names + post titles\n' +
          '  grep <pat> [f]    search about, tools, projects and post titles\n' +
          '  theme <t>         dracula | green | amber | cyan | white |\n' +
          '                    nord | tokyo-night | monokai | solarized\n' +
          '  neofetch          system info\n' +
          '  banner | date | echo | history [query] | clear | pwd | uname\n' +
          '  github            open github profile\n' +
          '  memes             meme file manager (TUI: j/k, enter, h, o, q)\n' +
          '  fortune           random tech wisdom\n' +
          '  cowsay <text>     a cow says it\n' +
          '  matrix            enter the matrix\n' +
          '  install <proj>    fake package install with progress bar\n' +
          '  touch | mkdir | rm    edit the session filesystem (resets on reload)\n' +
          '  sudo              try it :)\n' +
          'aliases:\n' +
          '  q=exit  c=clear  h=help  ..=cd ..  ~=cd ~  back=cd ..  !!=repeat last\n' +
          'window management (i3/hyprland style):\n' +
          '  split             new terminal pane          (mod=Alt+Enter)\n' +
          '  close             close this pane            (mod=Alt+Shift+Q)\n' +
          '  focus <h|j|k|l>   focus neighbor pane        (mod=Alt+h/j/k/l)\n' +
          '  fullscreen        toggle fullscreen          (mod=Alt+f)\n' +
          '  exit              close this pane\n' +
          'vim:\n' +
          '  vim [on|off]      Esc = normal mode, i = insert, hjkl = focus\n' +
          '                    panes, s = split, x/q = close, o = split+insert\n' +
          'keys: Tab completes | arrow-up/down history (prefix aware)\n' +
          '      Ctrl+L clear | Ctrl+C abort';
        printHtml(pane, helpText.split('\n').map(function (l) {
          var m = l.match(/^  (\S+)/);
          if (m && m[1].indexOf('=') === -1) {
            return '  <span class="accent">' + m[1] + '</span>' + escapeHtml(l.slice(2 + m[1].length));
          }
          return escapeHtml(l);
        }).join('\n'));
        break;
      }

      case 'whoami':
        print(pane,
          'visitor@rhjddjdbc - you found the terminal.\n' +
          'try "ls projects" or "blog"');
        break;

      case 'about':
        print(pane, ABOUT);
        break;

      case 'ls': {
        var flags = args.filter(function (a) { return a.charAt(0) === '-'; });
        var posArgs = args.filter(function (a) { return a.charAt(0) !== '-'; });
        var longList = flags.indexOf('-l') !== -1 || flags.indexOf('--titles') !== -1;
        var lsTarget = posArgs[0];
        var lsDir;
        if (!lsTarget) {
          lsDir = dirAt(pane.cwd);
        } else {
          var lr = normalizePath(pane.cwd, lsTarget);
          lsDir = lr.err ? null : dirAt(lr.path);
        }
        if (!lsDir) {
          print(pane, "ls: cannot access '" + (lsTarget || '') + "': no such file or directory");
          break;
        }
        var names = Object.keys(lsDir.entries).map(function (n) {
          var e = lsDir.entries[n];
          /* cd-able pages (goto) show like directories */
          var dirLike = e.type === 'dir' || (e.goto && n.indexOf('.') === -1);
          var disp = dirLike ? n + '/' : n;
          var cmd = dirLike ? 'cd ' + n : 'cat ' + n;
          return '<span class="t-link' + (dirLike ? ' accent' : '') +
            '" data-cmd="' + escapeHtml(cmd) + '">' + escapeHtml(disp) + '</span>';
        });
        if (longList && lsDir === FS_ROOT.entries.posts && Object.keys(POST_TITLES).length) {
          var lines2 = Object.keys(lsDir.entries).map(function (n) {
            var t = POST_TITLES[n] || '';
            var e2 = lsDir.entries[n];
            var dirLike2 = e2.type === 'dir' || (e2.goto && n.indexOf('.') === -1);
            var disp2 = dirLike2 ? n + '/' : n;
            var cmd2 = dirLike2 ? 'cd ' + n : 'cat ' + n;
            return '<span class="t-link" data-cmd="' + escapeHtml(cmd2) + '">' +
              escapeHtml(disp2) + '</span>' +
              (t ? '   <span class="t-dim"># ' + escapeHtml(t) + '</span>' : '');
          });
          printHtml(pane, lines2.join('\n'));
        } else {
          printHtml(pane, names.length ? names.join('  ') : '(empty)');
        }
        break;
      }

      case 'tree': {
        var startDir = dirAt(pane.cwd);
        if (!startDir) { print(pane, 'tree: not a directory'); break; }
        var out = [cwdString(pane.cwd) + '/'];
        (function walk(dir, prefix) {
          var ns = Object.keys(dir.entries);
          ns.forEach(function (n, i) {
            var node = dir.entries[n];
            var last = i === ns.length - 1;
            out.push(prefix + (last ? '`-- ' : '|-- ') + n +
              (node.type === 'dir' || node.goto ? '/' : ''));
            if (node.type === 'dir') { walk(node, prefix + (last ? '    ' : '|   ')); }
          });
        })(startDir, '');
        print(pane, out.join('\n'));
        break;
      }

      case 'find': {
        if (!args[0]) { print(pane, 'usage: find <pattern>   (searches names from the current directory + post titles)'); break; }
        var q2 = args.join(' ').toLowerCase();
        var hits = [];
        (function walk2(dir, path) {
          Object.keys(dir.entries).forEach(function (n) {
            var node = dir.entries[n];
            var p = path.concat([n]).join('/');
            if (n.toLowerCase().indexOf(q2) !== -1) {
              hits.push(p + (node.type === 'dir' || node.goto ? '/' : ''));
            }
            if (node.type === 'dir') { walk2(node, path.concat([n])); }
          });
        })(dirAt(pane.cwd), pane.cwd);
        Object.keys(POST_TITLES).forEach(function (f) {
          if (POST_TITLES[f].toLowerCase().indexOf(q2) !== -1 &&
              hits.indexOf('posts/' + f) === -1) {
            hits.push('posts/' + f + '   # ' + POST_TITLES[f]);
          }
        });
        print(pane, hits.length ? hits.join('\n') : "find: no matches for '" + q2 + "'");
        break;
      }

      case 'grep': {
        if (!args[0]) { print(pane, 'usage: grep <pattern> [file]   (searches about, tools, projects and post titles)'); break; }
        var pat = args[0].toLowerCase();
        var gtarget = args[1] ? args.slice(1).join(' ').toLowerCase() : '';
        var gout = [];
        function scan(name, text) {
          if (gtarget && name.toLowerCase().indexOf(gtarget) === -1) return;
          String(text).split('\n').forEach(function (l) {
            if (l.toLowerCase().indexOf(pat) !== -1) { gout.push(name + ': ' + l.trim()); }
          });
        }
        scan('about.txt', ABOUT);
        scan('tools.txt', TOOLS_BLOCK);
        PROJECTS.forEach(function (p) {
          scan(p.name, '[' + p.tag + '][' + p.lang + '] ' + p.name + '\n' + p.desc + '\n' + p.url);
        });
        Object.keys(POST_TITLES).forEach(function (f) {
          scan('posts/' + f, POST_TITLES[f]);
        });
        print(pane, gout.length ? gout.slice(0, 40).join('\n') : "grep: no matches for '" + pat + "'");
        break;
      }

      case 'cd': {
        var cdTarget = args[0] || '~';
        var cr = normalizePath(pane.cwd, cdTarget);
        if (cr.err || cr.path === null) {
          printErr(pane, "cd: no such file or directory: " + (cr.err || cdTarget));
          break;
        }
        if (!dirAt(cr.path)) {
          /* internal pages (blog, posts/*.md): cd navigates to them */
          var gotoNode = lookupFile(pane.cwd, cdTarget.replace(/\/+$/, ''));
          if (gotoNode && gotoNode.type === 'file' && gotoNode.goto) {
            gotoNode.open(pane);
            break;
          }
          printErr(pane, 'cd: not a directory: ' + cdTarget);
          break;
        }
        /* cd .. above the home dir walks back through the page path:
           post page (~/blog/posts) -> blog page (~/blog) -> start page (~).
           cd ~ always jumps to the start page. */
        var cdIsHome = (cdTarget === '~' || cdTarget === '~/');
        if (pane.cwd.length === 0 && cr.path.length === 0 &&
            (cdIsHome || cdTarget.indexOf('..') !== -1)) {
          if (!wm) {
            var segs = pane.pagePath ? pane.pagePath.split('/').filter(Boolean) : [];
            if (!cdIsHome) {
              /* one pop per ".." typed (clamped at the start page) */
              var ups = cdTarget.split('/').filter(function (s) { return s === '..'; }).length;
              for (var u = 0; u < ups && segs.length; u++) { segs.pop(); }
            } else {
              segs = [];
            }
            var url = segs.length === 0 ? 'index.html'
              : (segs.length === 1 && segs[0] === 'blog' ? 'blog.html' : null);
            if (url) {
              print(pane, 'returning to ' + (segs.length ? '~/' + segs.join('/') : 'the start page') + ' ...');
              window.location.href = url;
              break;
            }
            /* no page for the parent: only move the prompt */
            pane.pagePath = segs.join('/');
            updatePrompt(pane);
            break;
          }
          print(pane, 'cd: ~ is the start page (index.html). you are already home.');
          break;
        }
        pane.cwd = cr.path;
        updatePrompt(pane);
        break;
      }

      case 'cat': {
        if (!args[0]) { printErr(pane, 'cat: missing file operand'); break; }
        var catNode = lookupFile(pane.cwd, args[0]);
        if (!catNode) { printErr(pane, 'cat: ' + args[0] + ': no such file or directory'); break; }
        if (catNode.type === 'dir') { printErr(pane, 'cat: ' + args[0] + ': Is a directory'); break; }
        catNode.cat(pane);
        break;
      }

      case 'open': {
        if (!args[0]) { print(pane, 'open: missing operand. try: ls'); break; }
        var openNode = lookupFile(pane.cwd, args[0]);
        if (!openNode) { print(pane, 'open: no such file: ' + args[0]); break; }
        if (openNode.type === 'dir') { print(pane, 'open: ' + args[0] + ': Is a directory'); break; }
        if (openNode.open) { openNode.open(pane); }
        else { openNode.cat(pane); }
        break;
      }

      case 'blog':
        print(pane, 'opening blog ...');
        window.location.href = 'blog.html';
        break;

      case 'home':
        if (!wm) {
          print(pane, 'returning to the start page ...');
          window.location.href = 'index.html';
        } else {
          pane.cwd = [];
          updatePrompt(pane);
          print(pane, 'you are home. (this is index.html)');
        }
        break;

      case 'fortune': {
        var fortunes = [
          'it works on my machine. ship the machine.',
          'there are 10 types of people: those who understand binary and those who dont.',
          'rm -rf / -- the ultimate spring cleaning. do not try this at home.',
          'real programmers count from 0.',
          'a commit a day keeps the merge conflicts away.',
          'vim users never die. they just escape.',
          'the cloud is just someone elses computer.',
          'sudo make me a sandwich.',
          'there is no place like 127.0.0.1',
          'rebooting is the sincerest form of debugging.',
          'segfaults build character.',
          'it is not a bug, it is an undocumented feature.',
          'programming is 10% writing code and 90% figuring out why it does not work.',
          'keep your friends close and your dotfiles closer.'
        ];
        printHtml(pane, '<span class="t-quote">' +
          escapeHtml(fortunes[(Math.random() * fortunes.length) | 0]) + '</span>');
        break;
      }

      case 'cowsay': {
        var msg = args.join(' ') || 'moo';
        var edge = ' ' + new Array(msg.length + 3).join('_');
        print(pane,
          edge + '\n' +
          '< ' + msg + ' >\n' +
          ' ' + new Array(msg.length + 3).join('-') + '\n' +
          '        \\   ^__^\n' +
          '         \\  (oo)\\_______\n' +
          '            (__)\\       )\\/\\\n' +
          '                ||----w |\n' +
          '                ||     ||');
        break;
      }

      case 'matrix':
        startMatrix(pane);
        break;

      case 'install': {
        if (!args[0]) { print(pane, 'usage: install <project>   (try: install elf_fuzzer)'); break; }
        var proj = null;
        PROJECTS.forEach(function (p) {
          if (p.name.toLowerCase() === args[0].toLowerCase()) { proj = p; }
        });
        if (!proj) { printErr(pane, 'install: no such project: ' + args[0] + '  (try: ls projects)'); break; }
        startInstall(pane, proj);
        break;
      }

      case 'touch': {
        if (!args[0]) { print(pane, 'touch: missing file operand'); break; }
        var tDir = dirAt(pane.cwd);
        if (!tDir) { print(pane, 'touch: cannot create here'); break; }
        if (tDir.entries[args[0]]) { print(pane, 'touch: ' + args[0] + ' already exists'); break; }
        tDir.entries[args[0]] = {
          type: 'file',
          cat: function (p2) { print(p2, '(empty file)'); }
        };
        print(pane, 'created ' + args[0] + '  (session only -- reload resets everything)');
        break;
      }

      case 'mkdir': {
        if (!args[0]) { print(pane, 'mkdir: missing operand'); break; }
        var mDir = dirAt(pane.cwd);
        if (!mDir) { print(pane, 'mkdir: cannot create here'); break; }
        if (mDir.entries[args[0]]) { print(pane, 'mkdir: ' + args[0] + ' already exists'); break; }
        mDir.entries[args[0]] = { type: 'dir', entries: {} };
        print(pane, 'created ' + args[0] + '/  (session only -- reload resets everything)');
        break;
      }

      case 'rm': {
        if (!args[0]) { printErr(pane, 'rm: missing operand'); break; }
        var rDir = dirAt(pane.cwd);
        if (!rDir || !rDir.entries[args[0]]) {
          printErr(pane, 'rm: cannot remove ' + args[0] + ': no such file or directory');
          break;
        }
        if (rDir.entries[args[0]].type === 'dir') {
          printErr(pane, 'rm: ' + args[0] + ': is a directory (and rm -rf is where i draw the line)');
          break;
        }
        delete rDir.entries[args[0]];
        print(pane, 'removed ' + args[0] + '  (session only -- reload resets everything)');
        break;
      }

      case 'pwd':
        var pwdStr = (!pane.cwd.length && pane.pagePath)
          ? '/home/visitor/' + pane.pagePath
          : '/home/visitor' + (pane.cwd.length ? '/' + pane.cwd.join('/') : '');
        printHtml(pane, '<span class="t-ok">' + escapeHtml(pwdStr) + '</span>');
        break;

      case 'theme':
        if (!args[0] || !applyTheme(args[0])) {
          print(pane, 'usage: theme <dracula|green|amber|cyan|white|nord|tokyo-night|monokai|solarized>');
        } else {
          print(pane, 'theme set to ' + currentTheme);
        }
        break;

      case 'neofetch':
        neofetch(pane);
        break;

      case 'banner':
        banner(pane);
        break;

      case 'date':
        print(pane, new Date().toString());
        break;

      case 'echo':
        print(pane, args.join(' '));
        break;

      case 'history':
        var hq = args.join(' ').toLowerCase();
        var hlist = pane.history
          .map(function (h, idx) { return String(idx + 1).padStart(3) + '  ' + h; })
          .filter(function (l) { return !hq || l.toLowerCase().indexOf(hq) !== -1; });
        print(pane, hlist.length ? hlist.join('\n') : 'history: empty' + (hq ? ' (no match for \'' + hq + '\')' : ''));
        break;

      case 'clear':
        clearScreen(pane);
        break;

      case 'uname':
        print(pane, 'HyperTerm 1.0 hyperterm.js dwindle x86_64 (Arch btw)');
        break;

      case 'sudo':
        if (!args[0]) { print(pane, 'usage: sudo <command>'); }
        else { playRick(pane); }
        break;

      case 'memes':
        openMemeFM(pane);
        break;

      case 'github':
        print(pane, 'opening github ...');
        window.open('https://github.com/rhjddjdbc', '_blank');
        break;

      case 'split':
        if (!tree) { print(pane, 'split: one terminal per page here. open index.html for the full WM.'); break; }
        splitFocused();
        break;

      case 'close':
        if (!tree) { print(pane, 'close: nothing to close on this page.'); break; }
        closePane(pane.id);
        break;

      case 'focus': {
        if (!tree) { print(pane, 'focus: only one terminal on this page. open index.html for the full WM.'); break; }
        var d = (args[0] || '').toLowerCase();
        var dirMap = { h: 'h', j: 'j', k: 'k', l: 'l', left: 'h', down: 'j', up: 'k', right: 'l' };
        if (dirMap[d]) { focusDir(dirMap[d]); }
        else { print(pane, 'usage: focus <h|j|k|l|left|down|up|right>'); }
        break;
      }

      case 'fullscreen':
        toggleFullscreen();
        break;

      case 'vim':
        if (!args[0]) { vimMode = !vimMode; }
        else if (args[0] === 'on') { vimMode = true; }
        else if (args[0] === 'off') { vimMode = false; if (pane.mode === 'normal') enterInsert(pane); }
        else { print(pane, 'usage: vim [on|off]'); break; }
        print(pane, 'vim mode ' + (vimMode
          ? 'enabled - Esc = normal mode, i = insert, hjkl = focus panes'
          : 'disabled'));
        updateStatus();
        break;

      case 'exit':
        if (!tree) { print(pane, 'exit: this is the page terminal. close the tab yourself. :)'); break; }
        if (Object.keys(panes).length > 1) { closePane(pane.id); }
        else { print(pane, 'this is the last pane. close the tab yourself. :)'); }
        break;

      default: {
        var best = null;
        var bestD = 3;
        COMMANDS.forEach(function (c) {
          var d2 = lev(cmd, c);
          if (d2 < bestD) { bestD = d2; best = c; }
        });
        printErr(pane, cmd + ': command not found.' +
          (best ? ' did you mean "' + best + '"?' : ' try "help"'));
      }
    }
  }

  /* ============ TAB COMPLETION ============ */
  function complete(pane) {
    var value = pane.input.value;
    var parts = value.split(/\s+/);
    var pool;
    var fragment;
    if (parts.length <= 1) {
      pool = COMMANDS;
      fragment = parts[0] || '';
    } else if (parts[0].toLowerCase() === 'theme') {
      pool = Object.keys(THEMES);
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'vim') {
      pool = ['on', 'off'];
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'focus') {
      pool = ['h', 'j', 'k', 'l'];
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'cd') {
      var cdFrag = parts[parts.length - 1];
      pool = completeInDir(pane.cwd, cdFrag, function (n) { return n.type === 'dir' || n.goto; }, true);
      if (cdFrag.indexOf('/') === -1) {
        pool = pool.concat(['..', '~'].filter(function (x) { return x.indexOf(cdFrag) === 0; }));
      }
      fragment = cdFrag;
    } else if (parts[0].toLowerCase() === 'ls') {
      pool = completeInDir(pane.cwd, parts[parts.length - 1], function (n) { return n.type === 'dir' || n.goto; }, true);
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'cat' || parts[0].toLowerCase() === 'open') {
      pool = completeInDir(pane.cwd, parts[parts.length - 1], function (n) { return n.type === 'file'; }, false);
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'install') {
      pool = PROJECTS.map(function (p) { return p.name; });
      fragment = parts[parts.length - 1];
    } else if (parts[0].toLowerCase() === 'find' || parts[0].toLowerCase() === 'grep') {
      pool = completeInDir(pane.cwd, parts[parts.length - 1], function () { return true; }, true);
      fragment = parts[parts.length - 1];
    } else {
      return;
    }
    var matches = pool.filter(function (c) {
      return c.indexOf(fragment) === 0;
    });
    if (matches.length === 1) {
      parts[parts.length - 1] = matches[0];
      setInput(pane, parts.join(' '));
    } else if (matches.length > 1) {
      print(pane, matches.join('  '));
    }
  }

  /* ============ VIM MODES ============ */
  function enterNormal(pane) {
    pane.mode = 'normal';
    pane.inputLine.classList.add('normal-mode');
    updateStatus();
  }

  function enterInsert(pane) {
    pane.mode = 'insert';
    pane.inputLine.classList.remove('normal-mode');
    updateStatus();
    pane.input.focus();
  }

  /* ============ KEYS ============ */
  function onKey(pane, e) {
    /* mod (Alt) combos belong to the WM, not the shell */
    if (e.altKey) return;

    /* vim normal mode: navigation only */
    if (vimMode && pane.mode === 'normal') {
      var k = e.key.toLowerCase();
      if (k === 'h') { e.preventDefault(); focusDir('h'); return; }
      if (k === 'j') { e.preventDefault(); focusDir('j'); return; }
      if (k === 'k') { e.preventDefault(); focusDir('k'); return; }
      if (k === 'l') { e.preventDefault(); focusDir('l'); return; }
      if (k === 's') { e.preventDefault(); splitFocused(); return; }
      if (k === 'x' || k === 'q') { e.preventDefault(); closePane(pane.id); return; }
      if (k === 'i' || k === 'a') { e.preventDefault(); enterInsert(pane); return; }
      if (k === 'o') { e.preventDefault(); splitFocused(); return; }
      if (k === 'escape') { e.preventDefault(); enterInsert(pane); return; }
      e.preventDefault(); // swallow everything else in normal mode
      return;
    }

    if (e.key === 'Escape' && vimMode) { e.preventDefault(); enterNormal(pane); return; }

    if (e.key === 'Enter') {
      var line = pane.input.value;
      pane.histPrefix = '';
      setInput(pane, '');
      scrollBottom(pane, true); // a new command always snaps back to the bottom
      run(pane, line);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      /* at the bottom of history: prefix-search before plain stepping */
      if (pane.histIdx === pane.history.length) {
        var q = pane.input.value;
        if (q) {
          for (var hi = pane.history.length - 1; hi >= 0; hi--) {
            if (pane.history[hi].indexOf(q) === 0 && pane.history[hi] !== q) {
              pane.histPrefix = q;
              pane.histIdx = hi;
              setInput(pane, pane.history[hi]);
              return;
            }
          }
          return; // no match: keep what was typed
        }
      }
      if (pane.histIdx > 0) {
        pane.histIdx -= 1;
        setInput(pane, pane.history[pane.histIdx] || '');
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (pane.histIdx < pane.history.length - 1) {
        pane.histIdx += 1;
        setInput(pane, pane.history[pane.histIdx] || '');
      } else {
        pane.histIdx = pane.history.length;
        setInput(pane, pane.histPrefix || '');
        pane.histPrefix = '';
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      complete(pane);
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      clearScreen(pane);
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      stopAnims();
      print(pane, '^C');
      return;
    }
  }

  /* i3 / hyprland style global keys: mod = Alt */
  var DIR_KEYS = {
    h: 'h', j: 'j', k: 'k', l: 'l',
    ArrowLeft: 'h', ArrowDown: 'j', ArrowUp: 'k', ArrowRight: 'l'
  };

  document.addEventListener('keydown', function (e) {
    if (!wm) return; // no WM on blog / post pages
    if (!e.altKey || e.ctrlKey) return;
    if (e.shiftKey) {
      if (e.key === 'Q' || e.key === 'q') { e.preventDefault(); closePane(focusedId); }
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); splitFocused(); return; }
    if (DIR_KEYS[e.key]) { e.preventDefault(); focusDir(DIR_KEYS[e.key]); return; }
    if (e.key === 'f') { e.preventDefault(); toggleFullscreen(); return; }
  });

  /* ============ START ============ */
  createPane({ boot: true, silent: true });

})();
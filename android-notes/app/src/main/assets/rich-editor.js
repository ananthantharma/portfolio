// Edits a note's own HTML in place: whatever isn't touched (tables, colours, pictures,
// drawings, checklists) is saved back exactly as it was. Talks to the app only through
// window.NotesEditor: ready(html), changed(html), selection(json).
(function () {
  'use strict';
  var note = document.getElementById('note');
  var bridge = window.NotesEditor;
  var timer = null;
  document.execCommand('defaultParagraphSeparator', false, 'p');
  document.execCommand('styleWithCSS', false, false);

  function html() { return note.innerHTML; }

  // Checklist items present when the note opened; any other is new and starts unticked
  var known = new WeakSet();
  note.querySelectorAll('li[role="checkbox"]').forEach(function (li) { known.add(li); });

  // The browser's list commands don't know about checklists: keep them apart from plain lists
  function tidyLists() {
    note.querySelectorAll('li[role="checkbox"]').forEach(function (li) {
      if (known.has(li)) return;
      known.add(li);
      li.setAttribute('aria-checked', 'false');
      li.classList.add('lex-check'); li.classList.remove('lex-check-on');
    });
    note.querySelectorAll('ul.lex-checklist').forEach(function (ul) {
      var run = null;
      Array.prototype.slice.call(ul.children).forEach(function (li) {
        if (li.tagName !== 'LI' || li.getAttribute('role') === 'checkbox') { run = null; return; }
        // A plain item merged into a checklist: move it (and plain neighbours) into its own list
        if (!run) {
          run = document.createElement('ul');
          var rest = document.createElement('ul'); rest.className = ul.className;
          var after = li.nextSibling; var moving = [];
          while (after) { moving.push(after); after = after.nextSibling; }
          ul.parentNode.insertBefore(run, ul.nextSibling);
          moving.forEach(function (n) { rest.appendChild(n); });
          if (rest.children.length) run.parentNode.insertBefore(rest, run.nextSibling);
          run.appendChild(li);
          ul = rest;
          return;
        }
        run.appendChild(li);
      });
    });
    note.querySelectorAll('ul.lex-checklist').forEach(function (ul) { if (!ul.children.length) ul.remove(); });
  }
  function report() {
    clearTimeout(timer); timer = null;
    tidyLists();
    if (bridge) bridge.changed(html());
  }
  function soon() { clearTimeout(timer); timer = setTimeout(report, 300); }

  function block() {
    var s = window.getSelection();
    if (!s || !s.rangeCount) return '';
    var n = s.getRangeAt(0).startContainer;
    while (n && n !== note) {
      if (n.nodeType === 1) {
        var t = n.tagName.toLowerCase();
        if (/^(h[1-6]|p|li|td|th|blockquote|pre)$/.test(t)) return t;
      }
      n = n.parentNode;
    }
    return '';
  }
  function inside(tag) {
    var s = window.getSelection();
    if (!s || !s.rangeCount) return null;
    var n = s.getRangeAt(0).startContainer;
    while (n && n !== note) {
      if (n.nodeType === 1 && n.tagName.toLowerCase() === tag) return n;
      n = n.parentNode;
    }
    return null;
  }
  function selectionState() {
    if (!bridge) return;
    var b = block(), list = inside('ul') ? 'ul' : inside('ol') ? 'ol' : '';
    bridge.selection(JSON.stringify({
      bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'), strike: document.queryCommandState('strikeThrough'),
      heading: /^h[12]$/.test(b) ? b : '', list: list, link: !!inside('a')
    }));
  }

  function run(cmd, value) { note.focus(); document.execCommand(cmd, false, value); report(); selectionState(); }
  function escape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  window.editor = {
    html: html,
    bold: function () { run('bold'); },
    italic: function () { run('italic'); },
    underline: function () { run('underline'); },
    strike: function () { run('strikeThrough'); },
    heading: function (h) { run('formatBlock', block() === h ? 'p' : h); },
    bullets: function () { run('insertUnorderedList'); },
    numbers: function () { run('insertOrderedList'); },
    // The app checks the address (web or email only) before calling these
    link: function (url, text) {
      var s = window.getSelection();
      var a = inside('a');
      if (a) { a.setAttribute('href', url); report(); return; }
      if (s && !s.isCollapsed) run('createLink', url);
      else run('insertHTML', '<a href="' + escape(url) + '">' + escape(text || url) + '</a>');
    },
    unlink: function () {
      var a = inside('a');
      if (!a) return;
      var r = document.createRange(); r.selectNodeContents(a);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      run('unlink');
    },
    linkInfo: function () {
      var a = inside('a'); var s = window.getSelection();
      return JSON.stringify({ url: a ? a.getAttribute('href') || '' : '', text: a ? a.textContent : (s ? s.toString() : ''), selected: !!(s && !s.isCollapsed) });
    },
    flush: report
  };

  note.addEventListener('input', function () { tidyLists(); soon(); });
  note.addEventListener('blur', report);
  document.addEventListener('visibilitychange', report);
  document.addEventListener('selectionchange', selectionState);

  // Tapping a checklist box ticks it, as on the website
  note.addEventListener('click', function (e) {
    var li = e.target.closest && e.target.closest('li[role="checkbox"], li.lex-check');
    if (!li || !note.contains(li)) return;
    var box = li.getBoundingClientRect();
    if (e.clientX - box.left > 28) return;
    e.preventDefault();
    var on = li.getAttribute('aria-checked') !== 'true';
    li.setAttribute('aria-checked', on ? 'true' : 'false');
    li.classList.add('lex-check');
    li.classList.toggle('lex-check-on', on);
    report();
  });

  // Links don't open while editing
  note.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) e.preventDefault(); }, true);

  if (!note.innerHTML.trim()) note.innerHTML = '<p><br></p>';
  if (bridge) bridge.ready(html());
})();

/* لوح الفجر — الملف ١: حالة السبورة والتخزين
   كل حالة السبورة عبارة عن كائن JSON عادي (doc) قابل للحفظ والنقل.
   حدّ الحفظ/التحميل موجود هنا فقط: Store.serialize / Store.hydrate.
   لاحقًا لو صار في حسابات وسيرفر، يُستبدل Store المحلي بمخزن بعيد
   بنفس الدالتين (save/load) بدون تغيير بقية الكود. */
window.Lawh = window.Lawh || {};
(function (L) {
  'use strict';

  var STORAGE_KEY = 'lawh.alfajr.doc.v1-legacy';
  var DOC_VERSION = 1;
  var HISTORY_LIMIT = 40;

  function uid() {
    return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function emptyPage() {
    return { id: uid(), objects: [] };
  }

  function emptyDoc() {
    return {
      version: DOC_VERSION,
      meta: { title: 'لوح الفجر', created: Date.now(), updated: Date.now() },
      pages: [emptyPage()],
      current: 0,
      view: { scale: 1, tx: 0, ty: 0 }
    };
  }

  /* ---------- حدود الحفظ والتحميل ---------- */
  var Store = {
    key: STORAGE_KEY,

    serialize: function (doc) {
      return JSON.stringify(doc);
    },

    hydrate: function (raw) {
      var doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!doc || !Array.isArray(doc.pages) || !doc.pages.length) throw new Error('bad doc');
      // ترقية أي نسخة قديمة مستقبلًا تكون هنا
      if (doc.version !== DOC_VERSION) doc.version = DOC_VERSION;
      doc.pages.forEach(function (p) {
        if (!p.id) p.id = uid();
        if (!Array.isArray(p.objects)) p.objects = [];
      });
      doc.current = Math.min(Math.max(0, doc.current | 0), doc.pages.length - 1);
      if (!doc.view || typeof doc.view.scale !== 'number') doc.view = { scale: 1, tx: 0, ty: 0 };
      if (!doc.meta) doc.meta = { title: 'لوح الفجر', created: Date.now() };
      return doc;
    },

    save: function (doc) {
      doc.meta.updated = Date.now();
      try {
        localStorage.setItem(STORAGE_KEY, Store.serialize(doc));
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err && err.name === 'QuotaExceededError' ? 'full' : 'blocked' };
      }
    },

    load: function () {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return Store.hydrate(raw);
      } catch (err) {
        return null;
      }
    },

    clear: function () {
      try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
    }
  };

  /* ---------- الحالة الحيّة ---------- */
  var listeners = {};

  var State = {
    doc: emptyDoc(),
    tool: 'pen',
    color: '#10231b',
    sizeIndex: 1,
    dirty: false,

    on: function (evt, fn) {
      (listeners[evt] = listeners[evt] || []).push(fn);
    },
    emit: function (evt, payload) {
      (listeners[evt] || []).forEach(function (fn) { fn(payload); });
    },

    page: function () {
      return State.doc.pages[State.doc.current];
    },
    objects: function () {
      return State.page().objects;
    },
    view: function () {
      return State.doc.view;
    },

    add: function (obj) {
      State.objects().push(obj);
      State.changed();
      return obj;
    },
    remove: function (obj) {
      var list = State.objects();
      var i = list.indexOf(obj);
      if (i > -1) list.splice(i, 1);
      State.changed();
    },

    /* التغييرات: تُعلم الواجهة وتطلق الحفظ التلقائي */
    changed: function () {
      State.dirty = true;
      State.emit('change');
      if (L.Persist) L.Persist.schedule();
    }
  };

  /* ---------- التراجع والإعادة ---------- */
  var undoStack = [];
  var redoStack = [];

  var History = {
    snapshot: function () {
      undoStack.push(Store.serialize({ pages: State.doc.pages, current: State.doc.current }));
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack.length = 0;
      State.emit('history');
    },
    undo: function () {
      if (!undoStack.length) return false;
      var prev = undoStack.pop();
      redoStack.push(Store.serialize({ pages: State.doc.pages, current: State.doc.current }));
      var parsed = JSON.parse(prev);
      State.doc.pages = parsed.pages;
      State.doc.current = Math.min(parsed.current, parsed.pages.length - 1);
      State.dirty = true;
      State.emit('change');
      State.emit('history');
      if (L.Persist) L.Persist.schedule();
      return true;
    },
    redo: function () {
      if (!redoStack.length) return false;
      var next = redoStack.pop();
      undoStack.push(Store.serialize({ pages: State.doc.pages, current: State.doc.current }));
      var parsed = JSON.parse(next);
      State.doc.pages = parsed.pages;
      State.doc.current = Math.min(parsed.current, parsed.pages.length - 1);
      State.dirty = true;
      State.emit('change');
      State.emit('history');
      if (L.Persist) L.Persist.schedule();
      return true;
    },
    canUndo: function () { return undoStack.length > 0; },
    canRedo: function () { return redoStack.length > 0; },
    reset: function () { undoStack.length = 0; redoStack.length = 0; }
  };

  /* ---------- الصفحات ---------- */
  var Pages = {
    add: function () {
      History.snapshot();
      State.doc.pages.splice(State.doc.current + 1, 0, emptyPage());
      State.doc.current += 1;
      State.changed();
      return State.doc.current;
    },
    go: function (i) {
      if (i < 0 || i >= State.doc.pages.length) return false;
      State.doc.current = i;
      State.emit('change');
      State.emit('page');
      if (L.Persist) L.Persist.schedule();
      return true;
    },
    next: function () { return Pages.go(State.doc.current + 1); },
    prev: function () { return Pages.go(State.doc.current - 1); },
    clear: function () {
      History.snapshot();
      State.page().objects.length = 0;
      State.changed();
    },
    removeCurrent: function () {
      if (State.doc.pages.length === 1) { Pages.clear(); return; }
      History.snapshot();
      State.doc.pages.splice(State.doc.current, 1);
      State.doc.current = Math.max(0, State.doc.current - 1);
      State.changed();
    }
  };

  L.uid = uid;
  L.Store = Store;
  L.State = State;
  L.History = History;
  L.Pages = Pages;
  L.emptyDoc = emptyDoc;
})(window.Lawh);

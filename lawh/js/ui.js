/* لوح الفجر — الملف ٥: الواجهة والأدوات المساعدة */
window.Lawh = window.Lawh || {};
(function (L) {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var COLORS = ['#10231b', '#c99a3b', '#0b4a33', '#b4453a', '#1f4e79', '#ffffff'];
  var audioEl = null;
  var playing = null;

  /* ---------- الحفظ التلقائي ---------- */
  var Persist = {
    timer: 0,
    schedule: function () {
      clearTimeout(Persist.timer);
      Persist.timer = setTimeout(Persist.saveNow, 700);
    },
    saveNow: function () {
      var res = L.Store.save(L.State.doc);
      if (res.ok) UI.hint('تم الحفظ في هذا المتصفح');
      else if (res.reason === 'full') UI.hint('المساحة اتملّت — صدّر نسخة احتياطية');
      else UI.hint('المتصفح مش بيسمح بالحفظ هنا');
      return res;
    }
  };
  L.Persist = Persist;

  /* ---------- أدوات صغيرة ---------- */
  var UI = {
    toastTimer: 0,
    hintTimer: 0,

    toast: function (msg, ms) {
      var el = $('toast');
      el.textContent = msg;
      el.hidden = false;
      clearTimeout(UI.toastTimer);
      UI.toastTimer = setTimeout(function () { el.hidden = true; }, ms || 2600);
    },

    hint: function (msg) {
      var el = $('savedHint');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(UI.hintTimer);
      UI.hintTimer = setTimeout(function () { el.classList.remove('show'); }, 1600);
    }
  };
  L.UI = UI;

  /* ---------- الصوت: تشغيل / إيقاف مع استكمال من نفس المكان ---------- */
  var Play = {
    obj: null,
    urls: [],
    i: 0,
    token: 0,
    status: 'idle',   /* idle | loading | playing | paused */

    stateOf: function (o) {
      return (Play.obj === o) ? Play.status : 'idle';
    },

    changed: function () {
      if (L.Render) L.Render.redraw();
    },

    stop: function () {
      Play.token++;
      if (audioEl) audioEl.pause();
      Play.obj = null;
      Play.urls = [];
      Play.i = 0;
      Play.status = 'idle';
      Play.changed();
    },

    /* رقم الآية اللي بتتقرأ دلوقتي على البلوك ده */
    currentAyah: function (o) {
      if (Play.obj !== o || Play.status === 'idle' || !Play.urls.length) return 0;
      var k = Math.max(0, Math.min(Play.urls.length, Play.i) - 1);
      return Play.urls[k] ? Play.urls[k].n : 0;
    },

    progress: function (o) {
      if (Play.obj !== o || Play.status === 'idle' || !Play.urls.length) return null;
      return {
        done: Math.max(0, Math.min(Play.urls.length, Play.i)),
        total: Play.urls.length,
        n: Play.currentAyah(o)
      };
    },

    startNext: function () {
      if (!Play.obj) return;
      if (Play.i >= Play.urls.length) {
        Play.obj = null;
        Play.status = 'idle';
        Play.changed();
        UI.toast('خلصت التلاوة');
        return;
      }
      var item = Play.urls[Play.i++];
      audioEl.src = item.url;
      var pr = audioEl.play();
      Play.status = 'playing';
      Play.changed();
      if (pr && pr.catch) {
        pr.catch(function () {
          Play.status = 'paused';
          Play.changed();
          UI.toast('المتصفح منع التشغيل — اضغط الزرار تاني');
        });
      }
    },

    urlsFor: function (o) {
      if (o.type === 'ayah') {
        if (o.audio) return Promise.resolve([{ url: o.audio, n: o.numberInSurah }]);
        return L.Quran.getAyah(o.surahNumber, o.numberInSurah).then(function (it) {
          if (!it || !it.audio) throw new Error('no-audio');
          o.audio = it.audio;
          if (!o.text) o.text = it.text;
          return [{ url: o.audio, n: o.numberInSurah }];
        });
      }
      var req = (o.mode === 'page')
        ? L.Quran.getPageAudio(o.page)
        : L.Quran.getSurahAudio(o.surahNumber);
      return req.then(function (list) {
        var urls = (list || []).filter(function (a) {
          if (!a || !a.audio) return false;
          if (o.mode === 'page') return true;
          return a.n >= (o.from || 1) && a.n <= (o.to || 9999);
        }).map(function (a) { return { url: a.audio, n: a.n }; });
        if (!urls.length) throw new Error('no-audio');
        return urls;
      });
    },

    /* ضغطة واحدة على الزرار: تشغيل -> إيقاف -> استكمال من نفس المكان */
    toggle: function (o) {
      if (!o) return;
      if (!audioEl) audioEl = $('reciter');
      if (Play.obj === o) {
        if (Play.status === 'playing') {
          audioEl.pause();
          Play.status = 'paused';
          Play.changed();
          UI.toast('اتوقفت — اضغط تاني وهتكمل من نفس المكان', 2400);
          return;
        }
        if (Play.status === 'paused') {
          var pr = audioEl.play();
          Play.status = 'playing';
          Play.changed();
          if (pr && pr.catch) {
            pr.catch(function () {
              Play.status = 'paused';
              Play.changed();
              UI.toast('المتصفح منع التشغيل — اضغط الزرار تاني');
            });
          }
          return;
        }
        Play.stop();
        return;
      }
      Play.stop();
      Play.obj = o;
      Play.status = 'loading';
      Play.changed();
      var token = ++Play.token;
      UI.toast('جاري تجهيز التلاوة…');
      Play.urlsFor(o).then(function (urls) {
        if (token !== Play.token) return;
        Play.urls = urls;
        Play.i = 0;
        Play.startNext();
      }).catch(function () {
        if (token !== Play.token) return;
        Play.obj = null;
        Play.status = 'idle';
        Play.changed();
        UI.toast('التلاوة مش متاحة — محتاجة إنترنت');
      });
    }
  };

  L.Play = Play;
  function playAyah(obj) { Play.toggle(obj); }
  L.playAyah = playAyah;

  /* ---------- تحميل ملف ---------- */
  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
  }

  function pageFileName(i) {
    return 'لوح-الفجر-صفحة-' + (i + 1) + '.png';
  }

  /* ---------- مواضع الإدراج ---------- */
  function centerWorld() {
    var size = L.Render.size();
    return L.Render.toWorld(size.w / 2, size.h / 2);
  }

  function insertObject(obj, opts) {
    L.History.snapshot();
    L.State.add(obj);
    L.Render.redraw();
    if (!opts || opts.select !== false) {
      L.State.tool = 'move';
      UI.syncTools();
      L.Board.select(obj);
    }
    return obj;
  }

  /* ---------- القرآن: آية / نطاق / سورة / صفحة ---------- */
  var qmode = 'ayah';
  var AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  function arNum(n) {
    return String(n).split('').map(function (d) { return AR[+d] !== undefined ? AR[+d] : d; }).join('');
  }

  function syncQuranFields() {
    $('fieldSurah').hidden = qmode === 'page';
    $('fieldAyahRange').hidden = qmode === 'surah' || qmode === 'page';
    $('fieldTo').hidden = qmode !== 'range';
    $('fieldPage').hidden = qmode !== 'page';
    $('fromLabel').textContent = qmode === 'range' ? 'من آية' : 'رقم الآية';
    document.querySelectorAll('[data-qmode]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.qmode === qmode);
    });
  }

  function quranTitle(mode, surahName, from, to, page) {
    var name = (surahName || '').replace('سُورَةُ ', 'سورة ');
    if (L.Quran.cleanName) name = L.Quran.cleanName(name);
    if (mode === 'page') return 'صفحة ' + arNum(page);
    if (mode === 'surah') return name;
    if (mode === 'range') return name + ' • الآيات ' + arNum(from) + '–' + arNum(to);
    return name + ' • الآية ' + arNum(from);
  }

  function readInputs() {
    var sel = $('surahSelect');
    var surah = parseInt(sel.value, 10) || 1;
    var from = Math.max(1, parseInt($('ayahNumber').value, 10) || 1);
    var to = Math.max(from, parseInt($('ayahTo').value, 10) || from);
    var page = Math.max(1, Math.min(604, parseInt($('pageNumber').value, 10) || 1));
    return { surah: surah, from: from, to: to, page: page };
  }

  function blockFontSize() {
    var size = L.Render.size();
    return size.w < 720 ? 20 : 25;
  }

  function buildTextBlock(ayahs, title, surahName, surahNumber, from, to, mode) {
    var size = L.Render.size();
    var v = L.State.view();
    var c = centerWorld();
    var w = Math.min(680, Math.max(300, (size.w * 0.74) / v.scale));
    return {
      type: 'quran', mode: mode,
      x: c.x - w / 2, y: c.y - 220, w: w, size: blockFontSize(),
      ayahs: ayahs, title: title,
      surahNumber: surahNumber, surahName: surahName,
      from: from, to: to
    };
  }

  function buildPageBlock(page) {
    var size = L.Render.size();
    var v = L.State.view();
    var c = centerWorld();
    var hWorld = Math.min((size.h * 0.82) / v.scale, 1900);
    var w = hWorld / L.Quran.PAGE_ASPECT;
    var urls = L.Quran.pageImageUrls(page);
    return {
      type: 'quran', mode: 'page', page: page,
      x: c.x - w / 2, y: c.y - hWorld / 2, w: w, size: 18,
      title: 'صفحة ' + arNum(page),
      imageUrl: urls[0], imageUrls: urls
    };
  }

  function insertQuran(playNow) {
    var btn = $('btnInsertAyah');
    var inp = readInputs();
    if (qmode === 'page') {
      var obj = insertObject(buildPageBlock(inp.page));
      closePanels();
      if (playNow) playAyah(obj);
      UI.toast('صفحة ' + arNum(inp.page) + ' نزلت على السبورة');
      return;
    }
    btn.disabled = true;
    UI.toast('جاري جلب النص…');
    L.Quran.getSurah(inp.surah).then(function (res) {
      var from = qmode === 'surah' ? 1 : inp.from;
      var to = qmode === 'surah' ? res.ayahs.length : (qmode === 'ayah' ? inp.from : inp.to);
      var picked = res.ayahs.filter(function (a) { return a.n >= from && a.n <= to; })
        .map(function (a) { return { n: a.n, t: a.t }; });
      if (!picked.length) throw new Error('empty');
      var mode = qmode === 'ayah' ? 'ayah' : (qmode === 'surah' ? 'surah' : 'range');
      var title = quranTitle(mode, res.name, from, to, 0);
      var block = insertObject(buildTextBlock(picked, title, res.name, inp.surah, from, to, mode));
      var top = L.Render.toWorld(0, 24).y;
      if (block.y < top) { block.y = top; L.Render.redraw(); }
      closePanels();
      if (playNow) playAyah(block);
      UI.toast(picked.length > 1 ? ('نزل ' + arNum(picked.length) + ' آية') : 'الآية نزلت على السبورة');
    }).catch(function () {
      UI.toast('مش قادر أجيب النص — تأكد من الإنترنت');
    }).then(function () { btn.disabled = false; });
  }

  var previewTimer = 0;
  function updatePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      var box = $('ayahPreview');
      var inp = readInputs();
      if (qmode === 'page') {
        box.innerHTML = '';
        var img = document.createElement('img');
        img.src = L.Quran.pageImageUrl(inp.page);
        img.alt = 'صفحة ' + inp.page;
        var cap = document.createElement('span');
        cap.className = 'pgcap';
        cap.textContent = 'صفحة ' + arNum(inp.page) + ' من ٦٠٤ — المصحف المدني';
        box.appendChild(img);
        box.appendChild(cap);
        return;
      }
      box.textContent = '…';
      L.Quran.getSurah(inp.surah).then(function (res) {
        var from = qmode === 'surah' ? 1 : inp.from;
        var to = qmode === 'surah' ? res.ayahs.length : (qmode === 'ayah' ? inp.from : inp.to);
        var picked = res.ayahs.filter(function (a) { return a.n >= from && a.n <= to; });
        var txt = picked.map(function (a) { return a.t; }).join(' ۞ ');
        if (txt.length > 400) txt = txt.slice(0, 400) + '…';
        box.innerHTML = '';
        box.appendChild(document.createTextNode(txt));
        var ref = document.createElement('span');
        ref.className = 'ref';
        ref.textContent = quranTitle(qmode, res.name, from, to, 0) + ' • ' + arNum(picked.length) + ' آية';
        box.appendChild(ref);
      }).catch(function () {
        box.textContent = 'مش قادر أجيب النص — تحتاج إنترنت.';
      });
    }, 320);
  }

  /* ---------- الصورة ---------- */
  function handleImageFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxDim = 1500;
        var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        var src = cv.toDataURL('image/jpeg', 0.82);
        var size = L.Render.size();
        var v = L.State.view();
        var c = centerWorld();
        var w = Math.min(520, (size.w * 0.55) / v.scale);
        var h = w * (cv.height / cv.width);
        insertObject({ type: 'image', x: c.x - w / 2, y: c.y - h / 2, w: w, h: h, src: src });
        closePanels();
        UI.toast('الصورة نزلت على السبورة');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------- البطاقة والختم ---------- */
  function insertCard() {
    var text = ($('cardText').value || '').trim();
    if (!text) { UI.toast('اكتب حرف أو كلمة'); return; }
    var size = L.Render.size();
    var c = centerWorld();
    var fs = size.w < 720 ? 64 : 84;
    insertObject({ type: 'card', x: c.x - 110, y: c.y - 70, w: 220, h: fs * 1.9, size: fs, text: text });
    closePanels();
  }

  /* قايمة الأختام من js/stamps.js — عربي وإنجليزي */
  function stampButton(text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-stamp', text);
    b.textContent = text;
    b.addEventListener('click', function () { insertStamp(text); });
    return b;
  }

  function renderStamps() {
    var list = (L.Stamps && L.Stamps.ar) ? L.Stamps : { ar: ['أحسنت'], en: [] };
    var arBox = $('stampGridAr'), enBox = $('stampGridEn');
    if (arBox) {
      arBox.innerHTML = '';
      list.ar.forEach(function (t) { arBox.appendChild(stampButton(t)); });
    }
    if (enBox) {
      enBox.innerHTML = '';
      (list.en || []).forEach(function (t) { enBox.appendChild(stampButton(t)); });
    }
  }

  /* ---------- نور البيان ---------- */
  var noorPicked = [];

  function noorLesson() {
    var lessons = (L.Noor && L.Noor.lessons) || [];
    var sel = $('noorLesson');
    var id = sel && sel.value;
    return lessons.filter(function (l) { return l.id === id; })[0] || lessons[0];
  }

  function renderNoor() {
    var lessons = (L.Noor && L.Noor.lessons) || [];
    var sel = $('noorLesson');
    if (!sel) return;
    if (!sel.options.length) {
      // القايمة مرتّبة على أرقام صفحات الكتاب، مش على ترتيب الإدخال في الملف
      lessons.slice().sort(function (a, b) { return (a.page || 0) - (b.page || 0); }).forEach(function (l) {
        var o = document.createElement('option');
        o.value = l.id;
        o.textContent = l.title + (l.page ? ' — ص' + arNum(l.page) : '');
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { noorPicked = []; renderNoorWords(); });
    }
    renderNoorWords();
  }

  function renderNoorWords() {
    var box = $('noorWords');
    var lesson = noorLesson();
    if (!box || !lesson) return;
    box.innerHTML = '';
    if (lesson.kind === 'table') {
      var note = document.createElement('div');
      note.className = 'noor-note';
      note.textContent = 'جدول: ' + lesson.rows.length + ' حرف، ' + lesson.cols.length + ' أشكال لكل حرف، وسطر الهمزة';
      box.appendChild(note);
      updateNoorButton();
      return;
    }
    (lesson.words || []).forEach(function (w) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'noor-chip' + (noorPicked.indexOf(w) > -1 ? ' is-on' : '');
      b.textContent = w;
      b.addEventListener('click', function () {
        var i = noorPicked.indexOf(w);
        if (i > -1) noorPicked.splice(i, 1);
        else noorPicked.push(w);
        b.classList.toggle('is-on');
        updateNoorButton();
      });
      box.appendChild(b);
    });
    updateNoorButton();
  }

  function updateNoorButton() {
    var btn = $('btnInsertNoor');
    if (!btn) return;
    var lesson = noorLesson();
    var n = noorPicked.length;
    if (lesson && lesson.kind === 'table') btn.textContent = 'أضف الجدول كله';
    else if (!n) btn.textContent = 'أضف الدرس كله (' + ((lesson && lesson.words.length) || 0) + ')';
    else btn.textContent = 'أضف المختار (' + n + ')';
  }

  function insertNoor() {
    var lesson = noorLesson();
    if (!lesson) return;
    var c = centerWorld();
    var size = L.Render.size();
    var wide = size.w < 720;
    var o;
    if (lesson.kind === 'table') {
      o = {
        type: 'table',
        title: lesson.title,
        page: lesson.page,
        cols: lesson.cols,
        rows: lesson.rows,
        hamza: lesson.hamza,
        examples: lesson.examples,
        groups: 2,
        x: 0,
        y: 0,
        w: wide ? 330 : 680,
        size: wide ? 18 : 24
      };
    } else {
      var words = noorPicked.length ? lesson.words.filter(function (w) { return noorPicked.indexOf(w) > -1; }) : lesson.words.slice();
      if (!words.length) return;
      o = {
        type: 'lesson',
        title: lesson.title,
        page: lesson.page,
        words: words,
        x: 0,
        y: 0,
        w: wide ? 330 : 680,
        size: wide ? 24 : 32
      };
      if (lesson.maxCols) o.maxCols = lesson.maxCols;
      // شبكة عريضة (٦ أعمدة أو أكتر) محتاجة كارت أوسع، وإلا الخانات بتتزنق
      if (lesson.maxCols >= 6 && !wide) o.w = Math.max(680, Math.round(lesson.maxCols * 32 * 3.2 + 110));
      // درس فيه سطور طويلة (تقطيع/موازنة) بياخد كارت أوسع من نفسه
      if (lesson.w && !wide) o.w = lesson.w;
    }
    // نوسّط البلوك ونخليه جوه الشاشة
    var bd = L.Render.bounds(o);
    var tl = L.Render.toWorld(0, 0);
    var br = L.Render.toWorld(L.Render.size().w, L.Render.size().h);
    var mg = 16;
    // على الموبايل شريط الأدوات بيغطي آخر الشاشة — نحسب الجزء الظاهر بس
    var railEl = document.querySelector('.rail');
    var stageEl = document.getElementById('stage');
    if (railEl && stageEl) {
      var rc = railEl.getBoundingClientRect();
      var sc = stageEl.getBoundingClientRect();
      if (rc.height && rc.top > sc.top + sc.height * 0.35) {
        var railTop = L.Render.toWorld(0, rc.top - sc.top).y;
        if (railTop > tl.y + 120) br.y = Math.min(br.y, railTop - 6);
      }
    }
    // لو الدرس أطول من المساحة، نصغّر الخط لحد ما يدخل (الجدول بيتساب بطوله ويتحرك بالسحب)
    var guard = 0;
    if (o.type !== 'table') {
      while (o.size > 18 && bd.h > (br.y - tl.y - mg * 2) && guard++ < 12) {
        o.size -= 2;
        o._m = null;
        bd = L.Render.bounds(o);
      }
    }
    o.x = Math.max(tl.x + mg, Math.min(c.x - bd.w / 2, br.x - bd.w - mg));
    o.y = Math.max(tl.y + mg, Math.min(c.y - bd.h / 2, br.y - bd.h - mg));
    noorPicked = [];
    closePanels();
    insertObject(o);
    UI.toast('نزل: ' + lesson.title);
  }

  function insertStamp(text) {
    var c = centerWorld();
    var size = L.Render.size();
    // الختم ينزل أسفل وسط السبورة عشان ميزحمش اللي فوقه
    insertObject({ type: 'stamp', x: c.x, y: c.y + 130, size: size.w < 720 ? 30 : 38, text: text });
    closePanels();
    UI.toast('ختم: ' + text);
  }

  /* ---------- النص ---------- */
  var textPoint = null;
  function openTextEditor(p) {
    textPoint = p;
    var ed = $('textEditor');
    ed.hidden = false;
    var maxX = Math.max(12, L.Render.size().w - 230);
    var maxY = Math.max(12, L.Render.size().h - 130);
    ed.style.left = Math.min(p.x, maxX) + 'px';
    ed.style.top = Math.min(p.y, maxY) + 'px';
    var ta = $('textInput');
    ta.value = '';
    ta.focus();
  }
  function closeTextEditor() {
    $('textEditor').hidden = true;
    textPoint = null;
  }
  function commitText() {
    var text = $('textInput').value;
    if (!text.trim() || !textPoint) { closeTextEditor(); return; }
    var w = L.Render.toWorld(textPoint.x, textPoint.y);
    var sizes = [22, 30, 42];
    insertObject({
      type: 'text', x: w.x, y: w.y, text: text,
      size: sizes[L.State.sizeIndex] || 30, color: L.State.color
    }, { select: false });
    closeTextEditor();
  }

  /* ---------- التصدير ---------- */
  function exportPage(i, cb) {
    var page = L.State.doc.pages[i];
    var cv = L.Render.renderPageToCanvas(page.objects, { scale: 2 });
    cv.toBlob(function (blob) {
      if (blob) download(blob, pageFileName(i));
      if (cb) setTimeout(cb, 450);
    }, 'image/png');
  }

  function exportAllPages() {
    var n = L.State.doc.pages.length;
    UI.toast('جاري تصدير ' + n + ' صفحة…', 3000);
    var i = 0;
    (function next() {
      if (i >= n) { UI.toast('تم تصدير كل الصفحات'); return; }
      exportPage(i, next);
      i++;
    })();
  }

  /* ---------- اللوحات ---------- */
  function closePanels() {
    ['quran', 'image', 'card', 'noor', 'stamps', 'live', 'menu'].forEach(function (k) {
      $('panel-' + k).hidden = true;
    });
    document.querySelectorAll('[data-panel]').forEach(function (b) { b.classList.remove('is-active'); });
  }
  function openPanel(name) {
    var el = $('panel-' + name);
    var wasOpen = !el.hidden;
    closePanels();
    if (wasOpen) return;
    el.hidden = false;
    var btn = document.querySelector('[data-panel="' + name + '"]');
    if (btn) btn.classList.add('is-active');
    if (name === 'quran') {
      syncQuranFields();
      if (!$('surahSelect').options.length) loadSurahOptions();
      else updatePreview();
    }
  }
  L.openPanel = openPanel;
  L.closePanels = closePanels;

  function loadSurahOptions() {
    var sel = $('surahSelect');
    sel.innerHTML = '<option value="1">جاري التحميل…</option>';
    L.Quran.loadSurahs().then(function (list) {
      sel.innerHTML = '';
      list.forEach(function (s) {
        var o = document.createElement('option');
        o.value = s.number;
        o.textContent = s.number + ' — ' + s.name.replace('سُورَةُ ', '');
        o.dataset.ayahs = s.ayahs;
        sel.appendChild(o);
      });
      $('ayahNumber').value = 1;
      $('ayahTo').value = 1;
      syncQuranFields();
      updatePreview();
    }).catch(function () {
      sel.innerHTML = '<option value="1">الفاتحة</option>';
      UI.toast('مش قادر أجيب قائمة السور — تحتاج إنترنت');
    });
  }

  /* ---------- المؤقت ---------- */
  var timer = { sec: 0, running: false, id: 0 };
  function renderTimer() {
    var m = Math.floor(timer.sec / 60), s = timer.sec % 60;
    $('timerDisplay').textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function timerTick() {
    timer.sec++;
    renderTimer();
  }
  function toggleTimer() {
    if (timer.running) {
      clearInterval(timer.id);
      timer.running = false;
      $('timerToggle').textContent = '▶';
    } else {
      timer.id = setInterval(timerTick, 1000);
      timer.running = true;
      $('timerToggle').textContent = '❙❙';
    }
  }

  /* ---------- واجهة الأدوات ---------- */
  UI.syncTools = function () {
    document.querySelectorAll('[data-tool]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.tool === L.State.tool);
    });
    var showPalette = ['pen', 'highlighter', 'arrow', 'rect', 'text'].indexOf(L.State.tool) > -1;
    $('palette').hidden = !showPalette;
    if (L.State.tool !== 'move') L.Board.select(null);
  };

  function buildPalette() {
    var wrap = $('swatches');
    wrap.innerHTML = '';
    COLORS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (c === L.State.color ? ' is-active' : '');
      b.style.background = c;
      b.title = 'لون';
      b.addEventListener('click', function () {
        L.State.color = c;
        wrap.querySelectorAll('.swatch').forEach(function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active');
        if (L.State.tool === 'eraser' || L.State.tool === 'move') {
          L.State.tool = 'pen';
          UI.syncTools();
        }
      });
      wrap.appendChild(b);
    });
    var sizes = $('sizes');
    sizes.innerHTML = '';
    [2.5, 4.5, 8].forEach(function (px, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'size-btn' + (i === L.State.sizeIndex ? ' is-active' : '');
      var dot = document.createElement('i');
      dot.style.width = dot.style.height = px + 'px';
      b.appendChild(dot);
      b.addEventListener('click', function () {
        L.State.sizeIndex = i;
        sizes.querySelectorAll('.size-btn').forEach(function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active');
      });
      sizes.appendChild(b);
    });
  }

  /* ---------- شريط العنصر المحدد ---------- */
  function positionSelbar(obj) {
    var bar = $('selbar');
    if (!obj) { bar.hidden = true; return; }
    var b = L.Render.bounds(obj);
    var top = L.Render.toScreen(b.x + b.w / 2, b.y);
    var size = L.Render.size();
    bar.hidden = false;
    var half = bar.offsetWidth / 2 || 130;
    var x = Math.max(half + 6, Math.min(size.w - half - 6, top.x));
    var barH = bar.offsetHeight || 40;
    var y = top.y - 6;
    if (y - barH < 6) {
      var bottom = L.Render.toScreen(b.x + b.w / 2, b.y + b.h);
      y = Math.min(size.h - 8, bottom.y + barH + 10);
    }
    bar.style.left = x + 'px';
    bar.style.top = y + 'px';
    $('selPlay').hidden = !(obj.type === 'ayah' || obj.type === 'quran');
  }

  /* ---------- الربط ---------- */
  UI.init = function () {
    buildPalette();
    UI.syncTools();

    // الأدوات
    document.querySelectorAll('[data-tool]').forEach(function (b) {
      b.addEventListener('click', function () {
        L.State.tool = b.dataset.tool;
        UI.syncTools();
        closePanels();
      });
    });

    // اللوحات
    document.querySelectorAll('[data-panel]').forEach(function (b) {
      b.addEventListener('click', function () { openPanel(b.dataset.panel); });
    });
    document.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closePanels(); });
    });

    // الآية
    $('qmodeTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-qmode]');
      if (!b) return;
      qmode = b.dataset.qmode;
      syncQuranFields();
      updatePreview();
    });
    $('surahSelect').addEventListener('change', function () {
      var o = $('surahSelect').selectedOptions[0];
      var max = o ? parseInt(o.dataset.ayahs, 10) : 0;
      if (max) { $('ayahNumber').max = max; $('ayahTo').max = max; }
      var cur = parseInt($('ayahNumber').value, 10) || 1;
      if (max && cur > max) $('ayahNumber').value = max;
      var to = parseInt($('ayahTo').value, 10) || 1;
      if (max && to > max) $('ayahTo').value = max;
      updatePreview();
    });
    $('ayahNumber').addEventListener('input', updatePreview);
    $('ayahTo').addEventListener('input', updatePreview);
    $('pageNumber').addEventListener('input', updatePreview);
    $('btnInsertAyah').addEventListener('click', function () { insertQuran(false); });
    $('btnInsertAyahAudio').addEventListener('click', function () { insertQuran(true); });

    // الصورة
    $('imageInput').addEventListener('change', function (e) {
      handleImageFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    });

    // البطاقة
    $('btnInsertCard').addEventListener('click', insertCard);
    document.querySelectorAll('[data-card]').forEach(function (b) {
      b.addEventListener('click', function () { $('cardText').value = b.dataset.card; });
    });

    // الأختام
    renderStamps();

    // نور البيان
    renderNoor();
    if ($('btnInsertNoor')) $('btnInsertNoor').addEventListener('click', insertNoor);

    // تراجع / إعادة
    $('btnUndo').addEventListener('click', function () {
      if (!L.History.undo()) UI.toast('مفيش خطوة للتراجع');
      else { L.Render.redraw(); }
    });
    $('btnRedo').addEventListener('click', function () {
      if (!L.History.redo()) UI.toast('مفيش خطوة للإعادة');
      else { L.Render.redraw(); }
    });

    // المؤقت
    $('btnTimer').addEventListener('click', function () {
      $('timerChip').hidden = !$('timerChip').hidden;
      renderTimer();
    });
    $('timerToggle').addEventListener('click', toggleTimer);
    $('timerReset').addEventListener('click', function () {
      timer.sec = 0; renderTimer();
    });
    $('timerClose').addEventListener('click', function () {
      $('timerChip').hidden = true;
      clearInterval(timer.id); timer.running = false;
      $('timerToggle').textContent = '▶';
    });

    // وضع الشرح
    $('btnPresent').addEventListener('click', function () {
      var on = document.body.classList.toggle('present');
      if (on) {
        UI.toast('وضع الشرح: الأدوات والقلم أكبر', 2200);
        if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(function () {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
      setTimeout(function () { L.Render.resize(); }, 120);
    });

    // المزيد
    $('btnMenu').addEventListener('click', function () { openPanel('menu'); });
    $('btnClearPage').addEventListener('click', function () {
      L.Pages.clear();
      L.Board.select(null);
      L.Render.redraw();
      UI.toast('تم مسح الصفحة');
    });
    $('btnExportPng').addEventListener('click', function () {
      exportPage(L.State.doc.current);
      UI.toast('جاري حفظ الصورة');
    });
    $('btnExportAll').addEventListener('click', exportAllPages);
    $('btnExportJson').addEventListener('click', function () {
      var blob = new Blob([L.Store.serialize(L.State.doc)], { type: 'application/json' });
      download(blob, 'lawh-alfajr-backup.json');
      UI.toast('تم تصدير نسخة احتياطية');
    });
    $('importJson').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var doc = L.Store.hydrate(r.result);
          L.State.doc = doc;
          L.History.reset();
          L.Board.select(null);
          L.Render.redraw();
          UI.updatePages();
          Persist.saveNow();
          UI.toast('تم استيراد السبورة');
        } catch (err) {
          UI.toast('الملف مش مقروء');
        }
      };
      r.readAsText(f);
      e.target.value = '';
    });
    $('btnResetAll').addEventListener('click', function () {
      if (!window.confirm('هتحذف كل الصفحات المحفوظة وتبدأ من جديد. متأكد؟')) return;
      L.Store.clear();
      L.State.doc = L.emptyDoc();
      L.History.reset();
      L.Render.redraw();
      UI.updatePages();
      closePanels();
      UI.toast('سبورة جديدة');
    });

    // الصفحات
    $('pagePrev').addEventListener('click', function () {
      if (!L.Pages.prev()) UI.toast('دي أول صفحة');
      else { L.Board.select(null); L.Render.redraw(); }
    });
    $('pageNext').addEventListener('click', function () {
      if (!L.Pages.next()) UI.toast('دي آخر صفحة — اضغط + صفحة');
      else { L.Board.select(null); L.Render.redraw(); }
    });
    $('pageAdd').addEventListener('click', function () {
      L.Pages.add();
      L.Board.select(null);
      L.Render.redraw();
      UI.updatePages();
    });
    var doFit = function () {
      if (L.Live && L.Live.role === 'teacher' && L.Live.fitAll) L.Live.fitAll();
      else L.Board.fit();
    };
    $('pageFit').addEventListener('click', doFit);
    var fitLabel = function () {
      var b = $('pageFit');
      if (b) b.textContent = window.innerWidth <= 720 ? 'ملاءمة' : 'ملاءمة الشاشة';
    };
    fitLabel();
    window.addEventListener('resize', fitLabel);
    $('btnFitMenu').addEventListener('click', function () { doFit(); closePanels(); });

    if (!audioEl) audioEl = $('reciter');
    audioEl.addEventListener('ended', function () { if (Play.obj) Play.startNext(); });
    audioEl.addEventListener('pause', function () {
      if (Play.obj && Play.status === 'playing') { Play.status = 'paused'; Play.changed(); }
    });

    // النص
    $('textDone').addEventListener('click', commitText);
    $('textCancel').addEventListener('click', closeTextEditor);
    $('textInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); }
      if (e.key === 'Escape') closeTextEditor();
    });

    // شريط العنصر المحدد
    $('selbar').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sel]');
      if (!btn) return;
      var obj = L.Board.selected();
      if (!obj) return;
      var act = btn.dataset.sel;
      if (act === 'play') playAyah(obj);
      if (act === 'del') {
        L.History.snapshot();
        L.State.remove(obj);
        L.Board.select(null);
        L.Render.redraw();
      }
      if (act === 'bigger' || act === 'smaller') {
        var f = act === 'bigger' ? 1.15 : 0.87;
        if (obj.type === 'ayah') { obj.size = Math.max(12, obj.size * f); obj._m = null; }
        else if (obj.type === 'text' || obj.type === 'stamp') obj.size = Math.max(10, obj.size * f);
        else { obj.w = obj.w * f; if (obj.h) obj.h = obj.h * f; }
        L.State.changed();
        L.Render.redraw();
        positionSelbar(obj);
      }
      if (act === 'front') {
        L.History.snapshot();
        var list = L.State.objects();
        list.splice(list.indexOf(obj), 1);
        list.push(obj);
        L.State.changed();
        L.Render.redraw();
      }
    });

    // أحداث السبورة
    L.State.on('want-text', function (p) { openTextEditor(p); });
    L.State.on('play-ayah', function (obj) { playAyah(obj); });
    L.State.on('select', function (obj) { positionSelbar(obj); });
    L.State.on('change', function () { if (L.Board.selected()) positionSelbar(L.Board.selected()); });
    L.State.on('change', function () { UI.updatePages(); });
    L.State.on('page', function () { UI.updatePages(); });

    // لوحة المفاتيح
    window.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) L.History.redo(); else L.History.undo();
        L.Render.redraw();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault(); L.History.redo(); L.Render.redraw(); return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        var obj = L.Board.selected();
        if (obj) {
          L.History.snapshot();
          L.State.remove(obj);
          L.Board.select(null);
          L.Render.redraw();
        }
      }
      if (e.key === 'Escape') { closePanels(); L.Board.select(null); closeTextEditor(); }
      var map = { p: 'pen', h: 'highlighter', e: 'eraser', l: 'laser', t: 'text', v: 'move', a: 'arrow', r: 'rect' };
      if (map[e.key.toLowerCase()]) {
        L.State.tool = map[e.key.toLowerCase()];
        UI.syncTools();
      }
    });

    window.addEventListener('beforeunload', function () {
      clearTimeout(Persist.timer);
      Persist.saveNow();
    });

    UI.updatePages();
  };

  UI.updatePages = function () {
    $('pageNum').textContent = L.State.doc.current + 1;
    $('pageTotal').textContent = L.State.doc.pages.length;
    $('btnUndo').style.opacity = L.History.canUndo() ? 1 : 0.45;
    $('btnRedo').style.opacity = L.History.canRedo() ? 1 : 0.45;
  };
})(window.Lawh);

/* لوح الفجر — الملف ٧: الجلسة المباشرة
   الأستاذ يفتح جلسة بكود سرّي، الطالب يدخل بالرابط ويكتب بالقلم بس.
   الرسم بيتبعت لحظيًا، واللوح (الآيات والدروس) بيتشاف عند الطالب للقراءة فقط. */
(function (L) {
  'use strict';

  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  /* إعدادات مشروع Firebase اللي مصطفى عمله (alfajr-lawh) */
  var CFG = {
    apiKey: 'AIzaSyApTsDrnlFwOMMo6afSuwp1Qbf7vfF-L9M',
    authDomain: 'alfajr-lawh.firebaseapp.com',
    databaseURL: 'https://alfajr-lawh-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'alfajr-lawh',
    storageBucket: 'alfajr-lawh.firebasestorage.app',
    messagingSenderId: '552173476925',
    appId: '1:552173476925:web:4fb5f7f1ee003acf499e54'
  };

  var ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
  var MAX_POINTS = 160;

  var Live = {
    role: null,          /* 'teacher' | 'student' */
    code: null,
    uid: null,
    teacherUid: null,
    paused: false,
    members: {},
    remote: {},          /* sid -> {color,width,pts} */
    own: [],             /* رسم الطالب نفسه */
    backup: null,
    mods: null,
    auth: null,
    db: null,
    unsubs: [],
    canvas: null,
    ctx: null,
    drag: null,
    syncTimer: null,
    viewTimer: null,
    lastError: null
  };

  function $(id) { return document.getElementById(id); }

  /* نفس عرض قلم السبورة */
  function penWidth() {
    var sizes = [2.2, 4.2, 7.5];
    var w = sizes[L.State.sizeIndex] || 4.2;
    if (document.body.classList.contains('present')) w *= 1.7;
    return w;
  }
  function toast(msg, ms) { if (L.UI && L.UI.toast) L.UI.toast(msg, ms || 3400); }

  /* ---------- تحميل Firebase عند الحاجة فقط ---------- */
  function loadSDK() {
    if (Live.mods) return Promise.resolve(Live.mods);
    return Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-database.js')
    ]).then(function (m) {
      var app = m[0].initializeApp(CFG);
      Live.mods = { app: app, a: m[1], d: m[2] };
      Live.auth = m[1].getAuth(app);
      Live.db = m[2].getDatabase(app);
      return Live.mods;
    });
  }

  function signIn() {
    if (Live.auth.currentUser) return Promise.resolve(Live.auth.currentUser);
    return Live.mods.a.signInAnonymously(Live.auth).then(function (cred) {
      return cred.user;
    });
  }

  function newCode() {
    var out = '';
    var buf = new Uint8Array(10);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < buf.length; j++) out += ALPHABET[buf[j] % ALPHABET.length];
    return out;
  }

  /* كود الفصل: ثابت على جهاز الأستاذ، فالرابط اللي اتبعت للطالب بيفضل شغال
     في كل الجلسات الجاية بدل ما كل جلسة تطلع كود جديد */
  function classCode() {
    var KEY = 'lawh.live.class';
    var c = null;
    try { c = localStorage.getItem(KEY); } catch (e) {}
    if (!c || !/^[a-z0-9]{8,}$/.test(c)) {
      c = newCode();
      try { localStorage.setItem(KEY, c); } catch (e) {}
    }
    return c;
  }

  /* ---------- تنسيق الرسم ---------- */
  function thin(points) {
    if (!points || points.length <= MAX_POINTS) return points || [];
    var step = points.length / MAX_POINTS;
    var out = [];
    for (var i = 0; i < MAX_POINTS; i++) out.push(points[Math.floor(i * step)]);
    out.push(points[points.length - 1]);
    return out;
  }
  function packPts(points) {
    return points.map(function (p) {
      return Math.round(p[0]) + ',' + Math.round(p[1]);
    }).join(' ');
  }
  function unpackPts(str) {
    if (!str) return [];
    return String(str).split(' ').map(function (pair) {
      var a = pair.split(',');
      return [parseFloat(a[0]) || 0, parseFloat(a[1]) || 0];
    });
  }

  /* ---------- الرسم على طبقة فوق السبورة ---------- */
  function fitCanvas() {
    if (!Live.canvas) return;
    var stage = $('stage');
    if (!stage) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    Live.canvas.width = Math.round(stage.clientWidth * dpr);
    Live.canvas.height = Math.round(stage.clientHeight * dpr);
  }

  function strokePath(ctx, s) {
    var pts = s.pts;
    if (!pts || pts.length < 2) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color || '#04160f';
    ctx.lineWidth = s.width || 3;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  function paint() {
    if (!Live.ctx) return;
    var v = L.State.view();
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    Live.ctx.setTransform(1, 0, 0, 1, 0, 0);
    Live.ctx.clearRect(0, 0, Live.canvas.width, Live.canvas.height);
    Live.ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty);
    Live.ctx.globalAlpha = 1;
    var k;
    for (k in Live.remote) strokePath(Live.ctx, Live.remote[k]);
    for (k = 0; k < Live.own.length; k++) strokePath(Live.ctx, Live.own[k]);
    if (Live.drag && Live.drag.pts.length > 1) strokePath(Live.ctx, Live.drag);
  }

  /* ---------- الإرسال ---------- */
  function path(suffix) {
    return 'rooms/' + Live.code + '/' + suffix;
  }

  /* قواعد Firebase بتسمح بمسح كل رسمة لوحدها، مش مسح عقدة strokes كلها —
     فبنقرا المفاتيح ونمسح كل واحد لوحده */
  function startBeat() {
    if (!Live.mods) return;
    stopBeat();
    var d = Live.mods.d, db = Live.db;
    var ping = function () {
      if (!Live.code || !Live.uid) return;
      d.set(d.ref(db, path('members/' + Live.uid)), true).catch(function () {});
    };
    ping();
    Live.beatTimer = setInterval(ping, 20000);
  }
  function stopBeat() {
    if (Live.beatTimer) { clearInterval(Live.beatTimer); Live.beatTimer = null; }
  }

  function wipeStrokes() {
    if (!Live.mods) return Promise.resolve();
    var d = Live.mods.d, db = Live.db;
    return d.get(d.ref(db, path('strokes'))).then(function (snap) {
      var jobs = [];
      snap.forEach(function (child) {
        jobs.push(d.remove(d.ref(db, path('strokes/' + child.key))).catch(function () {}));
      });
      return Promise.all(jobs);
    }).catch(function () {});
  }

  function pushStroke(points, color, width) {
    if (!Live.code || !Live.mods) return;
    var d = Live.mods.d;
    var pts = thin(points);
    if (!pts.length) return;
    var ref = d.push(d.ref(Live.db, path('strokes')));
    d.set(ref, {
      author: Live.uid,
      color: color,
      width: width,
      ts: Date.now(),
      pts: packPts(pts)
    }).catch(function () {
      toast('الرسمة مش اتبعتت — اتأكد من الاتصال بالإنترنت');
    });
  }

  function syncBoard(now) {
    if (Live.role !== 'teacher' || !Live.mods) return;
    clearTimeout(Live.syncTimer);
    Live.syncTimer = setTimeout(doSyncBoard, now ? 0 : 500);
  }

  function doSyncBoard() {
    if (Live.role !== 'teacher' || !Live.mods) return;
    var d = Live.mods.d;
    var objs = L.State.objects().map(function (o) {
      var c = {}, k;
      for (k in o) { if (k !== '_m' && k !== '_mk') c[k] = o[k]; }
      return c;
    });
    var json = JSON.stringify(objs);
    if (json.length > 850000) {
      toast('اللوح كبير أوي على المشاركة — الطلبة هيشوفوا الرسم بس', 5000);
      return;
    }
    d.set(d.ref(Live.db, path('control/board')), objs).catch(function () {});
  }

  function syncView(now) {
    if (Live.role !== 'teacher' || !Live.mods) return;
    clearTimeout(Live.viewTimer);
    Live.viewTimer = setTimeout(function () {
      var d = Live.mods.d;
      var v = L.State.view();
      var st = $('stage');
      d.update(d.ref(Live.db, path('control')), {
        view: {
          scale: v.scale, tx: v.tx, ty: v.ty,
          vw: st ? st.clientWidth : 0, vh: st ? st.clientHeight : 0
        },
        ts: Date.now()
      }).catch(function () {});
    }, now ? 0 : 600);
  }

  /* الشاشة الصغيرة بتشوف جزء من السبورة — بنحسب الإطار اللي الأستاذ شايفه
     وبنحطه على شاشة الطالب كله، عشان اللي بيتكتب بره مدى الموبايل يبان */
  function fitToTeacherView(cv) {
    var st = $('stage');
    if (!st || !cv || !cv.vw || !cv.vh) return null;
    var sw = st.clientWidth, sh = st.clientHeight;
    var s = cv.scale || 1;
    if (!sw || !sh || s <= 0) return null;
    var wx = -cv.tx / s, wy = -cv.ty / s;
    var ww = cv.vw / s, wh = cv.vh / s;
    var k = Math.min(sw / ww, sh / wh);
    if (!(k > 0)) return null;
    if (k > 1) k = 1;
    var ns = s * k;
    var MIN = 0.3;
    if (ns < MIN) {
      /* مش بنصغّر لدرجة تخلّي اللوح مش مقروء — بنثبت على حد أدنى ونربط على يمين/فوق إطار الأستاذ */
      ns = MIN;
      return { scale: ns, tx: sw - (wx + ww) * ns, ty: -wy * ns };
    }
    return {
      scale: ns,
      tx: -(wx * ns) + (sw - ww * ns) / 2,
      ty: -(wy * ns) + (sh - wh * ns) / 2
    };
  }

  /* ---------- الاستقبال ---------- */
  function detach() {
    Live.unsubs.forEach(function (fn) {
      try { fn(); } catch (e) {}
    });
    Live.unsubs = [];
  }

  function attachListeners() {
    var d = Live.mods.d, db = Live.db;
    detach();

    function addStroke(snap) {
      var v = snap.val();
      if (!v || v.author === Live.uid) return;
      var pts = unpackPts(v.pts);
      Live.remote[snap.key] = { color: v.color, width: v.width, pts: pts };
      paint();
      if (Live.role === 'teacher') warnIfOffView(pts);
    }

    /* لو طالب رسم بره الجزء اللي الأستاذ شايفه على شاشة صغيرة، نقوله مرة واحدة */
    function warnIfOffView(pts) {
      if (Live.offViewWarned || !pts || !pts.length) return;
      var st = $('stage');
      if (!st) return;
      var v = L.State.view();
      var x0 = -v.tx / v.scale, y0 = -v.ty / v.scale;
      var x1 = x0 + st.clientWidth / v.scale, y1 = y0 + st.clientHeight / v.scale;
      var inside = 0;
      for (var i = 0; i < pts.length; i++) {
        if (pts[i][0] >= x0 && pts[i][0] <= x1 && pts[i][1] >= y0 && pts[i][1] <= y1) inside++;
      }
      if (inside) return;
      Live.offViewWarned = 1;
      toast('الطالب رسم بره الجزء الظاهر من السبورة — اضغط «ملاءمة» عشان تشوفه', 6000);
    }

    Live.unsubs.push(d.onChildAdded(d.ref(db, path('strokes')), addStroke));
    Live.unsubs.push(d.onChildChanged(d.ref(db, path('strokes')), addStroke));
    Live.unsubs.push(d.onChildRemoved(d.ref(db, path('strokes')), function (snap) {
      delete Live.remote[snap.key];
      paint();
    }));

    Live.unsubs.push(d.onValue(d.ref(db, path('members')), function (snap) {
      Live.members = snap.val() || {};
      updateCount();
    }));

    Live.unsubs.push(d.onValue(d.ref(db, path('control')), function (snap) {
      var c = snap.val() || {};
      Live.paused = !!c.paused;
      if (c.clearAt && c.clearAt !== Live.clearAt) {
        Live.clearAt = c.clearAt;
        Live.own = [];
        Live.remote = {};
        paint();
      }
      if (Live.role === 'teacher') renderTeacher();
      else renderStudentStatus();
      if (Live.role === 'student' && c.board) {
        var json = JSON.stringify(c.board);
        if (json !== Live.boardJson) {
          Live.boardJson = json;
          applyBoard(c.board);
        }
      }
      if (Live.role === 'student' && c.view) {
        var want = fitToTeacherView(c.view) || { scale: c.view.scale, tx: c.view.tx, ty: c.view.ty };
        var v = L.State.view();
        if (Math.abs(v.scale - want.scale) > 0.001 ||
            Math.abs(v.tx - want.tx) > 1 || Math.abs(v.ty - want.ty) > 1) {
          v.scale = want.scale; v.tx = want.tx; v.ty = want.ty;
          L.Render.redraw();
        }
      }
    }));

    /* اللوح بييجي مع control (control قراءته للأعضاء وكتابته للأستاذ بس) */
  }

  function applyBoard(val) {
    if (!L.State.doc.pages || !L.State.doc.pages[0]) return;
    var list = [];
    if (val) {
      Object.keys(val).sort(function (a, b) { return (+a) - (+b); }).forEach(function (k) {
        list.push(val[k]);
      });
    }
    L.State.doc.pages[0].objects = list;
    L.Render.redraw();
  }

  /* ---------- الأستاذ ---------- */
  function startTeacher() {
    if (Live.role) return;
    toast('بفتح الجلسة…');
    loadSDK().then(signIn).then(function (user) {
      Live.uid = user.uid;
      Live.code = classCode();
      var d = Live.mods.d, db = Live.db;
      return d.get(d.ref(db, path('meta'))).then(function (snap) {
        var m = snap.val() || {};
        Live.teacherUid = m.teacher || Live.uid;
        if (!snap.exists()) {
          return d.set(d.ref(db, path('meta')), {
            teacher: Live.uid, createdAt: Date.now(), title: 'لوح الفجر'
          });
        }
        return null;
      }).then(function () {
        return d.set(d.ref(db, path('members/' + Live.uid)), true);
      }).then(function () {
        /* كل جلسة بتبدأ نضيفة: رسم الجلسة اللي فاتت بيتشال */
        return wipeStrokes();
      }).then(function () {
        return d.set(d.ref(db, path('control')), {
          paused: false, ts: Date.now(), clearAt: 0,
          open: true, sid: newCode(), startedAt: Date.now()
        });
      });
    }).then(function () {
      Live.role = 'teacher';
      Live.teacherUid = Live.uid;
      startBeat();
      Live.remote = {};
      Live.own = [];
      Live.offViewWarned = 0;
      document.body.classList.add('is-live');
      attachListeners();
      /* على الموبايل السبورة أوسع من الشاشة — نظبط المقاس عشان الطلبة يشوفوا اللوح كله */
      if (window.innerWidth <= 720 && L.Board && L.Board.fit) { try { L.Board.fit(); } catch (e) {} }
      syncBoard(true);
      syncView(true);
      renderTeacher();
      renderTeacherUI();
      toast('الجلسة فتحت — ابعت الرابط للطلبة');
    }).catch(function (e) {
      Live.lastError = String(e && e.message || e);
      toast('مش قادر أفتح الجلسة: ' + Live.lastError, 6000);
      renderTeacher();
    });
  }

  /* جلسة جديدة بنفس رابط الفصل — مش بنغيّر الكود */
  function newLink() {
    if (Live.role !== 'teacher') return;
    stop(true);
    startTeacher();
  }

  function togglePause() {
    if (Live.role !== 'teacher') return;
    var d = Live.mods.d;
    d.update(d.ref(Live.db, path('control')), { paused: !Live.paused, ts: Date.now() })
      .catch(function () { toast('مش قادر أغيّر الحالة'); });
  }

  function clearStudents() {
    if (Live.role !== 'teacher') return;
    var d = Live.mods.d;
    wipeStrokes().then(function () {
      /* الرسم اللي الطالب شايفه في جهازه محفوظ عنده — الإشارة دي بتمسحه */
      return d.update(d.ref(Live.db, path('control')), { clearAt: Date.now() });
    }).then(function () {
      Live.remote = {};
      paint();
      toast('رسم الطلبة اتمسح');
    }).catch(function () {
      toast('مش قادر أمسح الرسم');
    });
  }

  function stop(silent) {
    if (!Live.role && !Live.pending) return;
    var d = Live.mods, wasStudent = Live.role === 'student';
    detach();
    stopBeat();
    if (Live.watch) { try { Live.watch(); } catch (e) {} Live.watch = null; }
    if (d && Live.code && Live.uid) {
      var db = Live.db, dd = d.d;
      dd.remove(dd.ref(db, path('members/' + Live.uid))).catch(function () {});
      if (!wasStudent) {
        /* الأستاذ قفل: نقفل الجلسة للطالب كمان ونمسح الرسم عشان الجلسة الجاية تبدأ نضيفة */
        dd.update(dd.ref(db, path('control')), { open: false, closedAt: Date.now() }).catch(function () {});
        wipeStrokes();
      }
    }
    Live.pending = false;
    Live.role = null;
    Live.code = null;
    Live.remote = {};
    Live.own = [];
    Live.paused = false;
    Live.drag = null;
    Live.boardJson = null;
    document.body.classList.remove('is-live', 'is-live-student');
    if (wasStudent && Live.backup) {
      L.State.doc = Live.backup.doc;
      L.Persist = Live.backup.persist;
      Live.backup = null;
      L.State.tool = 'pen';
      if (L.UI && L.UI.syncTools) L.UI.syncTools();
    }
    paint();
    L.Render.redraw();
    renderTeacher();
    renderStudent();
    if (!silent) toast('الجلسة اتقفلت');
  }

  /* ---------- الطالب ---------- */
  /* الطالب بيسمع حالة الجلسة قبل ما يدخل: الفتح والقفل بيوصلوه لوحده */
  function watchSession() {
    var d = Live.mods.d;
    if (Live.watch) { try { Live.watch(); } catch (e) {} Live.watch = null; }
    Live.watch = d.onValue(d.ref(Live.db, path('control')), function (snap) {
      var v = snap.val() || {};
      Live.sessionOpen = !!v.open;
      if (Live.role === 'teacher') return;
      if (v.open) {
        if (!Live.role && Live.pending) enterStudent();
      } else if (Live.role === 'student') {
        teacherClosed();
      } else {
        renderStudentStatus();
      }
    });
  }

  function joinAsStudent(code) {
    code = String(code || '').trim().toLowerCase();
    if (!code) { toast('اكتب كود الجلسة'); return; }
    if (Live.role) return;
    toast('بدخل الجلسة…');
    loadSDK().then(signIn).then(function (user) {
      Live.uid = user.uid;
      Live.code = code;
      var d = Live.mods.d, db = Live.db;
      return d.get(d.ref(db, path('meta'))).then(function (snap) {
        var meta = snap.val();
        if (!meta || !meta.teacher) throw new Error('مفيش فصل بالكود ده');
        Live.teacherUid = meta.teacher;
        Live.pending = true;
        /* عضو عشان يقدر يقرا control (قواعد Firebase) ويستقبل إشارة الفتح */
        d.set(d.ref(db, path('members/' + Live.uid)), true).catch(function () {});
        startBeat();
        watchSession();
        return d.get(d.ref(db, path('control'))).then(function (s2) {
          var v = s2.val() || {};
          Live.sessionOpen = !!v.open;
          if (v.open) enterStudent(); else renderStudent();
        });
      });
    }).catch(function (e) {
      Live.lastError = String(e && e.message || e);
      toast('مش قادر أدخل: ' + Live.lastError, 6000);
      renderStudent();
    });
  }

  function enterStudent() {
    if (Live.role === 'student') return;
    if (!Live.mods) return;
    var d = Live.mods.d, db = Live.db;
    Live.pending = true;
    Live.role = 'student';
    d.set(d.ref(db, path('members/' + Live.uid)), true).catch(function () {});
    Live.boardJson = null;
    Live.backup = {
      doc: JSON.parse(JSON.stringify(L.State.doc)),
      persist: L.Persist
    };
    L.State.doc = { pages: [{ objects: [] }], current: 0, view: { scale: 1, tx: 0, ty: 0 } };
    L.Persist = { schedule: function () {}, saveNow: function () {} };
    L.State.tool = 'pen';
    if (L.UI && L.UI.syncTools) L.UI.syncTools();
    document.body.classList.add('is-live', 'is-live-student');
    L.Render.redraw();
    attachListeners();
    renderStudent();
    toast('دخلت الجلسة — اكتب بالقلم');
  }

  /* الأستاذ قفل الجلسة من عنده: نقفل عند الطالب كمان، والرابط يفضل معاه */
  function teacherClosed() {
    detach();
    Live.role = null;
    Live.remote = {};
    Live.own = [];
    Live.drag = null;
    Live.paused = false;
    Live.boardJson = null;
    document.body.classList.remove('is-live', 'is-live-student');
    if (Live.backup) {
      L.State.doc = Live.backup.doc;
      L.Persist = Live.backup.persist;
      Live.backup = null;
      L.State.tool = 'pen';
      if (L.UI && L.UI.syncTools) L.UI.syncTools();
    }
    paint();
    L.Render.redraw();
    renderStudent();
    toast('الأستاذ قفل الجلسة', 6000);
  }

  /* رسم الطالب: نمسك المؤشر قبل ما السبورة تشوفه */
  function onStudentDown(e) {
    if (Live.role !== 'student') return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    var t = e.target;
    if (t && t.closest && t.closest('.rail,.panel,.topbar,.bottombar,.selbar,.text-editor,.toast,.live-badge,.saved-hint')) return;
    if (Live.paused) { toast('الأستاذ وقف الرسم مؤقتًا'); return; }
    e.preventDefault();
    e.stopPropagation();
    var st = $('stage').getBoundingClientRect();
    var w = L.Render.toWorld(e.clientX - st.left, e.clientY - st.top);
    Live.drag = {
      color: L.State.color || '#04160f',
      width: penWidth(),
      pts: [[w.x, w.y]]
    };
    paint();
    try { $('stage').setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onStudentMove(e) {
    if (Live.role !== 'student' || !Live.drag) return;
    e.preventDefault();
    e.stopPropagation();
    var st = $('stage').getBoundingClientRect();
    var w = L.Render.toWorld(e.clientX - st.left, e.clientY - st.top);
    var last = Live.drag.pts[Live.drag.pts.length - 1];
    if (Math.hypot(w.x - last[0], w.y - last[1]) < 1.2) return;
    Live.drag.pts.push([w.x, w.y]);
    paint();
  }

  function onStudentUp(e) {
    if (Live.role !== 'student' || !Live.drag) return;
    e.preventDefault();
    e.stopPropagation();
    var s = Live.drag;
    if (s.pts.length === 1) s.pts.push([s.pts[0][0] + 0.6, s.pts[0][1] + 0.6]);
    Live.own.push({ color: s.color, width: s.width, pts: s.pts });
    Live.drag = null;
    pushStroke(s.pts, s.color, s.width);
    paint();
    try { $('stage').releasePointerCapture(e.pointerId); } catch (err) {}
  }

  /* ---------- الواجهة ---------- */
  function linkFor(code) {
    return location.origin + location.pathname + '#live=' + code;
  }

  function updateCount() {
    var el = $('liveCount');
    if (!el) return;
    var n = 0;
    Object.keys(Live.members || {}).forEach(function (k) {
      if (k !== Live.uid) n++;
    });
    el.textContent = n ? ('معاك في الجلسة ' + n + (n === 1 ? ' طالب' : ' طالب')) : 'مفيش طلبة لسه';
    var b = $('liveBadge');
    if (b && Live.role === 'teacher') b.textContent = 'مباشر · ' + n;
  }

  function renderTeacherUI() {
    badge();
    var on = Live.role === 'teacher';
    var startBtn = $('liveStart');
    var box = $('liveTeacherOn');
    if (!startBtn || !box) return;
    startBtn.hidden = on;
    box.hidden = !on;
    if (on) {
      var inp = $('liveLink');
      if (inp) inp.value = linkFor(Live.code);
      var pb = $('livePause');
      if (pb) pb.textContent = Live.paused ? 'سماح للطلبة بالرسم' : 'وقف رسم الطلبة';
      updateCount();
    }
  }

  function renderTeacher() { renderTeacherUI(); }

  function renderStudentStatus() {
    badge();
    var el = $('liveStudentMsg');
    if (!el) return;
    if (Live.role !== 'student') {
      el.textContent = (Live.pending && Live.code)
        ? 'الجلسة مقفولة دلوقتي — استنى الأستاذ يفتحها، والرابط اللي معاك هيفضل شغال.'
        : 'محتاج رابط الجلسة من الأستاذ.';
      return;
    }
    el.textContent = Live.paused ? 'الأستاذ وقف الرسم مؤقتًا.' : 'أنت في الجلسة — تقدر ترسم بالقلم.';
  }

  function renderStudent() {
    var joined = Live.role === 'student' || !!Live.pending;
    var jb = $('liveJoin'), lb = $('liveLeave'), ci = $('liveCode');
    if (jb) jb.hidden = joined;
    if (lb) lb.hidden = !joined;
    if (ci) ci.hidden = joined;
    renderStudentStatus();
  }

  function badge() {
    var b = $('liveBadge');
    if (!b) return;
    if (!Live.role) { b.hidden = true; return; }
    b.hidden = false;
    b.textContent = Live.role === 'teacher' ? 'مباشر · 0' : 'مباشر';
    if (Live.role === 'teacher') updateCount();
  }

  /* ---------- التهيئة ---------- */
  function init() {
    Live.canvas = $('live');
    if (!Live.canvas) return;
    Live.ctx = Live.canvas.getContext('2d');
    fitCanvas();
    badge();

    var _resize = L.Render.resize;
    L.Render.resize = function () {
      _resize.call(L.Render);
      fitCanvas();
      paint();
      if (Live.role === 'teacher') syncView();
    };
    var _redraw = L.Render.redraw;
    L.Render.redraw = function () {
      _redraw.call(L.Render);
      paint();
    };

    var _changed = L.State.changed;
    L.State.changed = function () {
      var r = _changed.apply(L.State, arguments);
      if (Live.role === 'teacher') {
        L.State.objects().forEach(function (o) {
          if (o && o.type === 'stroke' && !o._bc && o.points && o.points.length > 1) {
            o._bc = 1;
            pushStroke(o.points, o.color, o.width);
          }
        });
        syncBoard();
        syncView();
      }
      return r;
    };

    var stage = $('stage');
    stage.addEventListener('pointerdown', onStudentDown, true);
    stage.addEventListener('pointermove', onStudentMove, true);
    stage.addEventListener('pointerup', onStudentUp, true);
    stage.addEventListener('pointercancel', onStudentUp, true);

    /* أزرار اللوحة */
    var on = function (id, fn) {
      var el = $(id);
      if (el) el.addEventListener('click', fn);
    };
    on('liveStart', startTeacher);
    on('liveNew', newLink);
    on('livePause', togglePause);
    on('liveClear', clearStudents);
    on('liveEnd', function () { stop(); });
    on('liveCopy', function () {
      var inp = $('liveLink');
      if (!inp) return;
      inp.select();
      try {
        if (navigator.clipboard) navigator.clipboard.writeText(inp.value);
        else document.execCommand('copy');
        toast('الرابط اتنسخ');
      } catch (e) { toast('انسخ الرابط من الخانة'); }
    });
    on('liveJoin', function () {
      var ci = $('liveCode');
      joinAsStudent(ci ? ci.value : '');
    });
    on('liveLeave', function () { stop(); });

    document.querySelectorAll('[data-live-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('[data-live-tab]').forEach(function (x) {
          x.classList.remove('is-active');
        });
        b.classList.add('is-active');
        var which = b.dataset.liveTab;
        var t = $('liveTeacher'), s = $('liveStudent');
        if (t) t.hidden = which !== 'teacher';
        if (s) s.hidden = which !== 'student';
      });
    });

    /* رابط الجلسة في العنوان */
    var m = /#live=([a-z0-9]+)/i.exec(location.hash || '');
    if (m) {
      var code = m[1].toLowerCase();
      var tab = document.querySelector('[data-live-tab="student"]');
      if (tab) tab.click();
      joinAsStudent(code);
    }

    L.Render.redraw();
  }

  /* ---------- ملاءمة الشاشة أثناء الجلسة ----------
     بتضم رسم الطلبة اللي لسه على طبقة الجلسة (مش جزء من اللوح) */
  function fitAll() {
    var size = L.Render.size();
    var v = L.State.view();
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    L.State.objects().forEach(function (o) {
      var b = L.Render.bounds(o);
      if (!b) return;
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
    });
    Object.keys(Live.remote || {}).forEach(function (k) {
      var pts = Live.remote[k].pts || [];
      for (var i = 0; i < pts.length; i++) {
        minX = Math.min(minX, pts[i][0]); minY = Math.min(minY, pts[i][1]);
        maxX = Math.max(maxX, pts[i][0]); maxY = Math.max(maxY, pts[i][1]);
      }
    });
    if (!isFinite(minX) || maxX <= minX || maxY <= minY) {
      v.scale = 1; v.tx = 0; v.ty = 0;
    } else {
      var pad = 40;
      var sw = (maxX - minX) + pad * 2, sh = (maxY - minY) + pad * 2;
      var scale = Math.min(size.w / sw, size.h / sh, 2);
      v.scale = Math.max(0.3, scale);
      v.tx = (size.w - (maxX - minX) * v.scale) / 2 - minX * v.scale;
      v.ty = (size.h - (maxY - minY) * v.scale) / 2 - minY * v.scale;
    }
    L.Render.redraw();
    paint();
    if (Live.role === 'teacher') { syncBoard(); syncView(true); }
    if (L.Persist) L.Persist.schedule();
  }

  Live.init = init;
  Live.start = startTeacher;
  Live.join = joinAsStudent;
  Live.stop = stop;
  Live.paint = paint;
  Live.fitAll = fitAll;
  Live._state = Live;
  L.Live = Live;
})(window.Lawh);

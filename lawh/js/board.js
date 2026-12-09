/* لوح الفجر — الملف ٤: الإدخال والأدوات (لمس وماوس) */
window.Lawh = window.Lawh || {};
(function (L) {
  'use strict';

  var stage, pointers = new Map();
  var mode = 'idle';
  var live = null;          // الكائن الذي يُرسم الآن
  var dragInfo = null;
  var gesture = null;
  var laserTrail = [];
  var laserRAF = 0;
  var lastTap = { t: 0, x: 0, y: 0 };
  var selected = null;

  function pt(e) {
    var r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function world(e) {
    var p = pt(e);
    return L.Render.toWorld(p.x, p.y);
  }
  function penWidth() {
    var sizes = [2.2, 4.2, 7.5];
    var w = sizes[L.State.sizeIndex] || 4.2;
    if (document.body.classList.contains('present')) w *= 1.7;
    return w;
  }

  /* ---------- إصابة الكائنات ---------- */
  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len = dx * dx + dy * dy;
    if (len === 0) return Math.hypot(px - x1, py - y1);
    var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitObject(o, wx, wy) {
    var tol = 10 / L.State.view().scale;
    if (o.type === 'stroke') {
      for (var i = 1; i < o.points.length; i++) {
        if (distToSegment(wx, wy, o.points[i - 1][0], o.points[i - 1][1], o.points[i][0], o.points[i][1])
          < (o.tool === 'highlighter' ? o.width * 1.6 : o.width / 2 + tol)) return true;
      }
      if (o.points.length === 1) {
        return Math.hypot(wx - o.points[0][0], wy - o.points[0][1]) < o.width + tol;
      }
      return false;
    }
    var b = L.Render.bounds(o);
    return wx >= b.x - tol && wx <= b.x + b.w + tol && wy >= b.y - tol && wy <= b.y + b.h + tol;
  }

  function topObjectAt(wx, wy) {
    var objs = L.State.objects();
    for (var i = objs.length - 1; i >= 0; i--) {
      if (hitObject(objs[i], wx, wy)) return objs[i];
    }
    return null;
  }

  function objectsUnder(wx, wy) {
    return L.State.objects().filter(function (o) { return hitObject(o, wx, wy); });
  }

  /* ---------- التحديد ---------- */
  function select(o) {
    selected = o || null;
    L.Render.drawOverlay({ selection: selected, laser: [] });
    L.State.emit('select', selected);
  }
  function selectionHandleHit(sx, sy) {
    if (!selected) return false;
    var b = L.Render.bounds(selected);
    var p = L.Render.toScreen(b.x + b.w, b.y + b.h);
    return Math.hypot(sx - p.x, sy - p.y) < 22;
  }

  /* ---------- الليزر ---------- */
  function laserLoop() {
    laserTrail = laserTrail.filter(function (p) { return Date.now() - p.t < 900; });
    L.Render.drawOverlay({ laser: laserTrail, selection: null });
    if (laserTrail.length) {
      laserRAF = requestAnimationFrame(laserLoop);
    } else {
      laserRAF = 0;
      L.Render.clearOverlay();
    }
  }

  /* ---------- بدء الإجراء ---------- */
  function beginAction(e) {
    var w = world(e);
    var p = pt(e);
    var tool = L.State.tool;

    if (tool === 'pen' || tool === 'highlighter') {
      L.History.snapshot();
      live = {
        type: 'stroke', tool: tool, color: L.State.color,
        width: tool === 'highlighter' ? penWidth() : penWidth(),
        points: [[w.x, w.y]]
      };
      L.State.objects().push(live);
      mode = 'draw';
      L.Render.liveSegment(live, 0);
      return;
    }

    if (tool === 'eraser') {
      L.History.snapshot();
      mode = 'erase';
      eraseAt(w.x, w.y);
      return;
    }

    if (tool === 'laser') {
      mode = 'laser';
      laserTrail.push({ x: w.x, y: w.y, t: Date.now() });
      if (!laserRAF) laserRAF = requestAnimationFrame(laserLoop);
      return;
    }

    if (tool === 'arrow' || tool === 'rect') {
      L.History.snapshot();
      live = tool === 'rect'
        ? { type: 'rect', x1: w.x, y1: w.y, x2: w.x, y2: w.y, color: L.State.color, width: penWidth() }
        : { type: 'arrow', x1: w.x, y1: w.y, x2: w.x, y2: w.y, color: L.State.color, width: penWidth() };
      L.State.objects().push(live);
      mode = 'shape';
      return;
    }

    if (tool === 'text') {
      L.State.emit('want-text', { x: p.x, y: p.y, wx: w.x, wy: w.y });
      return;
    }

    // أداة التحريك
    if (selectionHandleHit(p.x, p.y)) {
      L.History.snapshot();
      dragInfo = { kind: 'resize', obj: selected, start: w, orig: JSON.parse(JSON.stringify({
        x: selected.x, y: selected.y, w: selected.w, h: selected.h, size: selected.size
      })) };
      mode = 'resize';
      return;
    }
    var hit = topObjectAt(w.x, w.y);
    if (hit) {
      L.History.snapshot();
      select(hit);
      dragInfo = {
        kind: 'move', obj: hit, start: w,
        orig: { x: hit.x, y: hit.y, x1: hit.x1, y1: hit.y1, x2: hit.x2, y2: hit.y2 },
        origPoints: hit.type === 'stroke' ? hit.points.map(function (pp) { return [pp[0], pp[1]]; }) : null
      };
      mode = 'drag';
      return;
    }
    select(null);
    // سحب المساحة = تحريك السبورة
    var v = L.State.view();
    gesture = { kind: 'pan', startView: { tx: v.tx, ty: v.ty }, start: p };
    mode = 'pan';
  }

  function eraseAt(wx, wy) {
    var hits = objectsUnder(wx, wy);
    if (!hits.length) return;
    var objs = L.State.objects();
    hits.forEach(function (o) {
      var i = objs.indexOf(o);
      if (i > -1) objs.splice(i, 1);
    });
    if (selected && hits.indexOf(selected) > -1) select(null);
    L.Render.redraw();
    L.State.changed();
  }

  /* ---------- الحركة ---------- */
  function moveAction(e) {
    var w = world(e);
    var p = pt(e);

    if (mode === 'draw' && live) {
      var events = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e];
      for (var i = 0; i < events.length; i++) {
        var cw = world(events[i]);
        live.points.push([cw.x, cw.y]);
        L.Render.liveSegment(live, live.points.length - 2);
      }
      return;
    }

    if (mode === 'erase') { eraseAt(w.x, w.y); return; }

    if (mode === 'laser') {
      laserTrail.push({ x: w.x, y: w.y, t: Date.now() });
      if (!laserRAF) laserRAF = requestAnimationFrame(laserLoop);
      return;
    }

    if (mode === 'shape' && live) {
      live.x2 = w.x; live.y2 = w.y;
      L.Render.redraw();
      return;
    }

    if (mode === 'drag' && dragInfo) {
      var dx = w.x - dragInfo.start.x, dy = w.y - dragInfo.start.y;
      var o = dragInfo.obj;
      if (o.type === 'stroke') {
        var src = dragInfo.origPoints || [];
        o.points = src.map(function (pp) { return [pp[0] + dx, pp[1] + dy]; });
      } else if (o.type === 'rect' || o.type === 'arrow') {
        o.x1 = dragInfo.orig.x1 + dx; o.y1 = dragInfo.orig.y1 + dy;
        o.x2 = dragInfo.orig.x2 + dx; o.y2 = dragInfo.orig.y2 + dy;
      } else {
        o.x = dragInfo.orig.x + dx;
        o.y = dragInfo.orig.y + dy;
      }
      L.Render.redraw();
      L.Render.drawOverlay({ selection: o, laser: [] });
      return;
    }

    if (mode === 'resize' && dragInfo) {
      var ob = dragInfo.obj, org = dragInfo.orig;
      var ddx = w.x - dragInfo.start.x;
      if (ob.type === 'quran') {
        if (ob.mode === 'page') ob.w = Math.max(100, org.w + ddx);
        else { ob.w = Math.max(240, org.w + ddx * 1.2); ob._m = null; }
      } else if (ob.type === 'ayah') {
        ob.w = Math.max(180, org.w + ddx * 1.2);
      } else if (ob.type === 'image' || ob.type === 'card') {
        var ratio = org.h && org.w ? org.h / org.w : 0.6;
        var nw = Math.max(80, (org.w || 200) + ddx);
        ob.w = nw;
        if (org.h) ob.h = nw * ratio;
        if (ob.type === 'card') { ob.h = Math.max(60, nw * ratio); ob.w = nw; }
      } else if (ob.type === 'lesson') {
        ob.w = Math.max(240, org.w + ddx * 1.2);
        ob._m = null;
      } else if (ob.type === 'text' || ob.type === 'stamp') {
        ob.size = Math.max(12, (org.size || 24) + ddx * 0.6);
      }
      L.Render.redraw();
      L.Render.drawOverlay({ selection: ob, laser: [] });
      L.State.emit('select', ob);
      return;
    }

    if (mode === 'pan' && gesture) {
      var v = L.State.view();
      v.tx = gesture.startView.tx + (p.x - gesture.start.x);
      v.ty = gesture.startView.ty + (p.y - gesture.start.y);
      L.Render.redraw();
      L.Render.drawOverlay({ selection: selected, laser: [] });
      return;
    }

    if (mode === 'gesture' && gesture && pointers.size >= 2) {
      applyGesture();
    }
  }

  /* ---------- إيماءتان: تكبير وتحريك ---------- */
  function twoPointerState() {
    var arr = Array.from(pointers.values());
    var a = arr[0], b = arr[1];
    return {
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      dist: Math.hypot(a.x - b.x, a.y - b.y)
    };
  }

  function applyGesture() {
    var st = twoPointerState();
    var v = L.State.view();
    var scale = Math.max(0.3, Math.min(5, gesture.startScale * (st.dist / (gesture.startDist || st.dist || 1))));
    // نثبت النقطة الوسطى أثناء التكبير
    var wx = (gesture.startCx - gesture.startView.tx) / gesture.startScale;
    var wy = (gesture.startCy - gesture.startView.ty) / gesture.startScale;
    v.scale = scale;
    v.tx = st.cx - wx * scale;
    v.ty = st.cy - wy * scale;
    L.Render.redraw();
    L.Render.clearOverlay();
  }

  /* ---------- النهاية ---------- */
  function endAction(e) {
    if (mode === 'draw' && live) {
      if (live.points.length === 1) {
        // نقطة واحدة: نرسم دائرة صغيرة
        live.points.push([live.points[0][0] + 0.6, live.points[0][1] + 0.6]);
      }
      live = null;
      L.Render.redraw();
      L.State.changed();
    } else if (mode === 'shape' && live) {
      var tiny = Math.hypot(live.x2 - live.x1, live.y2 - live.y1) < 6;
      if (tiny) {
        var objs = L.State.objects();
        var idx = objs.indexOf(live);
        if (idx > -1) objs.splice(idx, 1);
      }
      live = null;
      L.Render.redraw();
      L.State.changed();
    } else if (mode === 'drag' || mode === 'resize') {
      L.State.changed();
      L.Render.drawOverlay({ selection: selected, laser: [] });
    } else if (mode === 'erase') {
      L.State.changed();
    } else if (mode === 'pan') {
      if (L.Persist) L.Persist.schedule();
    }
    if (mode !== 'gesture') mode = 'idle';
    dragInfo = null;
    gesture = null;
  }

  /* ---------- ربط الأحداث ---------- */
  function onDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    // رفض راحة اليد: لو فيه قلم شغّال، اتجاهل اللمس
    if (e.pointerType === 'touch') {
      var hasPen = Array.from(pointers.values()).some(function (p) { return p.type === 'pen'; });
      if (hasPen) return;
    }
    // أي ضغطة على أدوات الواجهة (شريط، لوحة، قائمة) ما ترسمش على السبورة
    if (e.target && e.target.closest &&
        e.target.closest('.rail,.palette,.panel,.topbar,.bottombar,.selbar,.text-editor,.saved-hint,.toast')) return;
    if (e.target && e.target.setPointerCapture) {
      try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    pointers.set(e.pointerId, { x: pt(e).x, y: pt(e).y, type: e.pointerType });

    if (pointers.size === 2) {
      // إلغاء الرسم الجاري والتحول إلى إيماءة
      if (mode === 'draw' && live) { live = null; L.Render.redraw(); }
      if (mode === 'shape' && live) { live = null; L.Render.redraw(); }
      dragInfo = null;
      var v = L.State.view();
      var st = twoPointerState();
      gesture = {
        kind: 'pinch', startView: { tx: v.tx, ty: v.ty }, startScale: v.scale,
        startDist: st.dist || 1, startCx: st.cx, startCy: st.cy
      };
      mode = 'gesture';
      return;
    }
    if (pointers.size > 2) return;

    var p = pt(e);
    // ضغطة على زرار التشغيل/الإيقاف اللي على بلوك القرآن
    if (L.Render.playHit && L.Play) {
      var wpt = L.Render.toWorld(p.x, p.y);
      var playObj = L.Render.playHit(wpt.x, wpt.y);
      if (playObj) {
        pointers.delete(e.pointerId);
        L.Play.toggle(playObj);
        return;
      }
    }
    var now = Date.now();
    var isDouble = now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 26;
    lastTap = { t: now, x: p.x, y: p.y };

    if (isDouble) {
      var w = L.Render.toWorld(p.x, p.y);
      var obj = topObjectAt(w.x, w.y);
      if (obj && obj.type === 'ayah') {
        L.State.emit('play-ayah', obj);
        return;
      }
    }
    beginAction(e);
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: pt(e).x, y: pt(e).y, type: e.pointerType });
    if (mode === 'gesture') { applyGesture(); return; }
    if (pointers.size > 1 && mode !== 'gesture') return;
    moveAction(e);
    if (e.cancelable) e.preventDefault();
  }

  function onUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (mode === 'gesture') {
      if (pointers.size < 2) {
        mode = 'idle';
        gesture = null;
      }
      return;
    }
    if (pointers.size === 0) endAction(e);
  }

  var Board = {
    init: function () {
      stage = document.getElementById('stage');
      stage.addEventListener('pointerdown', onDown);
      stage.addEventListener('pointermove', onMove);
      stage.addEventListener('pointerup', onUp);
      stage.addEventListener('pointercancel', onUp);
      stage.addEventListener('pointerleave', function (e) {
        if (e.pointerType === 'mouse' && pointers.has(e.pointerId)) onUp(e);
      });
      stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      // عجلة الماوس: تكبير حول المؤشر
      stage.addEventListener('wheel', function (e) {
        // عجلة الماوس فوق الشريط أو اللوحات تسكرولها هي، مش تزوّم السبورة
        if (e.target && e.target.closest &&
            e.target.closest('.rail,.palette,.panel,.bottombar,.topbar,.selbar,.text-editor')) return;
        e.preventDefault();
        var p = pt(e);
        var v = L.State.view();
        var factor = Math.exp(-e.deltaY * 0.0016);
        var scale = Math.max(0.3, Math.min(5, v.scale * factor));
        var wx = (p.x - v.tx) / v.scale, wy = (p.y - v.ty) / v.scale;
        v.scale = scale;
        v.tx = p.x - wx * scale;
        v.ty = p.y - wy * scale;
        L.Render.redraw();
        L.Render.drawOverlay({ selection: selected, laser: [] });
        if (L.Persist) L.Persist.schedule();
      }, { passive: false });

      L.State.on('change', function () {
        if (selected && L.State.objects().indexOf(selected) === -1) select(null);
      });
    },

    select: select,
    selected: function () { return selected; },
    topObjectAt: topObjectAt,
    hitObject: hitObject,
    laserClear: function () { laserTrail = []; L.Render.clearOverlay(); },

    /* ملاءمة المحتوى للشاشة */
    fit: function () {
      var objs = L.State.objects();
      var v = L.State.view();
      var size = L.Render.size();
      if (!objs.length) { v.scale = 1; v.tx = 0; v.ty = 0; }
      else {
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        objs.forEach(function (o) {
          var b = L.Render.bounds(o);
          minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
          maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
        });
        var pad = 40;
        var sw = (maxX - minX) + pad * 2, sh = (maxY - minY) + pad * 2;
        var scale = Math.min(size.w / sw, size.h / sh, 2);
        v.scale = Math.max(0.3, scale);
        v.tx = (size.w - (maxX - minX) * v.scale) / 2 - minX * v.scale;
        v.ty = (size.h - (maxY - minY) * v.scale) / 2 - minY * v.scale;
      }
      L.Render.redraw();
      L.Render.drawOverlay({ selection: selected, laser: [] });
      if (L.Persist) L.Persist.schedule();
    }
  };

  L.Board = Board;
})(window.Lawh);

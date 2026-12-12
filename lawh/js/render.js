/* لوح الفجر — الملف ٣: الرسم على الكانفس */
window.Lawh = window.Lawh || {};
(function (L) {
  'use strict';

  var board = null, overlay = null, bctx = null, octx = null;
  var dpr = 1, cssW = 0, cssH = 0;
  var images = {};       // src -> HTMLImageElement
  var FONT_UI = "'Tajawal', system-ui, sans-serif";
  var FONT_QURAN = "'Amiri Quran', 'Tajawal', serif";
  /* عناوين الكانفس بـTajawal: Reem Kufi ح/ع/غ/خ الوسطية فيها ملتبسة على لوح تعليمي،
     فهي للشعار والواجهة بس. مفيش مسافة حروف زيادة عشان الحروف المتصلة تفضل موصولة. */
  var FONT_HEAD = "'Tajawal', system-ui, sans-serif";
  var HEAD_SCALE = 1.12;
  function headFs(base) { return Math.max(9, Math.round(base * HEAD_SCALE)); }

  function ensureImage(src, onReady) {
    var cached = images[src];
    if (cached) {
      /* لو الصورة محمّلة خلاص، الرسم الحالي بيرسمها؛ مفيش داعي ننده الـ callback
         وإلا النداء المتزامن يعمل إعادة رسم جوه إعادة رسم (recursion) */
      if (cached.complete && cached.naturalWidth) return cached;
      if (onReady) { cached._cbs = cached._cbs || []; cached._cbs.push(onReady); }
      return cached;
    }
    var img = new Image();
    if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous';
    img._cbs = onReady ? [onReady] : [];
    var fire = function () {
      var cbs = img._cbs || [];
      img._cbs = [];
      for (var i = 0; i < cbs.length; i++) { try { cbs[i](); } catch (e) {} }
    };
    img.onload = fire;
    img.onerror = fire;
    img.src = src;
    images[src] = img;
    return img;
  }

  /* ---------- قياس حدود صفحة المصحف داخل الصورة ----------
     صور الصفحات بتيجي بهوامش بيضا مختلفة من صفحة لصفحة، فبنقيس
     حدود المحتوى مرة واحدة لكل صورة وبنرسم المقصوص في إطار ثابت. */
  var pageBoxes = {};

  function measurePage(img) {
    var key = img.src;
    if (pageBoxes[key] !== undefined) return pageBoxes[key];
    var box = null;
    try {
      var sw = 270;
      var sh = Math.max(1, Math.round(sw * img.naturalHeight / img.naturalWidth));
      var cv = document.createElement('canvas');
      cv.width = sw; cv.height = sh;
      var cx2 = cv.getContext('2d');
      cx2.drawImage(img, 0, 0, sw, sh);
      var d = cx2.getImageData(0, 0, sw, sh).data;
      var minx = sw, miny = sh, maxx = -1, maxy = -1;
      for (var y = 0; y < sh; y++) {
        for (var x = 0; x < sw; x++) {
          var i = (y * sw + x) * 4;
          if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) {
            if (x < minx) minx = x;
            if (x > maxx) maxx = x;
            if (y < miny) miny = y;
            if (y > maxy) maxy = y;
          }
        }
      }
      if (maxx > minx && maxy > miny) {
        var k = img.naturalWidth / sw;
        var pad = 2 * k;
        box = {
          x: Math.max(0, minx * k - pad),
          y: Math.max(0, miny * k - pad),
          w: Math.min(img.naturalWidth - Math.max(0, minx * k - pad), (maxx - minx + 1) * k + pad * 2),
          h: Math.min(img.naturalHeight - Math.max(0, miny * k - pad), (maxy - miny + 1) * k + pad * 2)
        };
      }
    } catch (e) { box = null; }
    pageBoxes[key] = box;
    return box;
  }

  /* ---------- قياس النص والالتفاف ---------- */
  function wrapLines(ctx, text, maxWidth) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  /* مساحة تحت البلوك لزرار التشغيل */
  function playFont(o) {
    return Math.max(13, Math.min(19, Math.round((o.w || 300) * 0.034)));
  }
  function playSpace(o) {
    var fs = playFont(o);
    return Math.max(34, fs * 2.5) + Math.max(8, fs * 0.55) * 2;
  }

  function ayahMetrics(obj) {
    var m = obj._m;
    if (m && m.text === obj.text && m.size === obj.size && m.w === obj.w) return m;
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    var pad = Math.round(obj.size * 0.6);
    ctx.font = obj.size + 'px ' + FONT_QURAN;
    var lines = wrapLines(ctx, obj.text, Math.max(40, obj.w - pad * 2));
    var lh = obj.size * 1.85;
    m = {
      text: obj.text, size: obj.size, w: obj.w,
      pad: pad, lines: lines, lh: lh,
      h: lines.length * lh + pad * 2 + Math.round(obj.size * 1.1) + playSpace(obj)
    };
    obj._m = m;
    return m;
  }

  /* ---------- بلوك درس (نور البيان) ---------- */
  var AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function arNum(n) {
    return String(n).split('').map(function (d) {
      return AR_DIGITS[+d] !== undefined ? AR_DIGITS[+d] : d;
    }).join('');
  }

  function lessonMetrics(o) {
    var words = o.words || [];
    var key = 'lesson|' + o.w + '|' + o.size + '|' + (o.maxCols || 5) + '|' + words.join('~');
    if (o._m && o._mk === key) return o._m;
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    var size = o.size || 30;
    var pad = Math.round(size * 1.1);
    var headH = Math.round(size * 2.7);
    var gap = Math.round(size * 0.55);
    var inner = Math.max(80, o.w - pad * 2);
    // الشاشة الضيقة بتحافظ على أعمدة الصفحة المطبوعة (الصف هو وحدة الصفحة)،
    // والكروت هي اللي بتصغر؛ الشاشة الواسعة زي ما هي.
    var cols = (o.w < 480)
      ? Math.max(1, Math.min(o.maxCols || 5, words.length || 1))
      : Math.max(1, Math.min(o.maxCols || 5, Math.floor(inner / (size * 3.2))));
    var cellW = (inner - gap * (cols - 1)) / cols;
    var rowH = Math.round(size * 2.1);
    ctx.save();
    ctx.font = size + 'px ' + FONT_QURAN;
    var cells = words.map(function (w, i) {
      var col = i % cols, row = Math.floor(i / cols);
      var tw = ctx.measureText(w).width;
      // نسيب ٦٪ هامش: امتداد الحركات والمدّات في خط القرآن بيزيد عن عرض القياس
      var fit = cellW * 0.94;
      var fs = tw > fit ? Math.max(10, size * fit / tw) : size;
      return {
        text: w,
        dx: o.w - pad - cellW / 2 - col * (cellW + gap),
        dy: headH + rowH * row + rowH / 2,
        fs: fs
      };
    });
    ctx.restore();
    var rows = Math.ceil(words.length / cols);
    var m = { pad: pad, headH: headH, rowH: rowH, cols: cols, cells: cells,
              h: headH + rows * rowH + pad };
    o._m = m;
    o._mk = key;
    return m;
  }

  function drawLesson(ctx, o) {
    var m = lessonMetrics(o);
    ctx.save();
    ctx.fillStyle = 'rgba(248,243,231,0.97)';
    ctx.strokeStyle = 'rgba(201,154,59,0.8)';
    ctx.lineWidth = 2;
    roundRect(ctx, o.x, o.y, o.w, m.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c99a3b';
    roundRect(ctx, o.x + o.w - 6, o.y + 12, 4, m.h - 24, 2);
    ctx.fill();
    ctx.fillStyle = '#0b4a33';
    var tFs = headFs((o.size || 30) * 0.72);
    // رقم الصفحة قاعد على الشمال — العنوان لازم يقف قبله ما يتلاقوش (شاشة ضيقة)
    var labFs0 = Math.round((o.size || 30) * 0.5);
    var labW = 0;
    if (o.page) {
      ctx.font = '500 ' + labFs0 + 'px ' + FONT_UI;
      labW = ctx.measureText('ص ' + arNum(o.page)).width;
    }
    var titleAvail = o.w - m.pad * 2 - (labW + (o.size || 30) * 1.1) * 2;
    ctx.font = '700 ' + tFs + 'px ' + FONT_HEAD;
    while (tFs > 9 && ctx.measureText(o.title || '').width > titleAvail) {
      tFs -= 1;
      ctx.font = '700 ' + tFs + 'px ' + FONT_HEAD;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(o.title || '', o.x + (o.w - m.pad) / 2, o.y + m.headH * 0.5);
    if (o.page) {
      ctx.fillStyle = 'rgba(11,74,51,0.45)';
      ctx.font = '500 ' + labFs0 + 'px ' + FONT_UI;
      ctx.textAlign = 'right';
      ctx.fillText('ص ' + arNum(o.page), o.x + m.pad + (o.size || 30) * 1.2, o.y + m.headH * 0.5);
      ctx.textAlign = 'center';
    }
    ctx.strokeStyle = 'rgba(201,154,59,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(o.x + m.pad, o.y + m.headH * 0.82);
    ctx.lineTo(o.x + o.w - m.pad, o.y + m.headH * 0.82);
    ctx.stroke();
    ctx.fillStyle = '#10231b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    m.cells.forEach(function (c) {
      ctx.font = c.fs + 'px ' + FONT_QURAN;
      ctx.fillText(c.text, o.x + c.dx, o.y + c.dy);
    });
    ctx.restore();
  }

  /* ---------- بلوك جدول (أشكال الحروف) ---------- */
  function tableMetrics(o) {
    var rows = o.rows || [];
    var key = 'table|' + o.w + '|' + o.size + '|' + (o.groups || 1) + '|' + rows.length +
              '|' + (o.examples || []).join('~');
    if (o._m && o._mk === key) return o._m;
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    var size = o.size || 28;
    var pad = Math.round(size * 0.9);
    var headH = Math.round(size * 2.4);
    var labH = Math.round(size * 0.95);
    var rowH = Math.round(size * 1.45);
    var inner = Math.max(80, o.w - pad * 2);
    var ncols = (o.cols && o.cols.length) || 4;
    var groups = Math.max(1, o.groups || 1);
    var rowsPerGroup = Math.ceil(rows.length / groups) || 1;
    var groupW = inner / groups;
    var colW = groupW / ncols;
    var cells = [];
    ctx.save();
    ctx.font = size + 'px ' + FONT_QURAN;
    rows.forEach(function (r, ri) {
      var g = Math.floor(ri / rowsPerGroup);
      var rr = ri % rowsPerGroup;
      r.forEach(function (t, ci) {
        if (!t) return;
        var tw = ctx.measureText(t).width;
        var fs = tw > colW * 0.82 ? Math.max(8, size * colW * 0.82 / tw) : size;
        cells.push({ text: t, ci: ci, g: g, rr: rr, fs: fs });
      });
    });
    var hamzaH = (o.hamza && o.hamza.length) ? Math.round(size * 1.9) : 0;
    var exH = 0;
    var exFs = Math.max(8, Math.round(size * 0.52));
    if (o.examples && o.examples.length) {
      exH = Math.round(size * 1.7);
      ctx.font = exFs + 'px ' + FONT_QURAN;
      var lw = ctx.measureText(o.examples.join('  •  ')).width;
      if (lw > inner) exFs = Math.max(7, Math.floor(exFs * inner / lw));
    }
    ctx.restore();
    var m = {
      pad: pad, headH: headH, labH: labH, rowH: rowH, colW: colW, groupW: groupW,
      ncols: ncols, groups: groups, rowsPerGroup: rowsPerGroup, cells: cells,
      hamzaH: hamzaH, exH: exH, exFs: exFs,
      h: headH + labH + rowsPerGroup * rowH + hamzaH + exH + pad
    };
    o._m = m;
    o._mk = key;
    return m;
  }

  function drawTable(ctx, o) {
    var m = tableMetrics(o);
    var size = o.size || 28;
    var right = o.x + o.w - m.pad;
    var left = o.x + m.pad;
    ctx.save();
    ctx.fillStyle = 'rgba(248,243,231,0.97)';
    ctx.strokeStyle = 'rgba(201,154,59,0.8)';
    ctx.lineWidth = 2;
    roundRect(ctx, o.x, o.y, o.w, m.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c99a3b';
    roundRect(ctx, o.x + o.w - 6, o.y + 12, 4, m.h - 24, 2);
    ctx.fill();
    ctx.fillStyle = '#0b4a33';
    var tFsT = headFs(size * 0.7);
    ctx.font = '700 ' + tFsT + 'px ' + FONT_HEAD;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(o.title || '', o.x + (o.w - m.pad) / 2, o.y + m.headH * 0.5);
    if (o.page) {
      ctx.fillStyle = 'rgba(11,74,51,0.45)';
      ctx.font = '500 ' + Math.round(size * 0.5) + 'px ' + FONT_UI;
      ctx.textAlign = 'right';
      ctx.fillText('ص ' + arNum(o.page), left + size * 1.2, o.y + m.headH * 0.5);
    }
    ctx.strokeStyle = 'rgba(201,154,59,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, o.y + m.headH * 0.82);
    ctx.lineTo(right, o.y + m.headH * 0.82);
    ctx.stroke();
    var labFs = Math.max(8, Math.round(size * 0.46));
    for (var g = 0; g < m.groups; g++) {
      var gRight = right - m.groupW * g;
      var gTop = o.y + m.headH;
      var gBot = gTop + m.labH + m.rowsPerGroup * m.rowH;
      ctx.fillStyle = 'rgba(11,74,51,0.5)';
      ctx.font = '600 ' + labFs + 'px ' + FONT_UI;
      ctx.textAlign = 'center';
      (o.cols || []).forEach(function (lab, ci) {
        ctx.fillText(lab, gRight - m.colW * ci - m.colW / 2, gTop + m.labH * 0.55);
      });
      ctx.strokeStyle = 'rgba(201,154,59,0.3)';
      ctx.beginPath();
      for (var ci2 = 0; ci2 <= m.ncols; ci2++) {
        var gx = gRight - m.colW * ci2;
        ctx.moveTo(gx, gTop + m.labH);
        ctx.lineTo(gx, gBot);
      }
      for (var rr2 = 0; rr2 <= m.rowsPerGroup; rr2++) {
        var gy = gTop + m.labH + rr2 * m.rowH;
        ctx.moveTo(gRight, gy);
        ctx.lineTo(gRight - m.groupW, gy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#10231b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    m.cells.forEach(function (c) {
      var gR = right - m.groupW * c.g;
      var gT = o.y + m.headH + m.labH;
      ctx.font = c.fs + 'px ' + FONT_QURAN;
      ctx.fillText(c.text, gR - m.colW * c.ci - m.colW / 2, gT + c.rr * m.rowH + m.rowH / 2);
    });
    var baseY = o.y + m.headH + m.labH + m.rowsPerGroup * m.rowH;
    if (m.hamzaH) {
      ctx.fillStyle = 'rgba(11,74,51,0.5)';
      ctx.font = '600 ' + labFs + 'px ' + FONT_UI;
      ctx.textAlign = 'right';
      ctx.fillText('الهمزة', right, baseY + m.hamzaH * 0.5);
      ctx.fillStyle = '#10231b';
      ctx.font = size + 'px ' + FONT_QURAN;
      ctx.textAlign = 'center';
      var hz = o.hamza;
      var span = Math.min(m.groupW * 1.3, right - left - size * 4);
      var step = span / Math.max(1, hz.length);
      hz.forEach(function (t, i) {
        ctx.fillText(t, right - size * 3.2 - step * i - step / 2, baseY + m.hamzaH * 0.5);
      });
      baseY += m.hamzaH;
    }
    if (m.exH && o.examples && o.examples.length) {
      ctx.fillStyle = 'rgba(11,74,51,0.75)';
      ctx.font = m.exFs + 'px ' + FONT_QURAN;
      ctx.textAlign = 'center';
      ctx.fillText(o.examples.join('  •  '), o.x + (o.w - m.pad) / 2, baseY + m.exH * 0.5);
    }
    ctx.restore();
  }

  function cardMetrics(obj) {
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    ctx.font = '700 ' + obj.size + 'px ' + FONT_QURAN;
    var tw = ctx.measureText(obj.text || ' ').width;
    var w = obj.w || Math.max(120, tw + obj.size * 1.6);
    var h = obj.h || obj.size * 1.9;
    return { w: w, h: h };
  }

  /* ---------- أشكال ---------- */
  function drawStroke(ctx, s) {
    var pts = s.points;
    if (!pts || pts.length < 2) {
      if (pts && pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], Math.max(0.6, s.width / 2), 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
      }
      return;
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color;
    if (s.tool === 'highlighter') {
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = s.width * 3.2;
    } else {
      ctx.lineWidth = s.width;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  function drawArrowHead(ctx, x1, y1, x2, y2, size) {
    var ang = Math.atan2(y2 - y1, x2 - x1);
    var a = size * 3.2;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - a * Math.cos(ang - 0.42), y2 - a * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - a * Math.cos(ang + 0.42), y2 - a * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  function drawAyah(ctx, o) {
    var m = ayahMetrics(o);
    var x = o.x, y = o.y, w = o.w, h = m.h;
    ctx.save();
    // خلفية البطاقة
    ctx.fillStyle = 'rgba(248,243,231,0.97)';
    ctx.strokeStyle = 'rgba(201,154,59,0.75)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    // شريط ذهبي
    ctx.fillStyle = '#c99a3b';
    roundRect(ctx, x + w - 6, y + 8, 4, h - 16, 2);
    ctx.fill();
    // النص
    ctx.fillStyle = '#10231b';
    ctx.font = o.size + 'px ' + FONT_QURAN;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    var cx = x + (w - m.pad) / 2;
    for (var i = 0; i < m.lines.length; i++) {
      ctx.fillText(m.lines[i], cx, y + m.pad + m.lh * (i + 0.5));
    }
    // المرجع
    ctx.font = '500 ' + Math.max(11, Math.round(o.size * 0.42)) + 'px ' + FONT_UI;
    ctx.fillStyle = '#6b7a72';
    var refName = o.surahName ? o.surahName.replace(/سُورَةُ\s*/, 'سورة ') : '';
    if (L.Quran && L.Quran.cleanName) refName = L.Quran.cleanName(refName);
    ctx.fillText(refName ? refName + ' • ' + o.numberInSurah : '', cx,
      y + m.h - m.pad * 0.55);
    ctx.restore();
  }

  function drawCard(ctx, o) {
    var cm = cardMetrics(o);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c99a3b';
    ctx.lineWidth = 3;
    roundRect(ctx, o.x, o.y, cm.w, cm.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = o.color || '#0b4a33';
    ctx.font = '700 ' + o.size + 'px ' + FONT_QURAN;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(o.text, o.x + cm.w / 2, o.y + cm.h / 2);
    ctx.restore();
  }

  var AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  function arabicNum(n) {
    return String(n).split('').map(function (d) {
      return AR_DIGITS[+d] !== undefined ? AR_DIGITS[+d] : d;
    }).join('');
  }

  /* ---------- بلوك القرآن (آية / نطاق / سورة / صفحة) ---------- */
  function quranKey(o) {
    return o.mode + '|' + o.w + '|' + o.size + '|' + (o.ayahs ? o.ayahs.length : 0) + '|' +
      (o.ayahs && o.ayahs.length ? o.ayahs[0].t.length + ':' + o.ayahs[o.ayahs.length - 1].t.length : '') +
      '|' + (o.page || '') + '|' + (o.from || '') + '|' + (o.to || '');
  }

  function quranMetrics(o) {
    var key = quranKey(o);
    if (o._m && o._mk === key) return o._m;
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    var size = o.size, pad = Math.round(size * 0.9);
    var headH = Math.round(size * 2.4);
    var inner = Math.max(60, o.w - pad * 2);
    var lh = size * 1.95;
    var markerSpace = size * 1.9;
    var lines = [];
    ctx.font = size + 'px ' + FONT_QURAN;
    (o.ayahs || []).forEach(function (a) {
      var parts = wrapLines(ctx, a.t, Math.max(40, inner - markerSpace));
      parts.forEach(function (line, i) {
        lines.push({ text: line, num: i === parts.length - 1 ? a.n : 0, ayah: a.n });
      });
    });
    var m = {
      pad: pad, headH: headH, lh: lh, lines: lines, size: size,
      h: headH + lines.length * lh + pad * 2 + playSpace(o)
    };
    o._m = m;
    o._mk = key;
    return m;
  }

  function drawAyahMarker(ctx, cx, cy, num, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(201,154,59,0.16)';
    ctx.fill();
    ctx.strokeStyle = '#c99a3b';
    ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.stroke();
    ctx.fillStyle = '#0b4a33';
    ctx.font = '700 ' + Math.round(r * 1.05) + 'px ' + FONT_UI;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(arabicNum(num), cx, cy + r * 0.06);
    ctx.restore();
  }

  var PAGE_PAD = 0.045;

  function pageRatio(o) {
    var r = o.pageAspect || L.Quran.PAGE_ASPECT;
    return r;
  }

  /* ارتفاع بلوك الصفحة = نسبة الصفحة الحقيقية + هامش موحّد */
  function pageHeight(o) {
    return o.w * (pageRatio(o) * (1 - PAGE_PAD * 2) + PAGE_PAD * 2) + playSpace(o);
  }

  /* ---------- زرار التشغيل/الإيقاف اللي على البلوك ---------- */
  function playState(o) {
    return (L.Play && L.Play.stateOf) ? L.Play.stateOf(o) : 'idle';
  }

  function playButtonBox(o) {
    if (!o || (o.type !== 'quran' && o.type !== 'ayah')) return null;
    var b = bounds(o);
    var ctx = bctx || document.createElement('canvas').getContext('2d');
    var fs = playFont(o);
    var st = playState(o);
    var label = st === 'playing' ? 'إيقاف' : (st === 'loading' ? 'تجهيز' : 'تلاوة');
    ctx.save();
    ctx.font = '700 ' + fs + 'px ' + FONT_UI;
    var tw = ctx.measureText(label).width;
    ctx.restore();
    var r = fs * 0.82;
    var padX = fs * 0.75;
    var h = Math.max(34, fs * 2.5);
    var w = padX * 2 + r * 2 + fs * 0.5 + tw;
    var m = Math.max(8, fs * 0.55);
    return {
      x: b.x + m, y: b.y + b.h - h - m, w: w, h: h,
      r: r, fs: fs, label: label, state: st
    };
  }

  function drawPlayButton(ctx, o) {
    var bb = playButtonBox(o);
    if (!bb) return;
    var playing = bb.state === 'playing';
    var cx = bb.x + bb.h / 2, cy = bb.y + bb.h / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(4,22,15,0.28)';
    ctx.shadowBlur = 7;
    roundRect(ctx, bb.x, bb.y, bb.w, bb.h, bb.h / 2);
    ctx.fillStyle = playing ? '#c99a3b' : '#0b4a33';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(248,243,231,0.92)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, bb.x, bb.y, bb.w, bb.h, bb.h / 2);
    ctx.stroke();
    // الأيقونة
    ctx.fillStyle = '#f8f3e7';
    if (playing) {
      var bw = bb.r * 0.62, bh = bb.r * 1.75;
      roundRect(ctx, cx - bw - bb.r * 0.22, cy - bh / 2, bw, bh, 1.5);
      ctx.fill();
      roundRect(ctx, cx + bb.r * 0.22, cy - bh / 2, bw, bh, 1.5);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - bb.r * 0.55, cy - bb.r * 0.85);
      ctx.lineTo(cx + bb.r * 0.85, cy);
      ctx.lineTo(cx - bb.r * 0.55, cy + bb.r * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    // النص
    ctx.font = '700 ' + bb.fs + 'px ' + FONT_UI;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(bb.label, bb.x + bb.w - bb.fs * 0.75, cy + 1);
    ctx.restore();

    /* صفحة المصحف: رقم الآية الحالية جنب الزرار */
    if (o.mode === 'page' && L.Play && L.Play.currentAyah) {
      var n = L.Play.currentAyah(o);
      if (n) {
        var label = 'آية ' + arabicNum(n);
        var fs2 = bb.fs;
        ctx.save();
        ctx.font = '700 ' + fs2 + 'px ' + FONT_UI;
        var tw2 = ctx.measureText(label).width;
        var px = bb.x + bb.w + fs2 * 0.6;
        var pw = tw2 + fs2 * 1.6;
        roundRect(ctx, px, bb.y, pw, bb.h, bb.h / 2);
        ctx.fillStyle = 'rgba(201,154,59,0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(201,154,59,0.8)';
        ctx.lineWidth = 1.4;
        roundRect(ctx, px, bb.y, pw, bb.h, bb.h / 2);
        ctx.stroke();
        ctx.fillStyle = '#0b4a33';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.fillText(label, px + pw / 2, bb.y + bb.h / 2 + 1);
        ctx.restore();
      }
    }
  }

  function drawQuran(ctx, o) {
    if (o.mode === 'page') {
      var h = pageHeight(o);
      ctx.save();
      roundRect(ctx, o.x, o.y, o.w, h, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201,154,59,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      var img = ensureImage(o.imageUrl, function () { if (L.Render) L.Render.redraw(); });
      if (img && img.complete && !img.naturalWidth && !o._fallback && o.imageUrls && o.imageUrls[1]) {
        o._fallback = true;
        o.imageUrl = o.imageUrls[1];
        img = ensureImage(o.imageUrl, function () { if (L.Render) L.Render.redraw(); });
      }
      if (img && img.complete && img.naturalWidth) {
        var box = measurePage(img) ||
          { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
        if (!o.pageAspect && box.w > 0) {
          o.pageAspect = box.h / box.w;
          var pending = o;
          if (window.requestAnimationFrame) {
            window.requestAnimationFrame(function () { if (L.Render) L.Render.redraw(); });
          }
          h = pageHeight(pending);
        }
        var mpad = Math.round(o.w * PAGE_PAD);
        var s2 = Math.min((o.w - mpad * 2) / box.w, (h - mpad * 2 - playSpace(o)) / box.h);
        var dw = box.w * s2, dh = box.h * s2;
        ctx.save();
        roundRect(ctx, o.x, o.y, o.w, h, 6);
        ctx.clip();
        ctx.drawImage(img, box.x, box.y, box.w, box.h,
          o.x + (o.w - dw) / 2, o.y + mpad, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = '#6b7a72';
        ctx.font = '500 ' + Math.max(12, o.w * 0.05) + 'px ' + FONT_UI;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('صفحة ' + arabicNum(o.page), o.x + o.w / 2, o.y + h / 2);
      }
      /* تقدّم التلاوة على الصفحة: شريط رفيع + رقم الآية */
      if (L.Play && L.Play.progress) {
        var pr = L.Play.progress(o);
        if (pr && pr.total) {
          var barX = o.x + Math.round(o.w * PAGE_PAD);
          var barW = o.w - Math.round(o.w * PAGE_PAD) * 2;
          var barY = o.y + h - playSpace(o) + 6;
          ctx.fillStyle = 'rgba(201,154,59,0.25)';
          roundRect(ctx, barX, barY, barW, 5, 2.5);
          ctx.fill();
          ctx.fillStyle = '#c99a3b';
          roundRect(ctx, barX, barY, Math.max(4, barW * (pr.done / pr.total)), 5, 2.5);
          ctx.fill();
        }
      }
      ctx.restore();
      return;
    }

    var m = quranMetrics(o);
    ctx.save();
    ctx.fillStyle = 'rgba(248,243,231,0.97)';
    ctx.strokeStyle = 'rgba(201,154,59,0.75)';
    ctx.lineWidth = 2;
    roundRect(ctx, o.x, o.y, o.w, m.h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c99a3b';
    roundRect(ctx, o.x + o.w - 6, o.y + 10, 4, m.h - 20, 2);
    ctx.fill();

    // عنوان البلوك
    ctx.fillStyle = '#0b4a33';
    var tFs3 = headFs(o.size * 0.62);
    ctx.font = '700 ' + tFs3 + 'px ' + FONT_HEAD;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(o.title || '', o.x + (o.w - m.pad) / 2, o.y + m.pad * 0.85);
    ctx.strokeStyle = 'rgba(201,154,59,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(o.x + m.pad, o.y + m.headH * 0.72);
    ctx.lineTo(o.x + o.w - m.pad, o.y + m.headH * 0.72);
    ctx.stroke();

    // النص
    ctx.fillStyle = '#10231b';
    ctx.font = o.size + 'px ' + FONT_QURAN;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    var cx = o.x + (o.w - m.pad) / 2;
    var top = o.y + m.headH + m.pad * 0.4;

    /* تظليل الآية اللي بتتقرأ دلوقتي */
    var curAyah = (L.Play && L.Play.currentAyah) ? L.Play.currentAyah(o) : 0;
    if (curAyah) {
      var hx = o.x + m.pad * 0.3;
      var hw = o.w - m.pad * 0.6;
      ctx.fillStyle = 'rgba(201,154,59,0.22)';
      for (var hi = 0; hi < m.lines.length; hi++) {
        if (m.lines[hi].ayah !== curAyah) continue;
        roundRect(ctx, hx, top + m.lh * hi + 2, hw, m.lh - 4, 9);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(201,154,59,0.95)';
      for (var hj = 0; hj < m.lines.length; hj++) {
        if (m.lines[hj].ayah !== curAyah) continue;
        roundRect(ctx, o.x + o.w - m.pad * 0.22, top + m.lh * hj + 6, 4, m.lh - 12, 2);
        ctx.fill();
      }
      ctx.fillStyle = '#10231b';
    }
    for (var i = 0; i < m.lines.length; i++) {
      var ln = m.lines[i];
      var cy = top + m.lh * (i + 0.5);
      ctx.fillText(ln.text, cx, cy);
      if (ln.num) {
        var tw = ctx.measureText(ln.text).width;
        var r = o.size * 0.42;
        drawAyahMarker(ctx, cx - tw / 2 - r * 1.35, cy, ln.num, r);
      }
    }
    ctx.restore();
  }

  function drawText(ctx, o) {
    ctx.save();
    ctx.fillStyle = o.color || '#10231b';
    ctx.font = '500 ' + o.size + 'px ' + FONT_UI;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.direction = 'rtl';
    var lines = String(o.text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], o.x + (o.w || 0), o.y + i * o.size * 1.5);
    }
    ctx.restore();
  }

  var LATIN_RE = /[A-Za-z]/;

  function stampFont(o) {
    return LATIN_RE.test(o.text || '')
      ? "'Tajawal',system-ui,-apple-system,'Segoe UI',sans-serif"
      : FONT_UI;
  }

  function drawStamp(ctx, o) {
    var latin = LATIN_RE.test(o.text || '');
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(-0.04);
    ctx.font = '700 ' + o.size + 'px ' + stampFont(o);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = latin ? 'ltr' : 'rtl';
    var tw = ctx.measureText(o.text).width;
    var w = tw + o.size * 1.5, h = o.size * 1.9;
    ctx.strokeStyle = '#c99a3b';
    ctx.lineWidth = Math.max(2, o.size * 0.09);
    roundRect(ctx, -w / 2, -h / 2, w, h, o.size * 0.35);
    ctx.stroke();
    ctx.fillStyle = 'rgba(201,154,59,0.12)';
    ctx.fill();
    ctx.fillStyle = '#0b4a33';
    ctx.fillText(o.text, 0, 2);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  /* ---------- رسم كائن واحد ---------- */
  function drawObject(ctx, o, redrawAll) {
    switch (o.type) {
      case 'stroke': drawStroke(ctx, o); break;
      case 'lesson': drawLesson(ctx, o); break;
      case 'table': drawTable(ctx, o); break;
      case 'rect':
        ctx.save();
        ctx.strokeStyle = o.color; ctx.lineWidth = o.width;
        ctx.lineCap = 'round';
        roundRect(ctx, Math.min(o.x1, o.x2), Math.min(o.y1, o.y2),
          Math.abs(o.x2 - o.x1), Math.abs(o.y2 - o.y1), 6);
        ctx.stroke();
        ctx.restore();
        break;
      case 'arrow':
        ctx.save();
        ctx.strokeStyle = o.color; ctx.fillStyle = o.color;
        ctx.lineWidth = o.width; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(o.x1, o.y1);
        ctx.lineTo(o.x2, o.y2);
        ctx.stroke();
        drawArrowHead(ctx, o.x1, o.y1, o.x2, o.y2, o.width);
        ctx.restore();
        break;
      case 'text': drawText(ctx, o); break;
      case 'ayah': drawAyah(ctx, o); break;
      case 'quran': drawQuran(ctx, o); break;
      case 'card': drawCard(ctx, o); break;
      case 'stamp': drawStamp(ctx, o); break;
      case 'image':
        var img = ensureImage(o.src, redrawAll);
        if (img && img.complete && img.naturalWidth) {
          ctx.drawImage(img, o.x, o.y, o.w, o.h);
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(4,22,15,0.08)';
          roundRect(ctx, o.x, o.y, o.w, o.h, 10);
          ctx.fill();
          ctx.restore();
        }
        break;
    }
  }

  /* ---------- حدود الكائن ---------- */
  function bounds(o) {
    if (o.type === 'stroke') {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      o.points.forEach(function (p) {
        if (p[0] < minX) minX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] > maxY) maxY = p[1];
      });
      var pad = (o.width || 2) * 1.8;
      return { x: minX - pad, y: minY - pad, w: (maxX - minX) + pad * 2, h: (maxY - minY) + pad * 2 };
    }
    if (o.type === 'ayah') {
      var m = ayahMetrics(o);
      return { x: o.x, y: o.y, w: o.w, h: m.h };
    }
    if (o.type === 'quran') {
      if (o.mode === 'page') return { x: o.x, y: o.y, w: o.w, h: pageHeight(o) };
      return { x: o.x, y: o.y, w: o.w, h: quranMetrics(o).h };
    }
    if (o.type === 'lesson') return { x: o.x, y: o.y, w: o.w, h: lessonMetrics(o).h };
    if (o.type === 'table') return { x: o.x, y: o.y, w: o.w, h: tableMetrics(o).h };
    if (o.type === 'card') {
      var cm = cardMetrics(o);
      return { x: o.x, y: o.y, w: cm.w, h: cm.h };
    }
    if (o.type === 'stamp') {
      var ctx2 = bctx || document.createElement('canvas').getContext('2d');
      ctx2.font = '700 ' + o.size + 'px ' + stampFont(o);
      var tw = ctx2.measureText(o.text).width + o.size * 1.5;
      return { x: o.x - tw / 2, y: o.y - o.size * 0.95, w: tw, h: o.size * 1.9 };
    }
    if (o.type === 'text') {
      var ctx3 = bctx || document.createElement('canvas').getContext('2d');
      ctx3.font = '500 ' + o.size + 'px ' + FONT_UI;
      var lines = String(o.text).split('\n');
      var maxW = 0;
      lines.forEach(function (ln) { maxW = Math.max(maxW, ctx3.measureText(ln).width); });
      return { x: o.x - maxW, y: o.y, w: maxW, h: lines.length * o.size * 1.5 };
    }
    if (o.type === 'rect' || o.type === 'arrow') {
      return {
        x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2),
        w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1)
      };
    }
    return { x: o.x, y: o.y, w: o.w || 0, h: o.h || 0 };
  }

  /* ---------- الواجهة ---------- */
  var Render = {
    init: function () {
      board = document.getElementById('board');
      overlay = document.getElementById('overlay');
      bctx = board.getContext('2d');
      octx = overlay.getContext('2d');
      Render.resize();
      window.addEventListener('resize', Render.resize);
      if (document.fonts && document.fonts.ready) {
        // القياسات اللي اتعملت قبل ما الخطوط تتحمل بتطلع غلط (الخط البديل أضيق)،
        // فبنمسح الكاش بتاع كل بلوك درس ونعيد الرسم بعد ما الخطوط تجهز.
        document.fonts.ready.then(function () {
          try {
            var objs = (L.State && L.State.objects) ? L.State.objects() : [];
            objs.forEach(function (o) { delete o._m; delete o._mk; });
          } catch (e) {}
          Render.redraw();
        });
      }
    },

    resize: function () {
      var stage = document.getElementById('stage');
      cssW = stage.clientWidth;
      cssH = stage.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      [board, overlay].forEach(function (c) {
        c.width = Math.round(cssW * dpr);
        c.height = Math.round(cssH * dpr);
      });
      Render.redraw();
    },

    size: function () { return { w: cssW, h: cssH, dpr: dpr }; },

    /* تحويل إحداثيات الشاشة إلى إحداثيات السبورة */
    toWorld: function (sx, sy) {
      var v = L.State.view();
      return { x: (sx - v.tx) / v.scale, y: (sy - v.ty) / v.scale };
    },
    toScreen: function (wx, wy) {
      var v = L.State.view();
      return { x: wx * v.scale + v.tx, y: wy * v.scale + v.ty };
    },

    redraw: function () {
      if (!bctx) return;
      if (Render._drawing) { Render._dirty = true; return; }
      Render._drawing = true;
      var v = L.State.view();
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, board.width, board.height);
      bctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty);
      var objs = L.State.objects();
      for (var i = 0; i < objs.length; i++) {
        drawObject(bctx, objs[i], Render.redraw);
        if (objs[i].type === 'quran' || objs[i].type === 'ayah') drawPlayButton(bctx, objs[i]);
      }
      Render._drawing = false;
      if (Render._dirty) { Render._dirty = false; Render.redraw(); }
    },

    /* رسم قطعة مباشرة (للقلم أثناء الرسم بدون إعادة رسم كامل) */
    liveSegment: function (stroke, fromIndex) {
      var v = L.State.view();
      bctx.save();
      bctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty);
      var pts = stroke.points;
      bctx.lineCap = 'round';
      bctx.lineJoin = 'round';
      bctx.strokeStyle = stroke.color;
      if (stroke.tool === 'highlighter') {
        bctx.globalAlpha = 0.3;
        bctx.lineWidth = stroke.width * 3.2;
      } else {
        bctx.lineWidth = stroke.width;
      }
      bctx.beginPath();
      var start = Math.max(0, fromIndex - 1);
      bctx.moveTo(pts[start][0], pts[start][1]);
      for (var i = start + 1; i < pts.length; i++) bctx.lineTo(pts[i][0], pts[i][1]);
      bctx.stroke();
      bctx.restore();
    },

    clearOverlay: function () {
      if (!octx) return;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, overlay.width, overlay.height);
    },

    /* طبقة فوق السبورة: الليزر وإطار التحديد */
    drawOverlay: function (opts) {
      if (!octx) return;
      Render.clearOverlay();
      var v = L.State.view();
      octx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty);
      if (opts && opts.laser && opts.laser.length) {
        var pts = opts.laser;
        for (var i = 0; i < pts.length; i++) {
          var age = (Date.now() - pts[i].t) / 900;
          if (age >= 1) continue;
          octx.beginPath();
          octx.arc(pts[i].x, pts[i].y, 9 * (1 - age) + 2, 0, Math.PI * 2);
          octx.fillStyle = 'rgba(226,64,52,' + (0.55 * (1 - age)) + ')';
          octx.fill();
        }
      }
      if (opts && opts.selection) {
        var b = bounds(opts.selection);
        octx.strokeStyle = 'rgba(201,154,59,0.95)';
        octx.lineWidth = 2 / v.scale;
        octx.setLineDash([7 / v.scale, 5 / v.scale]);
        octx.strokeRect(b.x - 4 / v.scale, b.y - 4 / v.scale, b.w + 8 / v.scale, b.h + 8 / v.scale);
        octx.setLineDash([]);
        // مقبض التكبير أسفل اليسار
        var hs = 14 / v.scale;
        octx.fillStyle = '#c99a3b';
        octx.beginPath();
        octx.arc(b.x + b.w + 4 / v.scale, b.y + b.h + 4 / v.scale, hs / 2, 0, Math.PI * 2);
        octx.fill();
        octx.strokeStyle = '#f8f3e7';
        octx.lineWidth = 2 / v.scale;
        octx.stroke();
      }
    },

    bounds: bounds,
    ayahMetrics: ayahMetrics,
    quranMetrics: quranMetrics,
    pageHeight: pageHeight,
    playButtonBox: playButtonBox,
    playHit: function (wx, wy) {
      var objs = L.State.objects();
      for (var i = objs.length - 1; i >= 0; i--) {
        var bb = playButtonBox(objs[i]);
        if (!bb) continue;
        var pad = 10;
        if (wx >= bb.x - pad && wx <= bb.x + bb.w + pad &&
            wy >= bb.y - pad && wy <= bb.y + bb.h + pad) return objs[i];
      }
      return null;
    },
    drawObject: drawObject,
    ensureImage: ensureImage,

    /* تصدير صفحة كصورة: يرسم كل عناصر الصفحة على كانفس مستقل */
    renderPageToCanvas: function (objects, opts) {
      opts = opts || {};
      var pad = 40;
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      objects.forEach(function (o) {
        var b = bounds(o);
        minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
      });
      if (!objects.length || !isFinite(minX)) { minX = 0; minY = 0; maxX = 1200; maxY = 700; }
      var w = Math.max(600, maxX - minX + pad * 2);
      var h = Math.max(400, maxY - minY + pad * 2);
      var scale = opts.scale || 2;
      var maxDim = 4000;
      if (Math.max(w, h) * scale > maxDim) scale = maxDim / Math.max(w, h);
      var cv = document.createElement('canvas');
      cv.width = Math.round(w * scale);
      cv.height = Math.round(h * scale);
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#f8f3e7';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(scale, 0, 0, scale, (-minX + pad) * scale, (-minY + pad) * scale);
      // ayahMetrics يحتاج bctx لقياس النص؛ نستخدم سياق التصدير مؤقتًا
      var oldB = bctx;
      bctx = ctx;
      objects.forEach(function (o) { drawObject(ctx, o, null); });
      bctx = oldB;
      return cv;
    }
  };

  L.Render = Render;
})(window.Lawh);

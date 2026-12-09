/* لوح الفجر — الملف ٦: التشغيل */
(function (L) {
  'use strict';

  function boot() {
    L.Render.init();

    var saved = L.Store.load();
    if (saved) {
      L.State.doc = saved;
      L.State.emit('page');
    }

    L.Board.init();
    L.UI.init();
    if (L.Live) L.Live.init();
    L.Render.redraw();
    L.UI.updatePages();

    // أول مرة: تلميح سريع
    var firstRun = false;
    try {
      firstRun = !localStorage.getItem('lawh.alfajr.seen');
      localStorage.setItem('lawh.alfajr.seen', '1');
    } catch (e) { /* المتصفح مش بيسمح */ }
    if (firstRun) {
      setTimeout(function () {
        L.UI.toast('اكتب بإيدك أو بالماوس. كل حاجة بتتحفظ في المتصفح لوحدها.', 4200);
      }, 700);
    }

    document.addEventListener('fullscreenchange', function () {
      setTimeout(function () { L.Render.resize(); }, 150);
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { L.Render.resize(); }, 300);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.Lawh);

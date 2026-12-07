/* لوح الفجر — الملف ٢: المصحف
   النص العثماني والتلاوة من api.alquran.cloud.
   صور صفحات المصحف المدني (KFGQPC V4، ٦٠٤ صفحة) من مستودع mushaf-madani-cdn
   عبر jsDelivr مع GitHub raw كبديل — كلها بترسل Access-Control-Allow-Origin: *
   عشان التصدير كصورة يشتغل من غير ما يلوّث الكانفس. */
window.Lawh = window.Lawh || {};
(function (L) {
  'use strict';

  var API = 'https://api.alquran.cloud/v1';
  var SURAH_KEY = 'lawh.alfajr.surahs.v1';
  var reciter = 'ar.alafasy';

  var PAGE_BASES = [
    'https://cdn.jsdelivr.net/gh/SakinaDevGroup/mushaf-madani-cdn@main/light/',
    'https://raw.githubusercontent.com/SakinaDevGroup/mushaf-madani-cdn/main/light/'
  ];
  /* أسماء السور بتيجي بعلامات تجويد مش موجودة في خط العناوين — بنشيلها */
  function cleanName(name) {
    return String(name || '').replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g, '');
  }

  var PAGE_ASPECT = 2160 / 1080; // الصفحة ورقة ١:٢

  var surahs = null;
  var memoryCache = {};  // "2:255" -> {text, audio, ...}
  var surahCache = {};   // "2" -> [ayah...]
  var pageCache = {};    // "42" -> [ayah...]
  var audioCache = {};   // "surah:2" / "page:42" -> [{n, audio}]

  function fetchJSON(url) {
    return fetch(url, { mode: 'cors', cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function mapAyahs(list) {
    return (list || []).map(function (a) {
      return {
        n: a.numberInSurah,
        t: a.text,
        g: a.number,
        surahNumber: a.surah ? a.surah.number : null,
        surahName: a.surah ? a.surah.name : ''
      };
    });
  }

  var Quran = {
    PAGE_ASPECT: PAGE_ASPECT,
    cleanName: cleanName,
    PAGE_COUNT: 604,

    /* ---------- السور ---------- */
    loadSurahs: function () {
      if (surahs) return Promise.resolve(surahs);
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(SURAH_KEY) || 'null'); } catch (e) { cached = null; }
      if (cached && cached.length === 114) {
        surahs = cached;
        return Promise.resolve(surahs);
      }
      return fetchJSON(API + '/surah').then(function (res) {
        surahs = res.data.map(function (s) {
          return { number: s.number, name: s.name, ayahs: s.numberOfAyahs };
        });
        try { localStorage.setItem(SURAH_KEY, JSON.stringify(surahs)); } catch (e) { /* لا مشكلة */ }
        return surahs;
      });
    },

    ayahCount: function (surahNumber) {
      if (!surahs) return null;
      var s = surahs.filter(function (x) { return x.number === surahNumber; })[0];
      return s ? s.ayahs : null;
    },

    /* ---------- آية واحدة ---------- */
    getAyah: function (surah, ayah) {
      var key = surah + ':' + ayah;
      if (memoryCache[key]) return Promise.resolve(memoryCache[key]);
      var url = API + '/ayah/' + key + '/editions/quran-uthmani,' + reciter;
      return fetchJSON(url).then(function (res) {
        var list = res.data || [];
        var text = '', audio = '';
        list.forEach(function (ed) {
          if (ed.edition && ed.edition.identifier === 'quran-uthmani') text = ed.text;
          else if (ed.audio) audio = ed.audio;
        });
        if (!text) throw new Error('لا يوجد نص');
        var item = {
          text: text,
          audio: audio,
          surahName: (list[0] && list[0].surah && list[0].surah.name) || '',
          surahNumber: surah,
          numberInSurah: ayah
        };
        memoryCache[key] = item;
        return item;
      }).catch(function () {
        return fetchJSON(API + '/ayah/' + key + '/quran-uthmani').then(function (res) {
          var d = res.data;
          var item = {
            text: d.text, audio: '',
            surahName: d.surah && d.surah.name,
            surahNumber: surah, numberInSurah: ayah
          };
          memoryCache[key] = item;
          return item;
        });
      });
    },

    /* ---------- سورة كاملة ---------- */
    getSurah: function (surah) {
      var key = String(surah);
      if (surahCache[key]) return Promise.resolve(surahCache[key]);
      return fetchJSON(API + '/surah/' + surah + '/quran-uthmani').then(function (res) {
        var ayahs = mapAyahs(res.data.ayahs);
        surahCache[key] = { ayahs: ayahs, name: res.data.name, number: res.data.number };
        return surahCache[key];
      });
    },

    /* ---------- صفحة مصحف ---------- */
    getPage: function (page) {
      var key = String(page);
      if (pageCache[key]) return Promise.resolve(pageCache[key]);
      return fetchJSON(API + '/page/' + page + '/quran-uthmani').then(function (res) {
        var ayahs = mapAyahs(res.data.ayahs);
        pageCache[key] = { ayahs: ayahs };
        return pageCache[key];
      });
    },

    /* ---------- روابط التلاوة بالترتيب ---------- */
    getSurahAudio: function (surah) {
      var key = 'surah:' + surah;
      if (audioCache[key]) return Promise.resolve(audioCache[key]);
      return fetchJSON(API + '/surah/' + surah + '/' + reciter).then(function (res) {
        var list = (res.data.ayahs || []).map(function (a) {
          return { n: a.numberInSurah, g: a.number, audio: a.audio };
        });
        audioCache[key] = list;
        return list;
      });
    },

    getPageAudio: function (page) {
      var key = 'page:' + page;
      if (audioCache[key]) return Promise.resolve(audioCache[key]);
      return fetchJSON(API + '/page/' + page + '/' + reciter).then(function (res) {
        var list = (res.data.ayahs || []).map(function (a) {
          return { n: a.numberInSurah, g: a.number, audio: a.audio };
        });
        audioCache[key] = list;
        return list;
      });
    },

    /* ---------- صور الصفحات ---------- */
    pageImageUrls: function (page) {
      var p = Math.max(1, Math.min(604, page | 0));
      return PAGE_BASES.map(function (base) { return base + 'p' + p + '.png'; });
    },
    pageImageUrl: function (page) {
      return Quran.pageImageUrls(page)[0];
    },

    label: function (surahName, ayahNumber) {
      return (surahName || '') + ' • الآية ' + ayahNumber;
    }
  };

  L.Quran = Quran;
})(window.Lawh);

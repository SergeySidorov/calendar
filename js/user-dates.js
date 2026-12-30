var userDates = {
   STORAGE_KEY: 'calendar_user_dates_text',
   COLOR: '#0ea5e9',
   FORMAT_HINT: 'Формат: одна запись на строку — дата и подпись, например: «8.3 День рождения», «1.7-14.7 отпуск», «5июн-20июл каникулы», «5-10авг фестиваль», «10 янв Новый год». Год не указывается — даты ежегодные.',
   MONTHS: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
   entries: [],
   invalid: [],
   _timer: null,

   init: function () {
      var self = this;
      var $box = $('#user-dates-box');
      var $ta = $('#ud-text');
      if (!$ta.length) { return; }

      var text = '';
      try { text = localStorage.getItem(this.STORAGE_KEY) || ''; } catch (e) { text = ''; }
      $ta.val(text);
      this.setEntriesFromText(text);

      $ta.on('focus', function () {
         $box.addClass('expanded');
      });
      $ta.on('blur', function () {
         clearTimeout(self._timer);
         $box.removeClass('expanded');
         self.saveAndParse($ta.val());
      });
      $ta.on('input', function () {
         clearTimeout(self._timer);
         self._timer = setTimeout(function () {
            self.saveAndParse($ta.val());
         }, 250);
      });
      $ta.on('keydown', function (e) {
         if (e.key === 'Escape') { $ta.blur(); }
      });

      $(window).on('resize', function () { self.syncNotesWidth(); });
      $('input[type=radio][name=size]').on('change', function () { self.syncNotesWidth(); });

      this.refresh();
   },

   saveAndParse: function (text) {
      try { localStorage.setItem(this.STORAGE_KEY, text); } catch (e) { /* хранилище недоступно */ }
      this.setEntriesFromText(text);
      this.refresh();
   },

   setEntriesFromText: function (text) {
      var result = this.parse(text);
      this.entries = result.entries;
      this.invalid = result.invalid;

      // Номера сносок — по порядку дат (а не ввода); записи без подписи не нумеруются
      var indexed = this.entries.map(function (e, idx) { return { e: e, idx: idx }; });
      indexed.sort(function (a, b) {
         var ka = a.e.start.month * 100 + a.e.start.day;
         var kb = b.e.start.month * 100 + b.e.start.day;
         if (ka !== kb) { return ka - kb; }
         var ea = a.e.end ? a.e.end.month * 100 + a.e.end.day : ka;
         var eb = b.e.end ? b.e.end.month * 100 + b.e.end.day : kb;
         if (ea !== eb) { return ea - eb; }
         return a.idx - b.idx;
      });
      var n = 0;
      for (var i = 0; i < this.entries.length; i++) { this.entries[i].num = 0; }
      for (var j = 0; j < indexed.length; j++) {
         if (indexed[j].e.label) {
            n++;
            indexed[j].e.num = n;
         }
      }

      var $ta = $('#ud-text');
      var $err = $('#ud-error');
      if (this.invalid.length) {
         var msg = 'Не распознано: ' + this.invalid.join('; ') + ' (одна запись на строку, например: 8.3 День рождения)';
         $err.text(msg);
         $ta.addClass('ud-invalid').attr('title', msg);
      } else {
         $err.text('');
         $ta.removeClass('ud-invalid').attr('title', this.FORMAT_HINT);
      }

      this.renderNotes();
   },

   // textarea: одна запись на строку.
   // Формат: "<дата|период> [подпись]" — подпись после пробела, или после : — –
   parse: function (text) {
      var entries = [];
      var invalid = [];
      if (typeof text === 'string' && text.length) {
         var items = text.split(/\r?\n/);
         for (var i = 0; i < items.length; i++) {
            var item = items[i].trim();
            if (!item) { continue; }
            var entry = this.parseItem(item);
            if (entry) { entries.push(entry); } else { invalid.push(item); }
         }
      }
      return { entries: entries, invalid: invalid };
   },

   parseItem: function (item) {
      // короткая форма периода: «5-10авг» (месяц только у конца)
      var shortNamed = item.match(/^(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*([а-яёa-z]+)\.?(?=$|[\s:—–,;-])/i);
      if (shortNamed) {
         var monthN = this.monthByName(shortNamed[3]);
         var sN = this.makeDate(parseInt(shortNamed[1], 10), monthN);
         var eN = this.makeDate(parseInt(shortNamed[2], 10), monthN);
         if (!monthN || !sN || !eN) { return null; }
         var restN = item.slice(shortNamed[0].length);
         if (/^[,;]/.test(restN)) { return null; }
         return { start: sN, end: eN, label: this.extractLabel(restN) };
      }
      // короткая форма периода числом: «5-10.8»
      var shortNum = item.match(/^(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*[.]\s*(\d{1,2})(?=$|[\s:—–,;-])/);
      if (shortNum) {
         var monthNum = parseInt(shortNum[3], 10);
         var sNum = this.makeDate(parseInt(shortNum[1], 10), monthNum);
         var eNum = this.makeDate(parseInt(shortNum[2], 10), monthNum);
         if (!sNum || !eNum) { return null; }
         var restNum = item.slice(shortNum[0].length);
         if (/^[,;]/.test(restNum)) { return null; }
         return { start: sNum, end: eNum, label: this.extractLabel(restNum) };
      }

      var first = this.readDate(item);
      if (!first) { return null; }
      var rest = item.slice(first.length).replace(/^\s+/, '');
      // запятая/точка с запятой после даты — похоже, несколько дат в строке
      if (/^[,;]/.test(rest)) { return null; }
      var dash = rest.match(/^[-–—]\s*/);
      if (dash) {
         var afterDash = rest.slice(dash[0].length);
         var second = this.readDate(afterDash);
         if (second) {
            return { start: first.date, end: second.date, label: this.extractLabel(afterDash.slice(second.length)) };
         }
      }
      return { start: first.date, end: null, label: this.extractLabel(rest) };
   },

   extractLabel: function (rest) {
      return rest.replace(/^[\s,;:—–-]+/, '').trim();
   },

   // Читает дату с начала строки: 10.1, 10.01, 10 янв, 10 января
   readDate: function (str) {
      if (typeof str !== 'string') { return null; }
      var s = str.replace(/^\s+/, '');
      var skipped = str.length - s.length;
      var boundary = '(?=$|[\\s\\-–—:,;])';
      var m = s.match(new RegExp('^(\\d{1,2})\\s*[.]\\s*(\\d{1,2})' + boundary));
      if (m) {
         var d = this.makeDate(parseInt(m[1], 10), parseInt(m[2], 10));
         if (!d) { return null; }
         return { date: d, length: skipped + m[0].length };
      }
      m = s.match(new RegExp('^(\\d{1,2})\\s*([а-яёa-z]+)\\.?' + boundary, 'i'));
      if (m) {
         var month = this.monthByName(m[2]);
         if (!month) { return null; }
         var dt = this.makeDate(parseInt(m[1], 10), month);
         if (!dt) { return null; }
         return { date: dt, length: skipped + m[0].length };
      }
      return null;
   },

   makeDate: function (day, month) {
      if (month < 1 || month > 12 || day < 1 || day > 31) { return null; }
      var dt = new Date(2000, month - 1, day);
      if (dt.getMonth() !== month - 1 || dt.getDate() !== day) { return null; }
      return { month: month, day: day };
   },

   monthByName: function (word) {
      var names = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
      var prefix = word.toLowerCase().slice(0, 3);
      if (prefix === 'мая') { return 5; }
      var idx = names.indexOf(prefix);
      return idx !== -1 ? idx + 1 : 0;
   },

   match: function (date, entry) {
      var cur = (date.getMonth() + 1) * 100 + date.getDate();
      var s = entry.start.month * 100 + entry.start.day;
      if (!entry.end) { return cur === s ? entry : null; }
      var e = entry.end.month * 100 + entry.end.day;
      if (s <= e) { return (cur >= s && cur <= e) ? entry : null; }
      // период пересекает границу года
      return (cur >= s || cur <= e) ? entry : null;
   },

   applyToCell: function (cell, date) {
      var matched = [];
      for (var i = 0; i < this.entries.length; i++) {
         if (this.match(date, this.entries[i])) { matched.push(this.entries[i]); }
      }
      cell.removeClass('user-date-num user-date-mark user-date-corner user-date-top user-date-bottom user-date-left user-date-right').removeAttr('data-notes').removeAttr('style');
      if (!matched.length) { return; }
      cell.css('--uc', this.COLOR);

      var nums = [];
      var hasPlain = false;
      var hasRange = false;
      var isCorner = false;
      var cur = (date.getMonth() + 1) * 100 + date.getDate();
      for (var j = 0; j < matched.length; j++) {
         var e = matched[j];
         if (e.end) {
            // период: обводка по внешнему контуру, номер сноски — только на первом дне (уголком)
            hasRange = true;
            if (e.num && cur === e.start.month * 100 + e.start.day) {
               nums.push(e.num);
               isCorner = true;
            }
         } else if (e.num) {
            nums.push(e.num);
         } else {
            hasPlain = true;
         }
      }
      if (hasRange) {
         this.applyRangeOutline(cell, date);
      }
      nums.sort(function (a, b) { return a - b; });
      if (nums.length) {
         cell.addClass('user-date-num').attr('data-notes', nums.join(','));
         if (isCorner) { cell.addClass('user-date-corner'); }
      } else if (hasPlain) {
         cell.addClass('user-date-mark');
      }
   },

   // Обводка периода: стороны только там, где соседняя ячейка не входит в период
   applyRangeOutline: function (cell, date) {
      var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      var row = d.getDay() === 0 ? 7 : d.getDay();
      var sameMonth = function (x) {
         return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth();
      };
      var prev = this.addDays(d, -1), next = this.addDays(d, 1);
      var prevW = this.addDays(d, -7), nextW = this.addDays(d, 7);
      if (row === 1 || !sameMonth(prev) || !this.isPeriodDate(prev)) { cell.addClass('user-date-top'); }
      if (row === 7 || !sameMonth(next) || !this.isPeriodDate(next)) { cell.addClass('user-date-bottom'); }
      if (!sameMonth(prevW) || !this.isPeriodDate(prevW)) { cell.addClass('user-date-left'); }
      if (!sameMonth(nextW) || !this.isPeriodDate(nextW)) { cell.addClass('user-date-right'); }
   },

   addDays: function (date, delta) {
      var x = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      x.setDate(x.getDate() + delta);
      return x;
   },

   isPeriodDate: function (date) {
      for (var i = 0; i < this.entries.length; i++) {
         if (this.entries[i].end && this.match(date, this.entries[i])) { return true; }
      }
      return false;
   },

   formatOne: function (p) {
      return p.day + this.MONTHS[p.month - 1];
   },

   formatEntry: function (entry) {
      if (!entry.end) { return this.formatOne(entry.start); }
      if (entry.start.month === entry.end.month) {
         return entry.start.day + '-' + this.formatOne(entry.end);
      }
      return this.formatOne(entry.start) + '-' + this.formatOne(entry.end);
   },

   // Сноски под календарём: строкой «дата описание», друг за другом
   renderNotes: function () {
      var $notes = $('#ud-notes');
      if (!$notes.length) { return; }
      $notes.empty();
      var numbered = [];
      for (var i = 0; i < this.entries.length; i++) {
         if (this.entries[i].num) { numbered.push(this.entries[i]); }
      }
      if (!numbered.length) {
         $notes.hide();
         return;
      }
      numbered.sort(function (a, b) { return a.num - b.num; });
      var self = this;
      numbered.forEach(function (entry) {
         var item = $('<span class="ud-note"></span>');
         item.append($('<span class="ud-note-num"></span>').text(entry.num));
         item.append($('<span class="ud-note-date"></span>').text(self.formatEntry(entry)));
         item.append($('<span class="ud-note-text"></span>').text(' ' + entry.label));
         $notes.append(item);
      });
      $notes.show();
      this.syncNotesWidth();
   },

   // ширина блока сносок — по ширине календаря, чтобы перенос шёл по его краю
   syncNotesWidth: function () {
      var $notes = $('#ud-notes');
      var $tbl = $('table.calendar');
      if (!$notes.length || !$tbl.length) { return; }
      $notes.css('max-width', $tbl.width() + 'px');
      $notes.toggleClass('ud-a4', $tbl.hasClass('a4'));
   },

   refresh: function () {
      if (window.calendar && typeof calendar.applyUserDates === 'function') {
         calendar.applyUserDates();
      }
      this.renderNotes();
   }
};

$(function () {
   "use strict";
   userDates.init();
});

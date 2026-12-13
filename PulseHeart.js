/* PulseHeart — animated pulse + overshoot flip button with odometer count roll.
   Exposed as createPulseHeart(host, props). */
(function (global) {
  'use strict';

  var OUT = 0.4;
  var ICONS = {
    heart: [
      'M19.4626 3.99415C16.7809 2.34923 14.4404 3.01211 13.0344 4.06801C12.4578 4.50096 12.1696 4.71743 12 4.71743C11.8304 4.71743 11.5422 4.50096 10.9656 4.06801C9.55962 3.01211 7.21909 2.34923 4.53744 3.99415C1.01807 6.15294 0.221721 13.2749 8.33953 19.2834C9.88572 20.4278 10.6588 21 12 21C13.3412 21 14.1143 20.4278 15.6605 19.2834C23.7783 13.2749 22.9819 6.15294 19.4626 3.99415Z'
    ],
    star: [
      'M13.7276 3.44418L15.4874 6.99288C15.7274 7.48687 16.3673 7.9607 16.9073 8.05143L20.0969 8.58575C22.1367 8.92853 22.6167 10.4206 21.1468 11.8925L18.6671 14.3927C18.2471 14.8161 18.0172 15.6327 18.1471 16.2175L18.8571 19.3125C19.417 21.7623 18.1271 22.71 15.9774 21.4296L12.9877 19.6452C12.4478 19.3226 11.5579 19.3226 11.0079 19.6452L8.01827 21.4296C5.8785 22.71 4.57865 21.7522 5.13859 19.3125L5.84851 16.2175C5.97849 15.6327 5.74852 14.8161 5.32856 14.3927L2.84884 11.8925C1.389 10.4206 1.85895 8.92853 3.89872 8.58575L7.08837 8.05143C7.61831 7.9607 8.25824 7.48687 8.49821 6.99288L10.258 3.44418C11.2179 1.51861 12.7777 1.51861 13.7276 3.44418Z'
    ],
    thumb: [
      'M7 10V20H4C3.44772 20 3 19.5523 3 19V11C3 10.4477 3.44772 10 4 10H7ZM7 10L11 3C12.1046 3 13 3.89543 13 5V8.5H18.234C19.5665 8.5 20.5316 9.77647 20.1652 11.0574L18.234 17.8167C17.989 18.6741 17.2055 19.2656 16.3138 19.2656H7V10Z'
    ]
  };

  function back(k, c) {
    var u = k - 1;
    return 1 + (c + 1) * Math.pow(u, 3) + c * Math.pow(u, 2);
  }

  function swellOf(t, c) {
    if (t <= 0) return 0;
    return t < OUT ? 1 - Math.pow(1 - t / OUT, 3) : 1 - back((t - OUT) / (1 - OUT), c);
  }

  function fmt(n) {
    return new Intl.NumberFormat().format(n);
  }

  function isReducedMotion() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function createPulseHeart(host, props) {
    if (!host) throw new Error('createPulseHeart: host element is required');

    var s = Object.assign({
      defaultLiked: false,
      liked: undefined,
      count: 0,
      showCount: true,
      icon: 'star',
      idleOutline: true,
      size: 22,
      corner: 32,
      likedColor: '#eab308',
      idleColor: '#8b8b93',
      pillColor: '#161618',
      textColor: '#f5f5f5',
      duration: 560,
      dotSize: 0.3,
      overshoot: 1.7,
      beat: 3,
      rollDuration: 350,
      disabled: false,
      label: 'Star on GitHub',
      displayLabel: '',
      className: '',
      onBeforeToggle: null,
      onChange: null
    }, props || {});

    var controlled = s.liked !== undefined;
    var liked = controlled ? !!s.liked : !!s.defaultLiked;
    var total = Number(s.count) || 0;
    var shownLiked = liked;
    var shownCount = total;

    var rafId = 0;
    var rollTimer = 0;
    var viaPointer = false;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = ('pulse-heart ' + (s.className || '')).trim();
    btn.setAttribute('aria-pressed', String(liked));
    btn.disabled = !!s.disabled;
    btn.setAttribute('data-liked', String(shownLiked));
    if (!s.idleOutline) btn.setAttribute('data-solid', '');
    if (!s.showCount) btn.setAttribute('data-no-count', '');
    if (s.displayLabel) btn.setAttribute('data-has-label', '');

    btn.style.setProperty('--ph-size', s.size + 'px');
    btn.style.setProperty('--ph-corner', s.corner + 'px');
    btn.style.setProperty('--ph-pill', s.pillColor);
    btn.style.setProperty('--ph-idle', s.idleColor);
    btn.style.setProperty('--ph-liked', s.likedColor);
    btn.style.setProperty('--ph-text', s.textColor);
    btn.style.setProperty('--ph-roll', s.rollDuration + 'ms');
    btn.style.setProperty('--ph-stroke', ((1.6 * s.size) / 24).toFixed(2) + 'px');

    var pillEl = document.createElement('span');
    pillEl.className = 'pulse-heart__pill';

    var heartEl = document.createElement('span');
    heartEl.className = 'pulse-heart__heart';
    heartEl.setAttribute('aria-hidden', 'true');

    var paths = ICONS[s.icon] || ICONS.star;
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    var glyphG = document.createElementNS(svgNS, 'g');
    paths.forEach(function (d) {
      var p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('vector-effect', 'non-scaling-stroke');
      glyphG.appendChild(p);
    });
    svg.appendChild(glyphG);
    heartEl.appendChild(svg);
    pillEl.appendChild(heartEl);

    if (s.displayLabel) {
      var lblSpan = document.createElement('span');
      lblSpan.className = 'pulse-heart__label';
      lblSpan.textContent = s.displayLabel;
      pillEl.appendChild(lblSpan);
    }

    var countEl = null;
    if (s.showCount) {
      if (s.displayLabel) {
        var sep = document.createElement('span');
        sep.className = 'pulse-heart__sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        pillEl.appendChild(sep);
      }
      countEl = document.createElement('span');
      countEl.className = 'pulse-heart__count';
      countEl.setAttribute('aria-hidden', 'true');
      pillEl.appendChild(countEl);
    }

    var srEl = document.createElement('span');
    srEl.className = 'pulse-heart__sr';
    pillEl.appendChild(srEl);
    btn.appendChild(pillEl);
    host.appendChild(btn);

    function updateSr() {
      srEl.textContent = s.showCount ? s.label + ', ' + fmt(total) : s.label;
      btn.setAttribute('aria-pressed', String(liked));
    }

    function renderStaticCount(val) {
      if (!countEl) return;
      countEl.innerHTML = '';
      var str = fmt(val);
      for (var i = 0; i < str.length; i++) {
        var sp = document.createElement('span');
        sp.textContent = str[i];
        countEl.appendChild(sp);
      }
    }

    function renderRoll(from, to) {
      if (!countEl) return;
      if (from === to) {
        renderStaticCount(to);
        return;
      }
      var a = fmt(from);
      var b = fmt(to);
      var changed = [];
      if (a.length === b.length) {
        for (var i = 0; i < b.length; i++) {
          if (b[i] !== a[i]) changed.push(i);
        }
      }
      var at = changed.length === 1 ? changed[0] : -1;
      var up = to > from;

      countEl.innerHTML = '';
      var activeRolls = [];
      var cells = at === -1
        ? [{ top: up ? a : b, bottom: up ? b : a }]
        : b.split('').map(function (ch, idx) {
            return idx === at ? { top: up ? a[idx] : ch, bottom: up ? ch : a[idx] } : { ch: ch };
          });

      cells.forEach(function (cell) {
        if ('ch' in cell) {
          var sp = document.createElement('span');
          sp.textContent = cell.ch;
          countEl.appendChild(sp);
        } else {
          var slot = document.createElement('span');
          slot.className = 'pulse-heart__slot';
          var roll = document.createElement('span');
          roll.className = 'pulse-heart__roll';
          var top = document.createElement('span');
          top.textContent = cell.top;
          var bot = document.createElement('span');
          bot.textContent = cell.bottom;
          roll.appendChild(top);
          roll.appendChild(bot);
          slot.appendChild(roll);
          countEl.appendChild(slot);
          activeRolls.push(roll);
        }
      });

      activeRolls.forEach(function (el) {
        el.style.transition = 'none';
        el.style.transform = 'translateY(' + (up ? '0' : '-1em') + ')';
        el.getBoundingClientRect();
        el.style.transition = '';
        el.style.transform = 'translateY(' + (up ? '-1em' : '0') + ')';
      });

      global.clearTimeout(rollTimer);
      rollTimer = global.setTimeout(function () {
        renderStaticCount(to);
      }, s.rollDuration);
    }

    renderStaticCount(shownCount);
    updateSr();

    function runAnimation(nextLiked, nextCount) {
      btn.setAttribute('data-running', '');
      var swapped = false;
      var prev = 0;
      var t0 = performance.now();

      function tick(now) {
        var D = s.duration;
        var t = Math.min(1, (now - t0) / D);
        var step = prev ? now - prev : 1000 / 60;
        prev = now;
        var sw = swellOf(t, s.overshoot);
        var k = 1 - (1 - s.dotSize) * sw;

        glyphG.setAttribute('transform', 'translate(12 12) scale(' + k + ') translate(-12 -12)');
        pillEl.style.transform = 'scale(' + (1 - (s.beat / 100) * sw) + ')';

        if (!swapped && t + step / 2 / D >= OUT) {
          swapped = true;
          btn.setAttribute('data-liked', String(nextLiked));
          var oldCount = shownCount;
          shownLiked = nextLiked;
          shownCount = nextCount;
          renderRoll(oldCount, nextCount);
        }

        if (t < 1) {
          rafId = requestAnimationFrame(tick);
          return;
        }
        rafId = 0;
        glyphG.removeAttribute('transform');
        pillEl.style.transform = '';
        btn.removeAttribute('data-running');
        if (liked !== shownLiked || total !== shownCount) {
          shownLiked = liked;
          shownCount = total;
          btn.setAttribute('data-liked', String(shownLiked));
          renderStaticCount(shownCount);
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || s.disabled) return;
      viaPointer = true;
      if (!isReducedMotion()) btn.setAttribute('data-pressed', '');
    });

    function clearPress() {
      btn.removeAttribute('data-pressed');
    }
    btn.addEventListener('pointerup', clearPress);
    btn.addEventListener('pointerleave', clearPress);
    btn.addEventListener('pointercancel', function () {
      viaPointer = false;
      clearPress();
    });
    btn.addEventListener('keydown', function () {
      viaPointer = false;
    });

    btn.addEventListener('click', function (ev) {
      if (s.disabled) return;
      var pointer = viaPointer && ev.detail !== 0;
      viaPointer = false;

      var nextLiked = !liked;
      if (typeof s.onBeforeToggle === 'function' && s.onBeforeToggle(nextLiked, total) === false) {
        return;
      }

      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        glyphG.removeAttribute('transform');
        pillEl.style.transform = '';
        btn.removeAttribute('data-running');
      }

      var nextCount = Math.max(0, total + (nextLiked ? 1 : -1));
      if (!controlled) liked = nextLiked;
      total = nextCount;
      updateSr();

      if (typeof s.onChange === 'function') s.onChange(nextLiked, nextCount);

      if (pointer && !isReducedMotion()) {
        runAnimation(nextLiked, nextCount);
      } else {
        btn.setAttribute('data-instant', '');
        shownLiked = nextLiked;
        shownCount = nextCount;
        btn.setAttribute('data-liked', String(shownLiked));
        renderStaticCount(shownCount);
        btn.getBoundingClientRect();
        btn.removeAttribute('data-instant');
      }
    });

    return {
      el: btn,
      setState: function (nextLiked, nextCount) {
        var targetLiked = !!nextLiked;
        var targetCount = typeof nextCount === 'number' ? nextCount : total;
        if (liked === targetLiked && total === targetCount) {
          return;
        }
        liked = targetLiked;
        total = targetCount;
        if (!rafId) {
          shownLiked = liked;
          shownCount = total;
          btn.setAttribute('data-liked', String(shownLiked));
          renderStaticCount(shownCount);
        }
        updateSr();
      },
      getLiked: function () { return liked; },
      getCount: function () { return total; },
      destroy: function () {
        cancelAnimationFrame(rafId);
        global.clearTimeout(rollTimer);
        if (btn.parentNode) btn.parentNode.removeChild(btn);
      }
    };
  }

  global.createPulseHeart = createPulseHeart;
})(window);

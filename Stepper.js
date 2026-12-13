/* Stepper — multi-step panel with gliding indicator, animated checkmark,
   smooth height/slide transitions, and async validation hook.
   Exposed as createStepper(host, props). */
(function (global) {
  'use strict';

  var THEMES = {
    dark: {
      '--stepper-frame': 'rgba(20, 19, 24, 0.88)',
      '--stepper-frame-edge': 'rgba(255, 255, 255, 0.1)',
      '--stepper-frame-highlight': 'rgba(255, 255, 255, 0.08)',
      '--stepper-frame-shadow': '0 26px 60px -18px rgba(0, 0, 0, 0.88), 0 8px 20px -8px rgba(0, 0, 0, 0.6)',
      '--stepper-tile': 'linear-gradient(180deg, #2b2933 0%, #1d1b22 100%)',
      '--stepper-tile-edge': 'rgba(255, 255, 255, 0.09)',
      '--stepper-tile-highlight': 'rgba(255, 255, 255, 0.13)',
      '--stepper-tile-shadow': '0 4px 10px -4px rgba(0, 0, 0, 0.7)',
      '--stepper-well': 'rgba(255, 255, 255, 0.06)',
      '--stepper-track': 'rgba(255, 255, 255, 0.1)',
      '--stepper-ink': '#f4f4f5',
      '--stepper-muted': 'rgba(244, 244, 245, 0.58)',
      '--stepper-faint': 'rgba(255, 255, 255, 0.22)',
      '--stepper-ring': 'rgba(244, 244, 245, 0.3)',
      '--stepper-solid': '#f4f4f5',
      '--stepper-solid-ink': '#18181b',
      '--stepper-hover': 'brightness(1.12)',
      '--stepper-hover-fill': 'rgba(255, 255, 255, 0.04)',
      '--stepper-solid-hover': 'brightness(0.92)',
      '--stepper-press': 'brightness(0.85)'
    },
    light: {
      '--stepper-frame': 'rgba(240, 240, 243, 0.86)',
      '--stepper-frame-edge': 'rgba(24, 24, 27, 0.07)',
      '--stepper-frame-highlight': 'rgba(255, 255, 255, 0.95)',
      '--stepper-frame-shadow': '0 22px 44px -22px rgba(24, 24, 27, 0.3), 0 6px 16px -10px rgba(24, 24, 27, 0.16)',
      '--stepper-tile': 'linear-gradient(180deg, #ffffff 0%, #f6f6f8 100%)',
      '--stepper-tile-edge': 'rgba(24, 24, 27, 0.08)',
      '--stepper-tile-highlight': 'rgba(255, 255, 255, 1)',
      '--stepper-tile-shadow': '0 4px 10px -5px rgba(24, 24, 27, 0.25)',
      '--stepper-well': 'rgba(24, 24, 27, 0.05)',
      '--stepper-track': 'rgba(24, 24, 27, 0.08)',
      '--stepper-ink': '#27272a',
      '--stepper-muted': 'rgba(39, 39, 42, 0.55)',
      '--stepper-faint': 'rgba(24, 24, 27, 0.16)',
      '--stepper-ring': 'rgba(24, 24, 27, 0.28)',
      '--stepper-solid': '#27272a',
      '--stepper-solid-ink': '#ffffff',
      '--stepper-hover': 'brightness(0.97)',
      '--stepper-hover-fill': 'rgba(24, 24, 27, 0.035)',
      '--stepper-solid-hover': 'brightness(1.2)',
      '--stepper-press': 'brightness(0.92)'
    }
  };

  var SPRING =
    'linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)';
  var SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function sizeStr(v) {
    return typeof v === 'number' ? v + 'px' : v;
  }

  function readableOn(color) {
    var hex = String(color || '').trim().replace('#', '');
    if (hex.length === 3) hex = hex.replace(/./g, function (c) { return c + c; });
    if (!/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
    var vals = [0, 2, 4].map(function (idx) {
      var c = parseInt(hex.slice(idx, idx + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2] > 0.4 ? '#121016' : '#ffffff';
  }

  function easeFn() {
    return typeof CSS !== 'undefined' && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)')
      ? SPRING
      : 'cubic-bezier(0.34, 1.4, 0.64, 1)';
  }

  function svgIcon(type) {
    if (type === 'back') {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6L9 12L15 18"/></svg>';
    }
    if (type === 'next') {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6L15 12L9 18"/></svg>';
    }
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13L9 17L19 7"/></svg>';
  }

  function createStepper(host, props) {
    if (!host) throw new Error('createStepper: host element is required');

    var s = Object.assign({
      steps: [],
      initialStep: 1,
      indicator: 'numbers',
      orientation: 'horizontal',
      transition: 'slide',
      linear: false,
      disableStepIndicators: false,
      showFooter: true,
      backButtonText: 'Back',
      nextButtonText: 'Continue',
      completeButtonText: 'Complete',
      skipButtonText: '',
      completedContent: null,
      theme: 'dark',
      accentColor: '#ff630f',
      frame: true,
      radius: 24,
      width: 480,
      className: '',
      onStepChange: null,
      onBeforeStepChange: null,
      onFinalStepCompleted: null,
      onSkip: null
    }, props || {});

    var steps = s.steps || [];
    var total = steps.length;
    var current = clamp(Math.round(s.initialStep || 1), 1, total + 1);
    var reached = current;
    var compact = false;
    var tight = false;
    var placed = false;
    var pendingBusy = false;
    var labelWidths = [];

    var root = document.createElement('div');
    root.className = ('stepper stepper--horizontal' + (s.frame ? ' stepper--framed ' : ' ') + (s.className || '')).replace(/\s+/g, ' ').trim();

    var themeVars = Object.assign({}, THEMES[s.theme] || THEMES.dark, {
      '--stepper-radius': Math.max(0, s.radius) + 'px',
      '--stepper-spring': SPRING,
      '--stepper-width': sizeStr(s.width)
    });
    if (s.accentColor) {
      themeVars['--stepper-solid'] = s.accentColor;
      themeVars['--stepper-solid-ink'] = readableOn(s.accentColor);
    }
    Object.keys(themeVars).forEach(function (k) {
      root.style.setProperty(k, themeVars[k]);
    });

    /* Header */
    var headerEl = document.createElement('div');
    var kind = s.orientation === 'vertical' ? 'numbers' : s.indicator;
    headerEl.className = 'stepper__header stepper__header--' + kind;

    var trackEl = null;
    var gliderEl = null;
    var markerEls = [];
    var titleEls = [];
    var dotMarkEls = [];
    var barFillEls = [];

    function isReachable(num) {
      return !s.disableStepIndicators && num !== current && (!s.linear || num <= Math.min(reached, total));
    }

    function buildHeader() {
      headerEl.innerHTML = '';
      markerEls = [];
      titleEls = [];
      dotMarkEls = [];
      barFillEls = [];

      if (kind === 'dots') {
        var dotsWrap = document.createElement('div');
        dotsWrap.className = 'stepper__dots';
        steps.forEach(function (entry, idx) {
          var num = idx + 1;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'stepper__dot';
          btn.setAttribute('aria-label', entry.title ? 'Step ' + num + ': ' + entry.title : 'Step ' + num);
          var mark = document.createElement('span');
          mark.className = 'stepper__dot-mark';
          btn.appendChild(mark);
          btn.addEventListener('click', function () {
            if (isReachable(num)) go(num);
          });
          markerEls.push(btn);
          dotMarkEls.push(mark);
          dotsWrap.appendChild(btn);
        });
        headerEl.appendChild(dotsWrap);
        return;
      }

      if (kind === 'bars') {
        var barsWrap = document.createElement('div');
        barsWrap.className = 'stepper__bars';
        steps.forEach(function (entry, idx) {
          var num = idx + 1;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'stepper__bar';
          btn.setAttribute('aria-label', entry.title ? 'Step ' + num + ': ' + entry.title : 'Step ' + num);
          var bt = document.createElement('span');
          bt.className = 'stepper__bar-track';
          var bf = document.createElement('span');
          bf.className = 'stepper__bar-fill';
          bt.appendChild(bf);
          btn.appendChild(bt);
          btn.addEventListener('click', function () {
            if (isReachable(num)) go(num);
          });
          markerEls.push(btn);
          barFillEls.push(bf);
          barsWrap.appendChild(btn);
        });
        headerEl.appendChild(barsWrap);
        return;
      }

      trackEl = document.createElement('div');
      trackEl.className = 'stepper__track';
      trackEl.setAttribute('data-layout', s.orientation === 'vertical' && !compact ? 'rail' : 'row');
      gliderEl = document.createElement('span');
      gliderEl.className = 'stepper__glider';
      gliderEl.setAttribute('aria-hidden', 'true');
      trackEl.appendChild(gliderEl);

      steps.forEach(function (entry, idx) {
        var num = idx + 1;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stepper__segment';
        btn.setAttribute('aria-label', entry.title ? 'Step ' + num + ': ' + entry.title : 'Step ' + num);

        var badge = document.createElement('span');
        badge.className = 'stepper__badge';
        btn.appendChild(badge);

        var titleSpan = null;
        if (entry.title) {
          var textWrap = document.createElement('span');
          textWrap.className = 'stepper__text';
          titleSpan = document.createElement('span');
          titleSpan.className = 'stepper__title';
          titleSpan.textContent = entry.title;
          textWrap.appendChild(titleSpan);
          if (entry.description) {
            var descSpan = document.createElement('span');
            descSpan.className = 'stepper__description';
            descSpan.textContent = entry.description;
            descSpan.hidden = !(s.orientation === 'vertical' && !compact);
            textWrap.appendChild(descSpan);
          }
          btn.appendChild(textWrap);
        }

        btn.addEventListener('click', function () {
          if (isReachable(num)) go(num);
        });

        markerEls.push(btn);
        titleEls.push(titleSpan);
        trackEl.appendChild(btn);
      });

      headerEl.appendChild(trackEl);
    }

    buildHeader();

    /* Body & Viewport */
    var bodyEl = document.createElement('div');
    bodyEl.className = 'stepper__body';
    var viewportEl = document.createElement('div');
    viewportEl.className = 'stepper__viewport';
    viewportEl.setAttribute('aria-live', 'polite');

    /* Pre-render step panes (detached when inactive so form inputs preserve values & focus!) */
    var stepNodes = steps.map(function (entry) {
      var wrap = document.createElement('div');
      wrap.className = 'stepper__step';
      if (entry.el instanceof Node) wrap.appendChild(entry.el);
      else if (typeof entry.content === 'string') wrap.innerHTML = entry.content;
      else if (entry.content instanceof Node) wrap.appendChild(entry.content);
      return wrap;
    });

    var completedWrap = document.createElement('div');
    completedWrap.className = 'stepper__step';
    if (s.completedContent instanceof Node) completedWrap.appendChild(s.completedContent);
    else if (typeof s.completedContent === 'string') completedWrap.innerHTML = s.completedContent;

    var activePane = document.createElement('div');
    activePane.className = 'stepper__pane';
    activePane.tabIndex = -1;
    viewportEl.appendChild(activePane);
    bodyEl.appendChild(viewportEl);

    /* Footer */
    var footerWrap = document.createElement('div');
    footerWrap.className = 'stepper__footer-wrap';
    var footerClip = document.createElement('div');
    footerClip.className = 'stepper__footer-clip';
    var footerEl = document.createElement('div');
    footerEl.className = 'stepper__footer';

    var backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'stepper__button stepper__button--back';
    backBtn.innerHTML = svgIcon('back') + '<span>' + s.backButtonText + '</span>';
    backBtn.addEventListener('click', function () {
      if (!pendingBusy) go(current - 1);
    });

    var skipBtn = null;
    if (s.skipButtonText) {
      skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'stepper__button stepper__button--skip';
      skipBtn.textContent = s.skipButtonText;
      skipBtn.addEventListener('click', function () {
        if (typeof s.onSkip === 'function') s.onSkip();
      });
    }

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'stepper__button stepper__button--next';
    var nextLabelSpan = document.createElement('span');
    var nextIconSpan = document.createElement('span');
    nextIconSpan.style.display = 'inline-flex';
    nextBtn.appendChild(nextLabelSpan);
    nextBtn.appendChild(nextIconSpan);
    nextBtn.addEventListener('click', function () {
      if (!pendingBusy) go(current + 1);
    });

    footerEl.appendChild(backBtn);
    if (skipBtn) footerEl.appendChild(skipBtn);
    footerEl.appendChild(nextBtn);
    footerClip.appendChild(footerEl);
    footerWrap.appendChild(footerClip);
    if (s.showFooter) bodyEl.appendChild(footerWrap);

    root.appendChild(headerEl);
    root.appendChild(bodyEl);
    if (s.frame) {
      var rim = document.createElement('span');
      rim.className = 'stepper__rim';
      rim.setAttribute('aria-hidden', 'true');
      root.appendChild(rim);
    }
    host.appendChild(root);

    function paneNodeFor(stepNum) {
      return stepNum > total ? completedWrap : stepNodes[stepNum - 1];
    }

    activePane.appendChild(paneNodeFor(current));

    function updateHeaderVisuals(animateGlider) {
      var completed = current > total;
      root.toggleAttribute('data-completed', completed);

      steps.forEach(function (entry, idx) {
        var num = idx + 1;
        var status = completed || num < current ? 'complete' : num === current ? 'active' : 'upcoming';
        var seg = markerEls[idx];
        if (!seg) return;
        seg.setAttribute('data-status', status);
        seg.disabled = !isReachable(num);
        if (num === current) seg.setAttribute('aria-current', 'step');
        else seg.removeAttribute('aria-current');

        if (kind === 'dots') {
          dotMarkEls[idx].setAttribute('data-status', status);
        } else if (kind === 'bars') {
          barFillEls[idx].toggleAttribute('data-filled', completed || num <= current);
        } else {
          var badge = seg.querySelector('.stepper__badge');
          var prevStatus = badge.getAttribute('data-status');
          badge.setAttribute('data-status', status);
          if (status === 'complete') {
            if (prevStatus !== 'complete') {
              badge.innerHTML = '<span class="stepper__check">' + svgIcon('check') + '</span>';
              var path = badge.querySelector('path');
              if (path && path.animate && (!global.matchMedia || !global.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
                path.style.strokeDasharray = '24';
                path.animate([{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], { duration: 360, easing: SETTLE });
              }
            }
          } else if (entry.iconHtml) {
            badge.innerHTML = '<span class="stepper__glyph">' + entry.iconHtml + '</span>';
          } else {
            badge.textContent = String(num);
          }

          var titleEl = titleEls[idx];
          if (titleEl) {
            titleEl.setAttribute('data-status', status);
            titleEl.parentElement.hidden = tight && !(s.orientation === 'vertical' && !compact);
          }
        }
      });

      if (gliderEl && trackEl) {
        var activeSeg = markerEls[Math.min(current, total) - 1];
        if (activeSeg) {
          var spring = easeFn();
          var reduce = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
          gliderEl.style.transition = animateGlider && !reduce
            ? 'transform 560ms ' + spring + ', width 560ms ' + spring + ', height 560ms ' + spring + ', opacity 200ms ease'
            : 'opacity 200ms ease';
          gliderEl.style.transform = 'translate3d(' + activeSeg.offsetLeft + 'px, ' + activeSeg.offsetTop + 'px, 0)';
          gliderEl.style.width = activeSeg.offsetWidth + 'px';
          gliderEl.style.height = activeSeg.offsetHeight + 'px';
          gliderEl.style.opacity = completed ? '0' : '1';
        }
      }

      /* Footer state */
      var isLast = current === total;
      footerWrap.toggleAttribute('data-hidden', completed);
      footerWrap.setAttribute('aria-hidden', completed ? 'true' : 'false');
      backBtn.toggleAttribute('data-hidden', current <= 1);
      backBtn.tabIndex = completed ? -1 : 0;
      nextBtn.tabIndex = completed ? -1 : 0;
      nextLabelSpan.textContent = isLast ? s.completeButtonText : s.nextButtonText;
      nextIconSpan.innerHTML = svgIcon(isLast ? 'check' : 'next');
    }

    function measureLayout() {
      var rail = s.orientation === 'vertical' && !compact;
      root.classList.toggle('stepper--vertical', rail);
      root.classList.toggle('stepper--horizontal', !rail);
      if (trackEl) trackEl.setAttribute('data-layout', rail ? 'rail' : 'row');

      var folded = s.orientation === 'vertical' && root.clientWidth < 520;
      if (folded !== compact) compact = folded;

      if (trackEl && kind === 'numbers') {
        var labelled = steps.some(function (e) { return !!e.title; });
        if (!labelled || rail) {
          tight = false;
        } else {
          if (!tight) {
            markerEls.forEach(function (seg, idx) {
              var t = titleEls[idx];
              labelWidths[idx] = t && seg.contains(t) ? t.scrollWidth + 8 : 0;
            });
          }
          var badges = markerEls.reduce(function (sum, seg) {
            return sum + (seg.firstElementChild ? seg.firstElementChild.getBoundingClientRect().width : 22) + 20;
          }, 0);
          var labels = labelWidths.reduce(function (sum, v) { return sum + (v || 0); }, 0);
          var room = trackEl.clientWidth - 8 - 4 * Math.max(0, total - 1);
          tight = badges + labels > room + 0.5;
        }
      }
      updateHeaderVisuals(false);
    }

    function transitionTo(nextStep) {
      var prevStep = current;
      if (nextStep === prevStep) return;
      var direction = nextStep > prevStep ? 1 : -1;
      current = nextStep;
      if (current > reached) reached = current;

      var fromH = viewportEl.offsetHeight;
      var leavingClone = activePane.cloneNode(true);
      leavingClone.className = 'stepper__pane stepper__pane--leaving';
      leavingClone.setAttribute('aria-hidden', 'true');
      leavingClone.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });

      activePane.innerHTML = '';
      activePane.appendChild(paneNodeFor(current));
      viewportEl.insertBefore(leavingClone, activePane);

      var toH = viewportEl.offsetHeight;
      var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var mode = s.transition === 'none' ? 'none' : reduced ? 'fade' : s.transition;

      updateHeaderVisuals(true);

      if (mode === 'none' || !viewportEl.animate) {
        if (leavingClone.parentNode) leavingClone.parentNode.removeChild(leavingClone);
      } else {
        var spring = easeFn();
        if (Math.abs(fromH - toH) > 0.5) {
          viewportEl.animate([{ height: fromH + 'px' }, { height: toH + 'px' }], {
            duration: reduced ? 200 : 540,
            easing: reduced ? SETTLE : spring
          });
        }
        var axis = s.orientation === 'vertical' ? 'Y' : 'X';
        var shift = mode === 'slide' ? 36 : 0;
        if (shift) {
          activePane.animate([{ transform: 'translate' + axis + '(' + direction * shift + 'px)' }, { transform: 'none' }], {
            duration: 540,
            easing: spring
          });
        }
        activePane.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], {
          duration: 400,
          easing: 'ease-out'
        });

        leavingClone.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 140, easing: 'cubic-bezier(0.2, 0, 0.4, 1)', fill: 'forwards'
        });
        var exitAnim = leavingClone.animate(
          [{ transform: 'none' }, { transform: 'translate' + axis + '(' + (-direction * shift) + 'px)' }],
          { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
        );
        exitAnim.onfinish = function () {
          if (leavingClone.parentNode) leavingClone.parentNode.removeChild(leavingClone);
        };
      }

      if (current > total) {
        if (typeof s.onFinalStepCompleted === 'function') s.onFinalStepCompleted();
      } else if (typeof s.onStepChange === 'function') {
        s.onStepChange(current, prevStep);
      }
    }

    function go(target) {
      var next = clamp(target, 1, total + 1);
      if (next === current) return;
      if (typeof s.onBeforeStepChange === 'function') {
        var res = s.onBeforeStepChange(current, next);
        if (res === false) return;
        if (res && typeof res.then === 'function') {
          pendingBusy = true;
          nextBtn.disabled = true;
          backBtn.disabled = true;
          res.then(
            function (ok) {
              pendingBusy = false;
              nextBtn.disabled = false;
              backBtn.disabled = false;
              if (ok !== false) transitionTo(next);
            },
            function () {
              pendingBusy = false;
              nextBtn.disabled = false;
              backBtn.disabled = false;
            }
          );
          return;
        }
      }
      transitionTo(next);
    }

    measureLayout();

    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(function () { measureLayout(); });
      ro.observe(root);
    }

    return {
      el: root,
      getStep: function () { return current; },
      go: go,
      setBusy: function (busy) {
        pendingBusy = !!busy;
        nextBtn.disabled = pendingBusy;
        backBtn.disabled = pendingBusy;
      },
      setNextText: function (text) {
        nextLabelSpan.textContent = text;
      },
      setCompletedContent: function (content) {
        completedWrap.innerHTML = '';
        if (content instanceof Node) completedWrap.appendChild(content);
        else if (typeof content === 'string') completedWrap.innerHTML = content;
      },
      destroy: function () {
        if (ro) ro.disconnect();
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  global.createStepper = createStepper;
})(window);

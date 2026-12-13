/* PillNav — spring-driven pill navigation bar with rising circular fill,
   sliding active dot/pill, spinning logo mark, and auto-collapse dropdown.
   Exposed as createPillNav(host, props). */
(function (global) {
  'use strict';

  var THEMES = {
    dark: {
      '--pn-surface': 'rgba(20, 19, 24, 0.78)',
      '--pn-solid': '#19181e',
      '--pn-edge': 'rgba(255, 255, 255, 0.1)',
      '--pn-rim': 'rgba(255, 255, 255, 0.08)',
      '--pn-shadow': '0 22px 44px -20px rgba(0, 0, 0, 0.85), 0 6px 16px -8px rgba(0, 0, 0, 0.55)',
      '--pn-text': 'rgba(244, 244, 245, 0.68)',
      '--pn-strong': '#f4f4f5',
      '--pn-pill': 'linear-gradient(180deg, #ffffff 0%, #ebebf0 100%)',
      '--pn-pill-ink': '#121016',
      '--pn-pill-shadow': 'inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 6px 16px -6px rgba(0, 0, 0, 0.6)',
      '--pn-dot': '#ff630f',
      '--pn-ring': 'rgba(255, 99, 15, 0.65)',
      '--pn-row-hover': 'rgba(255, 255, 255, 0.07)',
      '--pn-tile': 'linear-gradient(180deg, #28262e 0%, #18171c 100%)',
      '--pn-tile-rim':
        'inset 0 0 0 1px rgba(255, 255, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.11), 0 4px 10px -4px rgba(0, 0, 0, 0.7)'
    },
    light: {
      '--pn-surface': 'rgba(240, 240, 243, 0.8)',
      '--pn-solid': '#f0f0f3',
      '--pn-edge': 'rgba(24, 24, 27, 0.07)',
      '--pn-rim': 'rgba(255, 255, 255, 0.95)',
      '--pn-shadow': '0 22px 44px -22px rgba(24, 24, 27, 0.3), 0 6px 16px -10px rgba(24, 24, 27, 0.16)',
      '--pn-text': 'rgba(24, 24, 27, 0.6)',
      '--pn-strong': '#18181b',
      '--pn-pill': 'linear-gradient(180deg, #2c2c31 0%, #18181b 100%)',
      '--pn-pill-ink': '#ffffff',
      '--pn-pill-shadow': 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 6px 14px -6px rgba(24, 24, 27, 0.45)',
      '--pn-dot': '#18181b',
      '--pn-ring': 'rgba(24, 24, 27, 0.45)',
      '--pn-row-hover': 'rgba(24, 24, 27, 0.05)',
      '--pn-tile': 'linear-gradient(180deg, #ffffff 0%, #f6f6f8 100%)',
      '--pn-tile-rim':
        'inset 0 0 0 1px rgba(24, 24, 27, 0.08), inset 0 1px 0 rgba(255, 255, 255, 1), 0 4px 10px -5px rgba(24, 24, 27, 0.25)'
    }
  };

  var SIZES = {
    sm: { '--pn-h': '36px', '--pn-pad': '3px', '--pn-inner': '30px', '--pn-x': '12px', '--pn-font': '12px', '--pn-gap': '6px', '--pn-mark': '18px' },
    md: { '--pn-h': '44px', '--pn-pad': '4px', '--pn-inner': '36px', '--pn-x': '15px', '--pn-font': '13px', '--pn-gap': '8px', '--pn-mark': '22px' },
    lg: { '--pn-h': '52px', '--pn-pad': '5px', '--pn-inner': '42px', '--pn-x': '20px', '--pn-font': '15px', '--pn-gap': '10px', '--pn-mark': '26px' }
  };

  var EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var nextUid = 1;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function contrastInk(color) {
    var hex = String(color || '').trim().replace('#', '');
    if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
    var full = hex.length === 3 ? hex.split('').map(function (c) { return c + c; }).join('') : hex;
    function channel(i) {
      var v = parseInt(full.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    var lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
    return lum > 0.36 ? '#121016' : '#ffffff';
  }

  function readVar(el, name) {
    return parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;
  }

  function make(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }

  function appendFace(parent, item) {
    if (item.iconHtml) {
      var span = document.createElement('span');
      span.innerHTML = item.iconHtml;
      while (span.firstChild) parent.appendChild(span.firstChild);
    }
    parent.appendChild(document.createTextNode(item.label || ''));
  }

  function createPillNav(host, props) {
    if (!host) throw new Error('createPillNav: host element is required');

    var s = Object.assign({
      logo: null,
      logoHtml: '',
      logoAlt: 'Logo',
      logoHref: '#',
      items: [
        { label: 'Home', href: '#' },
        { label: 'Work', href: '#work' },
        { label: 'About', href: '#about' },
        { label: 'Contact', href: '#contact' }
      ],
      activeHref: undefined,
      defaultActiveIndex: 0,
      onItemClick: null,
      theme: 'dark',
      layout: 'split',
      size: 'md',
      surface: 'glass',
      itemStyle: 'pill',
      hoverEffect: 'fill',
      indicator: 'dot',
      highlightColor: '#ff630f',
      highlightTextColor: '',
      barColor: '',
      textColor: '',
      bounce: 0.3,
      stretch: 0.5,
      intro: true,
      collapse: 'auto',
      onMenuToggle: null,
      ariaLabel: 'Main',
      className: '',
      style: null
    }, props || {});

    var items = s.items || [];
    var panelId = 'pill-nav-panel-' + (nextUid++);
    var selected = s.defaultActiveIndex || 0;
    var activeHref = s.activeHref;
    var collapsed = s.collapse === 'always';
    var open = false;
    var panelShown = false;
    var joined = s.layout === 'joined';
    var hasLogo = Boolean(s.logo || s.logoHtml);
    var fillMode = s.hoverEffect === 'fill';
    var glideMode = !fillMode && (s.hoverEffect === 'glide' || s.indicator === 'pill');

    var palette = THEMES[s.theme] || THEMES.dark;
    var vars = Object.assign({}, palette, SIZES[s.size] || SIZES.md);
    if (s.surface === 'glass') vars['--pn-blur'] = 'blur(20px) saturate(1.6)';
    if (s.surface === 'solid') {
      vars['--pn-surface'] = palette['--pn-solid'];
      vars['--pn-blur'] = 'none';
    }
    if (s.surface === 'none') {
      vars['--pn-surface'] = 'transparent';
      vars['--pn-shadow'] = 'none';
      vars['--pn-blur'] = 'none';
      vars['--pn-edge'] = 'transparent';
      vars['--pn-rim'] = 'transparent';
    }
    if (s.barColor) {
      vars['--pn-surface'] = s.barColor;
      vars['--pn-solid'] = s.barColor;
    }
    if (s.textColor) {
      vars['--pn-strong'] = s.textColor;
      vars['--pn-text'] = 'color-mix(in srgb, ' + s.textColor + ' 64%, transparent)';
    }
    if (s.highlightColor) {
      vars['--pn-pill'] = s.highlightColor;
      vars['--pn-dot'] = s.highlightColor;
      vars['--pn-pill-shadow'] = 'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 6px 16px -6px rgba(0, 0, 0, 0.45)';
      vars['--pn-pill-ink'] = s.highlightTextColor || contrastInk(s.highlightColor) || palette['--pn-pill-ink'];
    } else if (s.highlightTextColor) {
      vars['--pn-pill-ink'] = s.highlightTextColor;
    }

    var root = make('nav', ['pill-nav', joined ? 'pill-nav__surface' : '', s.className].filter(Boolean).join(' '));
    root.setAttribute('data-layout', s.layout);
    root.setAttribute('data-items', s.itemStyle);
    root.setAttribute('aria-label', s.ariaLabel);
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); });
    if (s.style) Object.assign(root.style, s.style);

    function currentActiveIndex() {
      if (activeHref !== undefined) {
        return items.findIndex(function (it) { return it.href === activeHref; });
      }
      return selected;
    }

    /* Logo bubble */
    var logoWrap = null;
    var markEl = null;
    if (hasLogo) {
      logoWrap = make('span', ['pill-nav__logo', joined ? '' : 'pill-nav__surface'].filter(Boolean).join(' '));
      var logoLink = make('a', 'pill-nav__logo-link');
      logoLink.href = s.logoHref || '#';
      logoLink.setAttribute('aria-label', s.logoAlt || 'Logo');
      markEl = make('span', 'pill-nav__mark');
      if (s.logoHtml) {
        markEl.innerHTML = s.logoHtml;
      } else if (typeof s.logo === 'string') {
        var logoImg = document.createElement('img');
        logoImg.src = s.logo;
        logoImg.alt = '';
        logoImg.draggable = false;
        markEl.appendChild(logoImg);
      } else if (s.logo instanceof Node) {
        markEl.appendChild(s.logo);
      }
      logoLink.addEventListener('pointerenter', function (ev) {
        if (!markEl || ev.pointerType === 'touch') return;
        if (markEl.getAnimations && markEl.getAnimations().length) return;
        if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (markEl.animate) {
          markEl.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
            duration: 900,
            easing: 'cubic-bezier(0.65, 0, 0.25, 1)'
          });
        }
      });
      logoLink.appendChild(markEl);
      logoWrap.appendChild(logoLink);
      if (!joined) logoWrap.appendChild(make('span', 'pill-nav__rim'));
      root.appendChild(logoWrap);
    }

    /* Measure element for auto-collapse */
    var measureEl = make('div', 'pill-nav__measure');
    measureEl.setAttribute('aria-hidden', 'true');
    var measureListEl = make('div', 'pill-nav__list');
    items.forEach(function (it) {
      var span = make('span', 'pill-nav__ink-item');
      appendFace(span, it);
      measureListEl.appendChild(span);
    });
    measureEl.appendChild(measureListEl);

    /* Desktop Bar */
    var barEl = make('div', ['pill-nav__bar', joined ? '' : 'pill-nav__surface'].filter(Boolean).join(' '));
    var trackEl = make('div', 'pill-nav__track');
    var listEl = make('ul', 'pill-nav__list');
    var slotEls = [];
    var itemNodes = [];

    /* Collapsed toggle + dropdown panel */
    var toggleBtn = make('button', ['pill-nav__toggle', joined ? 'pill-nav__toggle--bare' : 'pill-nav__surface'].join(' '));
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-controls', panelId);
    toggleBtn.setAttribute('aria-label', 'Open menu');
    var burger = make('span', 'pill-nav__burger');
    burger.setAttribute('aria-hidden', 'true');
    burger.appendChild(make('span', 'pill-nav__line pill-nav__line--top'));
    burger.appendChild(make('span', 'pill-nav__line pill-nav__line--bottom'));
    toggleBtn.appendChild(burger);
    if (!joined) toggleBtn.appendChild(make('span', 'pill-nav__rim'));

    var panelEl = make('div', 'pill-nav__panel pill-nav__surface');
    panelEl.id = panelId;
    panelEl.hidden = true;
    var menuListEl = make('ul', 'pill-nav__menu');
    var rowNodes = [];

    function chooseItem(item, index, ev) {
      if (typeof s.onItemClick === 'function') s.onItemClick(item, index, ev);
      if (activeHref === undefined) {
        selected = index;
        syncActiveAttributes();
        engine.refresh();
      }
    }

    items.forEach(function (item, index) {
      var li = make('li', 'pill-nav__slot');
      var link = item.href ? make('a', 'pill-nav__item') : make('button', 'pill-nav__item');
      if (item.href) {
        link.href = item.href;
        if (item.external) {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
      } else {
        link.type = 'button';
      }
      if (item.ariaLabel) link.setAttribute('aria-label', item.ariaLabel);

      if (fillMode) {
        var fillSpan = make('span', 'pill-nav__fill');
        fillSpan.setAttribute('aria-hidden', 'true');
        link.appendChild(fillSpan);
      }
      var faceSpan = make('span', 'pill-nav__face');
      appendFace(faceSpan, item);
      link.appendChild(faceSpan);
      if (fillMode) {
        var altSpan = make('span', 'pill-nav__face-alt');
        altSpan.setAttribute('aria-hidden', 'true');
        appendFace(altSpan, item);
        link.appendChild(altSpan);
      }

      link.addEventListener('click', function (ev) { chooseItem(item, index, ev); });
      li.appendChild(link);
      listEl.appendChild(li);
      slotEls.push(li);
      itemNodes.push(link);

      /* Dropdown row */
      var rowLi = document.createElement('li');
      var rowLink = item.href ? make('a', 'pill-nav__row') : make('button', 'pill-nav__row');
      if (item.href) rowLink.href = item.href;
      else rowLink.type = 'button';
      appendFace(rowLink, item);
      rowLink.addEventListener('click', function (ev) {
        chooseItem(item, index, ev);
        setPanelOpen(false);
        if (typeof s.onMenuToggle === 'function') s.onMenuToggle(false);
      });
      rowLi.appendChild(rowLink);
      menuListEl.appendChild(rowLi);
      rowNodes.push(rowLink);
    });

    panelEl.appendChild(menuListEl);
    panelEl.appendChild(make('span', 'pill-nav__rim'));

    trackEl.appendChild(listEl);

    var glideEl = null;
    var inkEl = null;
    if (glideMode) {
      glideEl = make('span', 'pill-nav__glide');
      glideEl.setAttribute('aria-hidden', 'true');
      inkEl = make('div', 'pill-nav__ink');
      inkEl.setAttribute('aria-hidden', 'true');
      items.forEach(function (it) {
        var inkItem = make('span', 'pill-nav__ink-item');
        appendFace(inkItem, it);
        inkEl.appendChild(inkItem);
      });
      trackEl.appendChild(glideEl);
      trackEl.appendChild(inkEl);
    }

    var dotEl = null;
    if (s.indicator === 'dot') {
      dotEl = make('span', 'pill-nav__dot');
      dotEl.setAttribute('aria-hidden', 'true');
      trackEl.appendChild(dotEl);
    }

    barEl.appendChild(trackEl);
    if (!joined) barEl.appendChild(make('span', 'pill-nav__rim'));

    root.appendChild(barEl);
    root.appendChild(toggleBtn);
    root.appendChild(panelEl);
    root.appendChild(measureEl);
    if (joined) {
      var rootRim = make('span', 'pill-nav__rim pill-nav__rim--root');
      root.appendChild(rootRim);
    }
    host.appendChild(root);

    function syncActiveAttributes() {
      var idx = currentActiveIndex();
      slotEls.forEach(function (slot, i) {
        var on = fillMode && s.indicator === 'pill' && i === idx;
        slot.toggleAttribute('data-on', on);
      });
      itemNodes.forEach(function (node, i) {
        if (i === idx) node.setAttribute('aria-current', 'page');
        else node.removeAttribute('aria-current');
      });
      rowNodes.forEach(function (node, i) {
        if (i === idx) node.setAttribute('aria-current', 'page');
        else node.removeAttribute('aria-current');
      });
    }
    syncActiveAttributes();

    /* Spring Physics Engine */
    var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var bounceVal = clamp(s.bounce, 0, 1);
    var stretchVal = clamp(s.stretch, 0, 1);
    var state = {
      x0: 0, x1: 0, v0: 0, v1: 0, alpha: 0, pop: 1, press: 1, pressVelocity: 0,
      dotX: 0, dotVelocity: 0, dotAlpha: 0, hover: -1, focus: false, sliding: false, pressing: false,
      waiting: s.intro && !reduceMotion
    };
    var rects = [];
    var trackWidth = 0;
    var trackHeight = 0;
    var rafId = 0;
    var lastTime = 0;

    function measure() {
      if (!trackEl || collapsed) return;
      trackWidth = trackEl.offsetWidth;
      trackHeight = trackEl.offsetHeight;
      slotEls.forEach(function (slot, i) {
        rects[i] = { left: slot.offsetLeft, width: slot.offsetWidth };
        var reach = Math.ceil(2 * Math.sqrt(Math.pow(slot.offsetWidth / 2, 2) + Math.pow(slot.offsetHeight, 2))) + 2;
        slot.style.setProperty('--pn-fill', reach + 'px');
      });
    }

    function glideIndex() {
      if (s.hoverEffect === 'fill') return -1;
      if (s.hoverEffect === 'glide' && state.hover >= 0) return state.hover;
      return s.indicator === 'pill' ? currentActiveIndex() : -1;
    }

    function syncVisualAttrs() {
      var idx = currentActiveIndex();
      slotEls.forEach(function (slot, i) {
        var hovered = state.hover === i;
        slot.toggleAttribute('data-lit', hovered);
        slot.toggleAttribute('data-hover', hovered && s.hoverEffect === 'fill');
      });
      root.toggleAttribute('data-focus', state.focus && state.hover >= 0);
      root.toggleAttribute('data-dot-lit', s.hoverEffect === 'fill' && state.hover >= 0 && state.hover === idx);
    }

    function renderFrame() {
      var width = Math.max(0, state.x1 - state.x0);
      var scale = state.press * state.pop;
      var target = rects[glideIndex()];
      var squash = target ? 1 - clamp((width / Math.max(target.width, 1) - 1) * 0.3, 0, 0.14) : 1;
      if (glideEl) {
        glideEl.style.width = width + 'px';
        glideEl.style.transform = 'translate3d(' + state.x0 + 'px, 0, 0) scale(' + scale + ', ' + scale * squash + ')';
        glideEl.style.opacity = String(state.alpha);
      }
      if (inkEl) {
        var half = (width * scale) / 2;
        var center = (state.x0 + state.x1) / 2;
        var inset = (trackHeight * (1 - scale * squash)) / 2;
        inkEl.style.clipPath =
          'inset(' + inset + 'px ' + (trackWidth - center - half) + 'px ' + inset + 'px ' + (center - half) + 'px round ' + trackHeight / 2 + 'px)';
        inkEl.style.opacity = String(state.alpha);
      }
      if (dotEl) {
        var pull = clamp(Math.abs(state.dotVelocity) / 700, 0, 2.2);
        dotEl.style.transform = 'translate3d(' + state.dotX + 'px, 0, 0) scaleX(' + (1 + pull) + ')';
        dotEl.style.opacity = String(state.dotAlpha);
      }
    }

    function tick(now) {
      rafId = 0;
      var dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
      lastTime = now;
      var index = glideIndex();
      var target = rects[index];
      var zeta = 1 - 0.55 * bounceVal;
      var base = 520;
      var busy = false;

      if (target && !state.waiting) {
        var t0 = target.left;
        var t1 = target.left + target.width;
        if (state.alpha < 0.02 && !state.sliding) {
          state.x0 = t0; state.x1 = t1; state.v0 = 0; state.v1 = 0; state.pop = 0.9;
        }
        if (reduceMotion) {
          state.x0 = t0; state.x1 = t1; state.v0 = 0; state.v1 = 0;
        } else {
          var dir = Math.sign((t0 + t1) / 2 - (state.x0 + state.x1) / 2);
          var lead = base * (1 + 0.9 * stretchVal);
          var trail = base * (1 - 0.5 * stretchVal);
          var k0 = dir < 0 ? lead : dir > 0 ? trail : base;
          var k1 = dir > 0 ? lead : dir < 0 ? trail : base;
          var steps = Math.ceil(dt / (1 / 240));
          var h = dt / steps;
          for (var i = 0; i < steps; i++) {
            state.v0 += (-k0 * (state.x0 - t0) - 2 * zeta * Math.sqrt(k0) * state.v0) * h;
            state.x0 += state.v0 * h;
            state.v1 += (-k1 * (state.x1 - t1) - 2 * zeta * Math.sqrt(k1) * state.v1) * h;
            state.x1 += state.v1 * h;
          }
        }
        state.alpha += (1 - state.alpha) * (reduceMotion ? 1 : 1 - Math.exp(-dt / 0.06));
        busy = Math.abs(state.x0 - t0) > 0.05 || Math.abs(state.x1 - t1) > 0.05 || Math.abs(state.v0) > 0.5 || Math.abs(state.v1) > 0.5 || state.alpha < 0.999;
        if (!busy) state.sliding = false;
      } else {
        state.alpha += (0 - state.alpha) * (reduceMotion ? 1 : 1 - Math.exp(-dt / 0.07));
        if (state.alpha > 0.002) busy = true;
        else state.alpha = 0;
      }

      state.pop += (1 - state.pop) * (reduceMotion ? 1 : 1 - Math.exp(-dt / 0.09));
      if (Math.abs(1 - state.pop) > 0.001) busy = true;

      var pressTarget = state.pressing ? 0.95 : 1;
      if (reduceMotion) {
        state.press = pressTarget; state.pressVelocity = 0;
      } else {
        state.pressVelocity += (-700 * (state.press - pressTarget) - 30 * state.pressVelocity) * dt;
        state.press += state.pressVelocity * dt;
      }
      if (Math.abs(state.press - pressTarget) > 0.0005 || Math.abs(state.pressVelocity) > 0.01) busy = true;

      var dotTarget = s.indicator === 'dot' ? rects[currentActiveIndex()] : null;
      if (dotTarget && !state.waiting) {
        var center = dotTarget.left + dotTarget.width / 2;
        if (state.dotAlpha < 0.02) {
          state.dotX = center; state.dotVelocity = 0;
        }
        if (reduceMotion) {
          state.dotX = center; state.dotVelocity = 0;
        } else {
          var dk = 360;
          var dsteps = Math.ceil(dt / (1 / 240));
          var dh = dt / dsteps;
          for (var j = 0; j < dsteps; j++) {
            state.dotVelocity += (-dk * (state.dotX - center) - 2 * (1 - 0.5 * bounceVal) * Math.sqrt(dk) * state.dotVelocity) * dh;
            state.dotX += state.dotVelocity * dh;
          }
        }
        state.dotAlpha += (1 - state.dotAlpha) * (reduceMotion ? 1 : 1 - Math.exp(-dt / 0.1));
        if (Math.abs(state.dotX - center) > 0.05 || Math.abs(state.dotVelocity) > 0.5 || state.dotAlpha < 0.999) busy = true;
      } else {
        state.dotAlpha += (0 - state.dotAlpha) * (reduceMotion ? 1 : 1 - Math.exp(-dt / 0.1));
        if (state.dotAlpha > 0.002) busy = true;
        else state.dotAlpha = 0;
      }

      renderFrame();
      if (busy) rafId = requestAnimationFrame(tick);
    }

    function wake() {
      if (!rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    }

    var engine = {
      enter: function (i, ev) {
        if (ev && ev.pointerType === 'touch') return;
        state.hover = i; state.focus = false; syncVisualAttrs(); wake();
      },
      leave: function () {
        if (state.focus) return;
        state.hover = -1; syncVisualAttrs(); wake();
      },
      focus: function (i, ev) {
        var visible = ev && ev.target && ev.target.matches && ev.target.matches(':focus-visible');
        state.focus = !!visible;
        if (visible) state.hover = i;
        syncVisualAttrs(); wake();
      },
      blur: function () {
        if (!state.focus) return;
        state.focus = false; state.hover = -1; syncVisualAttrs(); wake();
      },
      press: function (ev) {
        if (ev && ev.button > 0) return;
        state.pressing = true; wake();
      },
      release: function () {
        if (!state.pressing) return;
        state.pressing = false; wake();
      },
      refresh: function () {
        measure(); syncVisualAttrs(); wake();
      }
    };

    slotEls.forEach(function (slot, i) {
      slot.addEventListener('pointerenter', function (ev) { engine.enter(i, ev); });
      slot.addEventListener('pointerdown', function (ev) { engine.press(ev); });
      slot.addEventListener('focusin', function (ev) { engine.focus(i, ev); });
      slot.addEventListener('focusout', function () { engine.blur(); });
    });
    trackEl.addEventListener('pointerleave', function () { engine.leave(); });
    global.addEventListener('pointerup', engine.release);
    global.addEventListener('pointercancel', engine.release);

    function applyCollapsed(next) {
      collapsed = next;
      barEl.hidden = collapsed;
      toggleBtn.hidden = !collapsed;
      if (collapsed) root.setAttribute('data-collapsed', '');
      else {
        root.removeAttribute('data-collapsed');
        setPanelOpen(false);
        requestAnimationFrame(function () { engine.refresh(); });
      }
    }

    function evaluateCollapse() {
      if (s.collapse === 'always' || s.collapse === 'never') {
        applyCollapsed(s.collapse === 'always');
        return;
      }
      var parent = root.parentElement;
      if (!parent) return;
      var styles = getComputedStyle(parent);
      var available = parent.clientWidth - (parseFloat(styles.paddingLeft) || 0) - (parseFloat(styles.paddingRight) || 0);
      var listWidth = measureListEl.offsetWidth || 0;
      var h = readVar(root, '--pn-h');
      var pad = readVar(root, '--pn-pad');
      var gap = readVar(root, '--pn-gap');
      var inner = readVar(root, '--pn-inner');
      var need = joined
        ? pad * 2 + (hasLogo ? inner + 2 : 0) + listWidth
        : (hasLogo ? h + gap : 0) + listWidth + pad * 2;
      applyCollapsed(need > available + 0.5);
    }

    function setPanelOpen(nextOpen) {
      open = !!nextOpen;
      toggleBtn.setAttribute('aria-expanded', String(open));
      toggleBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) {
        panelShown = true;
        panelEl.hidden = false;
        root.setAttribute('data-open', '');
        root.setAttribute('data-panel', '');
      } else {
        root.removeAttribute('data-open');
      }

      if (!panelShown) return;
      var headerH = joined ? root.offsetHeight : (toggleBtn.offsetHeight || 44);
      var w = panelEl.offsetWidth;
      var h = panelEl.offsetHeight;
      var start = joined
        ? 'inset(0px 0px ' + Math.max(0, h - headerH) + 'px 0px round ' + headerH / 2 + 'px)'
        : 'inset(0px 0px ' + Math.max(0, h - headerH) + 'px ' + Math.max(0, w - headerH) + 'px round ' + headerH / 2 + 'px)';
      var end = 'inset(0px 0px 0px 0px round 24px)';
      var rows = panelEl.querySelectorAll('li');

      if (open) {
        if (!reduceMotion && panelEl.animate) {
          panelEl.animate([{ clipPath: start }, { clipPath: end }], { duration: 520, easing: EASE_OUT });
          rows.forEach(function (r, idx) {
            r.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'translateY(0)' }], {
              duration: 400, delay: 80 + idx * 35, easing: EASE_OUT, fill: 'backwards'
            });
          });
        }
      } else {
        if (reduceMotion || !panelEl.animate) {
          panelShown = false;
          panelEl.hidden = true;
          root.removeAttribute('data-panel');
        } else {
          var morph = panelEl.animate([{ clipPath: end }, { clipPath: start }], {
            duration: 340, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards'
          });
          rows.forEach(function (r) { r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }); });
          morph.onfinish = function () {
            if (!open) {
              panelShown = false;
              panelEl.hidden = true;
              root.removeAttribute('data-panel');
            }
          };
        }
      }
    }

    toggleBtn.addEventListener('click', function () {
      var next = !open;
      setPanelOpen(next);
      if (typeof s.onMenuToggle === 'function') s.onMenuToggle(next);
    });

    function onDocPointerDown(ev) {
      if (open && !root.contains(ev.target)) setPanelOpen(false);
    }
    function onDocKeyDown(ev) {
      if (open && ev.key === 'Escape') {
        setPanelOpen(false);
        toggleBtn.focus();
      }
    }
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onDocKeyDown);

    evaluateCollapse();
    measure();
    syncVisualAttrs();
    renderFrame();
    wake();

    /* Intro reveal */
    var introTimer = 0;
    if (s.intro && !reduceMotion) {
      var pop = function (node, delay) {
        if (node && node.animate) {
          node.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], {
            duration: 650, delay: delay, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards'
          });
        }
      };
      pop(logoWrap, 0);
      if (collapsed) {
        pop(toggleBtn, 120);
      } else {
        var revealTarget = joined ? root : barEl;
        if (revealTarget && revealTarget.animate) {
          var rw = revealTarget.offsetWidth;
          var rh = revealTarget.offsetHeight;
          revealTarget.animate(
            [
              { clipPath: 'inset(0px ' + Math.max(0, rw - rh) + 'px 0px 0px round ' + rh / 2 + 'px)' },
              { clipPath: 'inset(0px 0px 0px 0px round ' + rh / 2 + 'px)' }
            ],
            { duration: 720, delay: 90, easing: EASE_OUT, fill: 'backwards' }
          );
        }
        slotEls.forEach(function (slot, idx) {
          if (slot.animate) {
            slot.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'translateX(0)' }], {
              duration: 520, delay: 180 + idx * 45, easing: EASE_OUT, fill: 'backwards'
            });
          }
        });
      }
    }

    if (state.waiting) {
      introTimer = global.setTimeout(function () {
        state.waiting = false;
        if (glideIndex() >= 0) {
          state.alpha = 1;
          state.sliding = true;
        }
        wake();
      }, 420);
    }

    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(function () {
        evaluateCollapse();
        measure();
        renderFrame();
        wake();
      });
      if (root.parentElement) ro.observe(root.parentElement);
      ro.observe(trackEl);
      ro.observe(measureEl);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { evaluateCollapse(); engine.refresh(); }, function () {});
    }

    return {
      el: root,
      setActiveHref: function (href) {
        activeHref = href;
        syncActiveAttributes();
        engine.refresh();
      },
      destroy: function () {
        cancelAnimationFrame(rafId);
        global.clearTimeout(introTimer);
        if (ro) ro.disconnect();
        global.removeEventListener('pointerup', engine.release);
        global.removeEventListener('pointercancel', engine.release);
        document.removeEventListener('pointerdown', onDocPointerDown);
        document.removeEventListener('keydown', onDocKeyDown);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  global.createPillNav = createPillNav;
})(window);

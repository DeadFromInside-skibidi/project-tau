/* StaggeredMenu — GSAP-driven off-canvas drawer with staggered pre-layers,
   item label reveal, numbering fade, cycling toggle text and rotating + icon.
   Exposed as createStaggeredMenu(host, props). */
(function (global) {
  'use strict';

  var DEFAULTS = {
    position: 'left',
    colors: ['#ff630f', '#1c1917'],
    items: [],
    socialItems: [],
    displaySocials: true,
    displayItemNumbering: true,
    className: '',
    kickerText: '[dfi]/oss — directory',
    logoUrl: '',
    showHeaderLogo: false,
    menuButtonColor: '#ffffff',
    openMenuButtonColor: '#0b0b0b',
    accentColor: '#ff630f',
    changeMenuColorOnOpen: true,
    isFixed: true,
    closeOnClickAway: true,
    extraActions: [],
    onMenuOpen: null,
    onMenuClose: null,
    onItemClick: null
  };

  function el(tag, className, attrs) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] !== undefined && attrs[k] !== null) node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  function createStaggeredMenu(host, props) {
    if (!host) throw new Error('createStaggeredMenu: host element is required');
    var settings = Object.assign({}, DEFAULTS, props || {});
    var gsap = global.gsap;

    var open = false;
    var busy = false;
    var openTl = null;
    var closeTween = null;
    var spinTween = null;
    var textTween = null;
    var colorTween = null;
    var lastFocus = null;

    var wrapper = el(
      'div',
      (settings.className ? settings.className + ' ' : '') +
        'staggered-menu-wrapper' +
        (settings.isFixed ? ' fixed-wrapper' : ''),
      { 'data-position': settings.position }
    );
    if (settings.accentColor) wrapper.style.setProperty('--sm-accent', settings.accentColor);

    /* Staggered pre-layers */
    var preLayersEl = el('div', 'sm-prelayers', { 'aria-hidden': 'true' });
    var rawColors = settings.colors && settings.colors.length ? settings.colors.slice(0, 4) : ['#1e1e22', '#35353c'];
    var layerColors = rawColors.slice();
    if (layerColors.length >= 3) {
      layerColors.splice(Math.floor(layerColors.length / 2), 1);
    }
    var preLayerEls = layerColors.map(function (c) {
      var layer = el('div', 'sm-prelayer');
      layer.style.background = c;
      preLayersEl.appendChild(layer);
      return layer;
    });

    /* Header + Toggle */
    var header = el('div', 'staggered-menu-header', { 'aria-label': 'Menu trigger bar' });
    if (settings.showHeaderLogo && settings.logoUrl) {
      var logoBox = el('div', 'sm-logo', { 'aria-label': 'Logo' });
      var img = el('img', 'sm-logo-img', { src: settings.logoUrl, alt: 'Logo', draggable: 'false' });
      logoBox.appendChild(img);
      header.appendChild(logoBox);
    }

    var toggleBtn = el('button', 'sm-toggle', {
      type: 'button',
      'aria-label': 'Open menu',
      'aria-expanded': 'false',
      'aria-controls': 'staggered-menu-panel'
    });

    var textWrap = el('span', 'sm-toggle-textWrap', { 'aria-hidden': 'true' });
    var textInner = el('span', 'sm-toggle-textInner');
    function setToggleLines(lines) {
      textInner.innerHTML = '';
      lines.forEach(function (label) {
        var line = el('span', 'sm-toggle-line');
        line.textContent = label;
        textInner.appendChild(line);
      });
    }
    setToggleLines(['Menu', 'Close']);
    textWrap.appendChild(textInner);

    var iconEl = el('span', 'sm-icon', { 'aria-hidden': 'true' });
    var plusH = el('span', 'sm-icon-line');
    var plusV = el('span', 'sm-icon-line sm-icon-line-v');
    iconEl.appendChild(plusH);
    iconEl.appendChild(plusV);

    toggleBtn.appendChild(textWrap);
    toggleBtn.appendChild(iconEl);
    header.appendChild(toggleBtn);

    /* Drawer panel */
    var panel = el('aside', 'staggered-menu-panel', {
      id: 'staggered-menu-panel',
      'aria-hidden': 'true',
      'aria-label': 'Site navigation'
    });
    var panelInner = el('div', 'sm-panel-inner');
    if (settings.kickerText) {
      var kicker = el('div', 'sm-panel-kicker');
      kicker.textContent = settings.kickerText;
      panelInner.appendChild(kicker);
    }

    var list = el('ul', 'sm-panel-list', { role: 'list' });
    if (settings.displayItemNumbering) list.setAttribute('data-numbering', '');

    var items = settings.items || [];
    if (items.length) {
      items.forEach(function (it, idx) {
        var li = el('li', 'sm-panel-itemWrap');
        var a = el('a', 'sm-panel-item', {
          href: it.link || '#',
          'aria-label': it.ariaLabel || it.label,
          'data-index': idx + 1,
          tabindex: '-1'
        });
        if (it.external) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
        var labelSpan = el('span', 'sm-panel-itemLabel');
        labelSpan.textContent = it.label;
        a.appendChild(labelSpan);
        a.addEventListener('click', function (ev) {
          if (typeof settings.onItemClick === 'function') settings.onItemClick(it, idx, ev);
          if (typeof it.onClick === 'function') it.onClick(ev);
          closeMenu();
        });
        li.appendChild(a);
        list.appendChild(li);
      });
    } else {
      var emptyLi = el('li', 'sm-panel-itemWrap', { 'aria-hidden': 'true' });
      var emptySpan = el('span', 'sm-panel-item');
      var emptyLabel = el('span', 'sm-panel-itemLabel');
      emptyLabel.textContent = 'No items';
      emptySpan.appendChild(emptyLabel);
      emptyLi.appendChild(emptySpan);
      list.appendChild(emptyLi);
    }
    panelInner.appendChild(list);

    var extraActions = settings.extraActions || [];
    if (extraActions.length) {
      var actionsRow = el('div', 'sm-panel-actions');
      extraActions.forEach(function (act) {
        var node = act.href
          ? el('a', 'sm-panel-cta' + (act.accent ? ' is-accent' : ''), { href: act.href, tabindex: '-1' })
          : el('button', 'sm-panel-cta' + (act.accent ? ' is-accent' : ''), { type: 'button', tabindex: '-1' });
        node.textContent = act.label;
        if (act.external && act.href) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
        node.addEventListener('click', function (ev) {
          if (typeof act.onClick === 'function') act.onClick(ev);
          closeMenu();
        });
        actionsRow.appendChild(node);
      });
      panelInner.appendChild(actionsRow);
    }

    if (settings.displaySocials && settings.socialItems && settings.socialItems.length) {
      var socialsWrap = el('div', 'sm-socials', { 'aria-label': 'Social links' });
      var socialsTitle = el('h3', 'sm-socials-title');
      socialsTitle.textContent = 'Socials';
      var socialsList = el('ul', 'sm-socials-list', { role: 'list' });
      settings.socialItems.forEach(function (s) {
        var sli = el('li', 'sm-socials-item');
        var sa = el('a', 'sm-socials-link', {
          href: s.link,
          tabindex: '-1'
        });
        if (!String(s.link || '').startsWith('mailto:')) {
          sa.setAttribute('target', '_blank');
          sa.setAttribute('rel', 'noopener noreferrer');
        }
        sa.textContent = s.label;
        sli.appendChild(sa);
        socialsList.appendChild(sli);
      });
      socialsWrap.appendChild(socialsTitle);
      socialsWrap.appendChild(socialsList);
      panelInner.appendChild(socialsWrap);
    }

    panel.appendChild(panelInner);
    wrapper.appendChild(preLayersEl);
    wrapper.appendChild(header);
    wrapper.appendChild(panel);
    host.appendChild(wrapper);

    function offscreenPercent() {
      return settings.position === 'left' ? -100 : 100;
    }

    function initGsapState() {
      var off = offscreenPercent();
      if (gsap) {
        gsap.set([panel].concat(preLayerEls), { xPercent: off, opacity: 1 });
        gsap.set(preLayersEl, { xPercent: 0, opacity: 1 });
        gsap.set(plusH, { transformOrigin: '50% 50%', rotate: 0 });
        gsap.set(plusV, { transformOrigin: '50% 50%', rotate: 90 });
        gsap.set(iconEl, { rotate: 0, transformOrigin: '50% 50%' });
        gsap.set(textInner, { yPercent: 0 });
        gsap.set(toggleBtn, { color: settings.menuButtonColor });
      } else {
        panel.style.transform = 'translateX(' + off + '%)';
        panel.style.opacity = '1';
        preLayersEl.style.opacity = '1';
        preLayerEls.forEach(function (l) { l.style.transform = 'translateX(' + off + '%)'; });
        plusV.style.transform = 'translate(-50%, -50%) rotate(90deg)';
        toggleBtn.style.color = settings.menuButtonColor;
      }
    }
    initGsapState();

    function setPanelFocusability(isOpen) {
      var focusables = panel.querySelectorAll('a, button');
      focusables.forEach(function (node) {
        if (isOpen) node.removeAttribute('tabindex');
        else node.setAttribute('tabindex', '-1');
      });
    }

    function animateIcon(opening) {
      if (!gsap) {
        iconEl.style.transform = opening ? 'rotate(225deg)' : 'rotate(0deg)';
        return;
      }
      if (spinTween) spinTween.kill();
      spinTween = gsap.to(iconEl, {
        rotate: opening ? 225 : 0,
        duration: opening ? 0.8 : 0.35,
        ease: opening ? 'power4.out' : 'power3.inOut',
        overwrite: 'auto'
      });
    }

    function animateColor(opening) {
      var targetColor = settings.changeMenuColorOnOpen
        ? (opening ? settings.openMenuButtonColor : settings.menuButtonColor)
        : settings.menuButtonColor;
      if (!gsap) {
        toggleBtn.style.color = targetColor;
        return;
      }
      if (colorTween) colorTween.kill();
      colorTween = gsap.to(toggleBtn, {
        color: targetColor,
        delay: opening ? 0.18 : 0.08,
        duration: 0.3,
        ease: 'power2.out'
      });
    }

    function animateText(opening) {
      var currentLabel = opening ? 'Menu' : 'Close';
      var targetLabel = opening ? 'Close' : 'Menu';
      if (!gsap) {
        setToggleLines([targetLabel]);
        return;
      }
      if (textTween) textTween.kill();
      var seq = [currentLabel];
      var last = currentLabel;
      for (var i = 0; i < 3; i++) {
        last = last === 'Menu' ? 'Close' : 'Menu';
        seq.push(last);
      }
      if (last !== targetLabel) seq.push(targetLabel);
      seq.push(targetLabel);
      setToggleLines(seq);
      gsap.set(textInner, { yPercent: 0 });
      var lineCount = seq.length;
      var finalShift = ((lineCount - 1) / lineCount) * 100;
      textTween = gsap.to(textInner, {
        yPercent: -finalShift,
        duration: 0.5 + lineCount * 0.07,
        ease: 'power4.out'
      });
    }

    function playOpen() {
      if (busy) return;
      if (!gsap) {
        panel.style.transform = 'translateX(0%)';
        preLayerEls.forEach(function (l) { l.style.transform = 'translateX(0%)'; });
        return;
      }
      busy = true;
      if (openTl) openTl.kill();
      if (closeTween) {
        closeTween.kill();
        closeTween = null;
      }

      var itemEls = Array.from(panel.querySelectorAll('.sm-panel-itemLabel'));
      var numberEls = Array.from(panel.querySelectorAll('.sm-panel-list[data-numbering] .sm-panel-item'));
      var socialTitle = panel.querySelector('.sm-socials-title');
      var socialLinks = Array.from(panel.querySelectorAll('.sm-socials-link'));
      var off = offscreenPercent();

      if (itemEls.length) gsap.set(itemEls, { yPercent: 140, rotate: 10 });
      if (numberEls.length) gsap.set(numberEls, { '--sm-num-opacity': 0 });
      if (socialTitle) gsap.set(socialTitle, { opacity: 0 });
      if (socialLinks.length) gsap.set(socialLinks, { y: 25, opacity: 0 });

      var tl = gsap.timeline({
        paused: true,
        onComplete: function () {
          busy = false;
        }
      });

      preLayerEls.forEach(function (layer, i) {
        tl.fromTo(layer, { xPercent: off }, { xPercent: 0, duration: 0.5, ease: 'power4.out' }, i * 0.07);
      });

      var lastTime = preLayerEls.length ? (preLayerEls.length - 1) * 0.07 : 0;
      var panelInsertTime = lastTime + (preLayerEls.length ? 0.08 : 0);
      var panelDuration = 0.65;

      tl.fromTo(
        panel,
        { xPercent: off },
        { xPercent: 0, duration: panelDuration, ease: 'power4.out' },
        panelInsertTime
      );

      if (itemEls.length) {
        var itemsStart = panelInsertTime + panelDuration * 0.15;
        tl.to(
          itemEls,
          {
            yPercent: 0,
            rotate: 0,
            duration: 0.95,
            ease: 'power4.out',
            stagger: { each: 0.09, from: 'start' }
          },
          itemsStart
        );
        if (numberEls.length) {
          tl.to(
            numberEls,
            {
              duration: 0.6,
              ease: 'power2.out',
              '--sm-num-opacity': 1,
              stagger: { each: 0.07, from: 'start' }
            },
            itemsStart + 0.1
          );
        }
      }

      if (socialTitle || socialLinks.length) {
        var socialsStart = panelInsertTime + panelDuration * 0.4;
        if (socialTitle) {
          tl.to(socialTitle, { opacity: 1, duration: 0.5, ease: 'power2.out' }, socialsStart);
        }
        if (socialLinks.length) {
          tl.to(
            socialLinks,
            {
              y: 0,
              opacity: 1,
              duration: 0.55,
              ease: 'power3.out',
              stagger: { each: 0.07, from: 'start' },
              onComplete: function () {
                gsap.set(socialLinks, { clearProps: 'opacity' });
              }
            },
            socialsStart + 0.04
          );
        }
      }

      openTl = tl;
      tl.play(0);
    }

    function playClose() {
      if (!gsap) {
        var off = offscreenPercent();
        panel.style.transform = 'translateX(' + off + '%)';
        preLayerEls.forEach(function (l) { l.style.transform = 'translateX(' + off + '%)'; });
        busy = false;
        return;
      }
      if (openTl) {
        openTl.kill();
        openTl = null;
      }
      if (closeTween) closeTween.kill();
      var off = offscreenPercent();
      var all = preLayerEls.concat([panel]);
      closeTween = gsap.to(all, {
        xPercent: off,
        duration: 0.32,
        ease: 'power3.in',
        overwrite: 'auto',
        onComplete: function () {
          var itemEls = Array.from(panel.querySelectorAll('.sm-panel-itemLabel'));
          if (itemEls.length) gsap.set(itemEls, { yPercent: 140, rotate: 10 });
          var numberEls = Array.from(panel.querySelectorAll('.sm-panel-list[data-numbering] .sm-panel-item'));
          if (numberEls.length) gsap.set(numberEls, { '--sm-num-opacity': 0 });
          var socialTitle = panel.querySelector('.sm-socials-title');
          var socialLinks = Array.from(panel.querySelectorAll('.sm-socials-link'));
          if (socialTitle) gsap.set(socialTitle, { opacity: 0 });
          if (socialLinks.length) gsap.set(socialLinks, { y: 25, opacity: 0 });
          busy = false;
        }
      });
    }

    function openMenu() {
      if (open) return;
      lastFocus = document.activeElement;
      open = true;
      wrapper.setAttribute('data-open', '');
      panel.setAttribute('aria-hidden', 'false');
      toggleBtn.setAttribute('aria-expanded', 'true');
      toggleBtn.setAttribute('aria-label', 'Close menu');
      setPanelFocusability(true);
      if (typeof settings.onMenuOpen === 'function') settings.onMenuOpen();
      playOpen();
      animateIcon(true);
      animateColor(true);
      animateText(true);
    }

    function closeMenu() {
      if (!open) return;
      open = false;
      wrapper.removeAttribute('data-open');
      panel.setAttribute('aria-hidden', 'true');
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.setAttribute('aria-label', 'Open menu');
      setPanelFocusability(false);
      if (typeof settings.onMenuClose === 'function') settings.onMenuClose();
      playClose();
      animateIcon(false);
      animateColor(false);
      animateText(false);
      if (lastFocus && typeof lastFocus.focus === 'function' && wrapper.contains(lastFocus)) {
        lastFocus.focus({ preventScroll: true });
      }
    }

    function toggleMenu() {
      if (open) closeMenu();
      else openMenu();
    }

    function onDocMouseDown(ev) {
      if (!settings.closeOnClickAway || !open) return;
      if (!panel.contains(ev.target) && !toggleBtn.contains(ev.target)) closeMenu();
    }

    function onDocKeyDown(ev) {
      if (ev.key === 'Escape' && open) {
        closeMenu();
        toggleBtn.focus({ preventScroll: true });
      }
    }

    toggleBtn.addEventListener('click', toggleMenu);
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onDocKeyDown);

    return {
      el: wrapper,
      open: openMenu,
      close: closeMenu,
      toggle: toggleMenu,
      isOpen: function () { return open; },
      destroy: function () {
        if (openTl) openTl.kill();
        if (closeTween) closeTween.kill();
        if (spinTween) spinTween.kill();
        if (textTween) textTween.kill();
        if (colorTween) colorTween.kill();
        toggleBtn.removeEventListener('click', toggleMenu);
        document.removeEventListener('mousedown', onDocMouseDown);
        document.removeEventListener('keydown', onDocKeyDown);
        if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      }
    };
  }

  global.createStaggeredMenu = createStaggeredMenu;
})(window);

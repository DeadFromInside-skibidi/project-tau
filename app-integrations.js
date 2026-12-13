/* DeadFromInside — Integration layer wiring StaggeredMenu, PillNav, Stepper (Email + Google Auth),
   and PulseHeart (Firestore-backed auth-gated Star on GitHub with immediate UI + serialized backend sync). */
(function (global) {
  'use strict';

  var PROFILE_STORAGE_KEY = 'dfi_user_profile';
  var SKIP_SESSION_KEY = 'dfi_auth_skipped';
  var PAINT_SESSION_KEY = 'dfi_stars_paint_v1';

  var GOOGLE_ICON_SVG =
    '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.05 3.02l3.31 2.57c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.41-.19-2.09H12z"/>' +
    '<path fill="#34A853" d="M12 22c2.7 0 4.96-.89 6.62-2.41l-3.31-2.57c-.92.62-2.1.99-3.31.99-2.54 0-4.7-1.72-5.47-4.03H3.11v2.64C4.76 19.9 8.12 22 12 22z"/>' +
    '<path fill="#4A90E2" d="M6.53 13.98A5.99 5.99 0 0 1 6.21 12c0-.69.12-1.36.32-1.98V7.38H3.11A9.97 9.97 0 0 0 2 12c0 1.61.39 3.13 1.11 4.62l3.42-2.64z"/>' +
    '<path fill="#FBBC05" d="M12 5.99c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.69 2 12 2 8.12 2 4.76 4.1 3.11 7.38l3.42 2.64C7.3 7.71 9.46 5.99 12 5.99z"/>' +
    '</svg>';

  function loadUserProfile() {
    try {
      return JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || 'null');
    } catch (_e) {
      return null;
    }
  }

  function saveUserProfile(profile) {
    try {
      if (profile) localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      else localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch (_e) {}
  }

  function detectDefaultOS() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var plat = (navigator.platform || '').toLowerCase();
    if (plat.indexOf('mac') >= 0 || ua.indexOf('mac os') >= 0) return 'macOS';
    if (plat.indexOf('linux') >= 0 || ua.indexOf('linux') >= 0) return 'Linux';
    return 'Windows';
  }

  function init() {
    var gsapReady = typeof global.gsap !== 'undefined';

    try { localStorage.removeItem('dfi_stars_v1'); } catch (_e) {}

    var toastEl = document.getElementById('dfi-toast');
    var toastTimer = 0;
    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('is-on');
      global.clearTimeout(toastTimer);
      toastTimer = global.setTimeout(function () {
        toastEl.classList.remove('is-on');
      }, 3200);
    }

    /* ---------- 1. Backend-Synced Auth-Gated PulseHeart (Star on GitHub) ---------- */
    var serverCounts = {};     // latest Firestore counts snapshot
    var starCounts = {};       // UI counts (optimistic while syncing, otherwise serverCounts)
    var knownStarDocs = {};    // slug -> boolean (exists in Firestore stars collection)
    var userStarred = {};      // slug -> boolean for active user UI
    var serverStarred = {};    // slug -> boolean confirmed by Firestore
    var desiredStar = {};      // slug -> boolean target during rapid clicking
    var starSyncRunning = {};  // slug -> boolean
    var starRegistry = {};     // slug -> PulseHeart[]
    var allSlugs = ['deadfrominside-org'];

    /* Fast initial paint from last server-confirmed sessionStorage snapshot (immediately reconciled by Firestore) */
    var storedProf = loadUserProfile();
    try {
      var paint = JSON.parse(sessionStorage.getItem(PAINT_SESSION_KEY) || 'null');
      if (paint && paint.counts) {
        Object.keys(paint.counts).forEach(function (k) {
          if (typeof paint.counts[k] === 'number' && paint.counts[k] >= 0) {
            starCounts[k] = paint.counts[k];
            serverCounts[k] = paint.counts[k];
          }
        });
      }
      if (paint && paint.existsMap) {
        knownStarDocs = Object.assign({}, paint.existsMap);
      }
      if (paint && storedProf && storedProf.uid && paint.uid === storedProf.uid && paint.starred) {
        Object.keys(paint.starred).forEach(function (k) {
          userStarred[k] = !!paint.starred[k];
          serverStarred[k] = !!paint.starred[k];
        });
      }
    } catch (_e) {}

    function saveStarPaint() {
      try {
        var curUser = global.DFI_FIREBASE && global.DFI_FIREBASE.getCurrentUser();
        sessionStorage.setItem(PAINT_SESSION_KEY, JSON.stringify({
          uid: curUser ? curUser.uid : null,
          counts: starCounts,
          existsMap: knownStarDocs,
          starred: curUser ? userStarred : {}
        }));
      } catch (_e) {}
    }

    function isEffectivelySignedIn() {
      return !!(global.DFI_FIREBASE && global.DFI_FIREBASE.isSignedIn());
    }

    function syncStarUI(slug) {
      var count = typeof starCounts[slug] === 'number' ? starCounts[slug] : 0;
      var signedIn = isEffectivelySignedIn() || (!!loadUserProfile() && !!userStarred[slug] && !authSettled);
      var liked = !!signedIn && !!userStarred[slug];
      (starRegistry[slug] || []).forEach(function (inst) {
        inst.setState(liked, count);
      });
    }

    function syncAllStarsUI() {
      allSlugs.forEach(syncStarUI);
    }

    var authSettled = false;

    async function flushStarSync(slug) {
      if (starSyncRunning[slug]) return;
      starSyncRunning[slug] = true;

      try {
        while (desiredStar[slug] !== undefined && desiredStar[slug] !== !!serverStarred[slug]) {
          var target = !!desiredStar[slug];
          var res = await global.DFI_FIREBASE.setStarState(slug, target, !!knownStarDocs[slug]);
          if (res && res.ok) {
            serverStarred[slug] = res.liked;
            knownStarDocs[slug] = true;
            if (typeof res.count === 'number') {
              serverCounts[slug] = res.count;
            } else {
              var base = typeof serverCounts[slug] === 'number' ? serverCounts[slug] : 0;
              serverCounts[slug] = Math.max(0, base + (res.liked ? 1 : -1));
            }
          } else {
            /* Roll back optimistic UI to confirmed server state on error */
            delete desiredStar[slug];
            userStarred[slug] = !!serverStarred[slug];
            starCounts[slug] = typeof serverCounts[slug] === 'number' ? serverCounts[slug] : 0;
            syncStarUI(slug);
            saveStarPaint();
            showToast((res && res.message) || 'Could not save star to Firebase.');
            break;
          }
        }
      } finally {
        delete starSyncRunning[slug];
        delete desiredStar[slug];
        userStarred[slug] = !!serverStarred[slug];
        if (typeof serverCounts[slug] === 'number') {
          starCounts[slug] = serverCounts[slug];
        }
        syncStarUI(slug);
        saveStarPaint();
      }
    }

    /* Warn only if user closes/reloads mid-flight during the ~150ms commit window */
    global.addEventListener('beforeunload', function (ev) {
      var busy = Object.keys(starSyncRunning).some(function (k) { return !!starSyncRunning[k]; });
      if (busy) {
        ev.preventDefault();
        ev.returnValue = '';
      }
    });

    function registerStar(slug, host, opts) {
      if (!host || typeof global.createPulseHeart !== 'function') return null;
      if (allSlugs.indexOf(slug) < 0) allSlugs.push(slug);

      var initialLiked = !!(storedProf && storedProf.uid && userStarred[slug]);
      var initialCount = typeof starCounts[slug] === 'number' ? starCounts[slug] : 0;

      var inst = global.createPulseHeart(host, Object.assign({
        count: initialCount,
        defaultLiked: initialLiked,
        icon: 'star',
        idleOutline: true,
        likedColor: '#eab308',
        idleColor: '#8b8b93',
        pillColor: '#232326',
        textColor: '#f5f5f5',
        duration: 560,
        dotSize: 0.3,
        overshoot: 1.7,
        beat: 3,
        rollDuration: 350,
        onBeforeToggle: function () {
          if (!global.DFI_FIREBASE || !global.DFI_FIREBASE.isSignedIn()) {
            showToast('Sign in required — continue with Google or email to star.');
            openAuthOverlay();
            return false;
          }
          return true;
        },
        onChange: function (nextLiked, nextCount) {
          userStarred[slug] = nextLiked;
          starCounts[slug] = nextCount;
          desiredStar[slug] = nextLiked;

          (starRegistry[slug] || []).forEach(function (peer) {
            if (peer !== inst) peer.setState(nextLiked, nextCount);
          });

          saveStarPaint();
          flushStarSync(slug);
        }
      }, opts || {}));

      if (!starRegistry[slug]) starRegistry[slug] = [];
      starRegistry[slug].push(inst);
      return inst;
    }

    var heroStarHost = document.getElementById('hero-star-host');
    registerStar('deadfrominside-org', heroStarHost, {
      size: 20,
      corner: 32,
      displayLabel: 'Star on GitHub',
      label: 'Star DeadFromInside on GitHub',
      pillColor: '#1b1a1f'
    });

    document.querySelectorAll('.project-row').forEach(function (row) {
      var slug = row.getAttribute('data-project');
      var anchor = row.querySelector('.p-star');
      if (!slug || !anchor) return;
      var wrap = document.createElement('div');
      wrap.className = 'p-star-wrap';
      anchor.parentNode.replaceChild(wrap, anchor);
      registerStar(slug, wrap, {
        size: 16,
        corner: 999,
        displayLabel: 'Star',
        label: 'Star ' + slug + ' on GitHub',
        pillColor: '#161618'
      });
    });

    document.querySelectorAll('.case-star-host').forEach(function (slot) {
      var slug = slot.getAttribute('data-star-slug');
      if (!slug) return;
      registerStar(slug, slot, {
        size: 18,
        corner: 32,
        displayLabel: 'Star on GitHub',
        label: 'Star ' + slug + ' on GitHub',
        pillColor: '#1c1b20'
      });
    });

    /* ---------- 2. PillNav at the top ---------- */
    var pillNav = null;
    var pillRoot = document.getElementById('pill-nav-root');
    var dfiLogoSvg =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">' +
      '<rect x="2" y="2" width="20" height="20" rx="5" fill="#0b0b0b" stroke="#ff630f" stroke-width="1.6"/>' +
      '<rect x="7" y="7" width="10" height="10" rx="2" fill="#ff630f"/>' +
      '</svg>';

    if (pillRoot && typeof global.createPillNav === 'function') {
      pillNav = global.createPillNav(pillRoot, {
        logoHtml: dfiLogoSvg,
        logoAlt: 'DeadFromInside — back to top',
        logoHref: '#top',
        items: [
          { label: 'Home', href: '#top' },
          { label: 'Work', href: '#work' },
          { label: 'About', href: '#about' },
          { label: 'Workshop', href: '#workshop' },
          { label: 'Contact', href: '#contact' }
        ],
        activeHref: '#top',
        size: 'sm',
        layout: 'split',
        itemStyle: 'pill',
        hoverEffect: 'fill',
        indicator: 'dot',
        surface: 'glass',
        highlightColor: '#ff630f',
        highlightTextColor: '#000000',
        collapse: 'auto',
        onItemClick: function (item) {
          if (item && item.href && item.href.charAt(0) === '#') {
            pillNav.setActiveHref(item.href);
          }
        }
      });

      var sectionMap = [
        { selector: '.hero', href: '#top' },
        { selector: '#work', href: '#work' },
        { selector: '#about', href: '#about' },
        { selector: '#workshop', href: '#workshop' },
        { selector: '#contact', href: '#contact' }
      ];
      if ('IntersectionObserver' in global) {
        var spy = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              var match = sectionMap.find(function (s) {
                return entry.target.matches(s.selector);
              });
              if (match && pillNav) pillNav.setActiveHref(match.href);
            }
          });
        }, { rootMargin: '-35% 0px -55% 0px', threshold: 0 });
        sectionMap.forEach(function (s) {
          var el = document.querySelector(s.selector);
          if (el) spy.observe(el);
        });
      }
    }

    /* ---------- 3. Optional Sign-In Stepper Overlay (Email + Continue with Google) ---------- */
    var authOverlay = document.getElementById('auth-overlay');
    var stepperHost = document.getElementById('auth-stepper-host');
    var authTriggerBtn = document.getElementById('auth-trigger-btn');
    var authTriggerLabel = document.getElementById('auth-trigger-label');
    var authCloseX = document.getElementById('auth-close-x');
    var fbBadge = document.getElementById('auth-fb-badge');
    var fbBadgeTxt = document.getElementById('auth-fb-badge-txt');

    var fbConfigured = !!(global.DFI_FIREBASE && global.DFI_FIREBASE.isConfigured());
    if (fbBadge && fbBadgeTxt) {
      if (fbConfigured) {
        fbBadge.classList.add('is-live');
        fbBadgeTxt.textContent = 'Firebase connected';
      } else {
        fbBadgeTxt.textContent = 'Firebase config pending';
      }
    }

    function syncAuthTrigger() {
      var prof = loadUserProfile();
      var realSignedIn = !!(global.DFI_FIREBASE && global.DFI_FIREBASE.isSignedIn());
      if (!authTriggerBtn || !authTriggerLabel) return;
      if ((realSignedIn || !authSettled) && prof && (prof.name || prof.email)) {
        authTriggerBtn.classList.add('is-signed');
        authTriggerLabel.textContent = prof.name || prof.email.split('@')[0];
        authTriggerBtn.setAttribute('aria-label', 'Account: ' + (prof.email || prof.name));
      } else {
        authTriggerBtn.classList.remove('is-signed');
        authTriggerLabel.textContent = 'Sign in';
        authTriggerBtn.setAttribute('aria-label', 'Open optional sign in');
      }
    }
    syncAuthTrigger();

    var stepperInstance = null;
    var formState = {
      mode: 'signup',
      email: '',
      password: '',
      name: '',
      github: '',
      os: detectDefaultOS(),
      interests: ['Packaging', 'Systems']
    };

    function closeAuthOverlay(markSkipped) {
      if (!authOverlay) return;
      authOverlay.hidden = true;
      document.documentElement.classList.remove('modal-open');
      if (markSkipped) {
        try { sessionStorage.setItem(SKIP_SESSION_KEY, '1'); } catch (_e) {}
      }
    }

    function buildStepperModal() {
      if (!stepperHost || typeof global.createStepper !== 'function') return;
      stepperHost.innerHTML = '';
      if (stepperInstance) {
        stepperInstance.destroy();
        stepperInstance = null;
      }

      var realUser = global.DFI_FIREBASE && global.DFI_FIREBASE.getCurrentUser();
      var existingUser = realUser ? (loadUserProfile() || {
        uid: realUser.uid,
        name: realUser.displayName || '',
        email: realUser.email || '',
        os: detectDefaultOS(),
        storedInFirebase: true
      }) : null;

      if (existingUser) {
        var card = document.createElement('div');
        card.className = 'stepper stepper--framed';
        card.style.cssText =
          '--stepper-frame:rgba(20,19,24,.92);--stepper-frame-edge:rgba(255,255,255,.1);--stepper-frame-highlight:rgba(255,255,255,.08);--stepper-frame-shadow:0 26px 60px -18px rgba(0,0,0,.88);--stepper-radius:24px;--stepper-width:500px;padding:22px;';
        card.innerHTML =
          '<div class="auth-done-box">' +
            '<p class="kicker" style="margin-bottom:8px;color:#ff630f">Developer Pass Active</p>' +
            '<h3>Signed in as ' + escapeHtml(existingUser.name || existingUser.email) + '</h3>' +
            '<p>Email: <strong style="color:#fff">' + escapeHtml(existingUser.email || '—') + '</strong><br>' +
            'Environment: <strong style="color:#fff">' + escapeHtml(existingUser.os || 'Windows') + '</strong> · ' +
            'Synced with Firebase</p>' +
            '<div class="auth-done-actions">' +
              '<button type="button" class="btn btn-sm" id="auth-continue-btn">Back to library</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="auth-signout-btn">Sign out</button>' +
            '</div>' +
          '</div><span class="stepper__rim" aria-hidden="true"></span>';
        stepperHost.appendChild(card);
        card.querySelector('#auth-continue-btn').addEventListener('click', function () {
          closeAuthOverlay(false);
        });
        card.querySelector('#auth-signout-btn').addEventListener('click', async function () {
          if (global.DFI_FIREBASE) {
            try { await global.DFI_FIREBASE.signOut(); } catch (_e) {}
          }
          userStarred = {};
          serverStarred = {};
          desiredStar = {};
          saveUserProfile(null);
          saveStarPaint();
          syncAuthTrigger();
          syncAllStarsUI();
          buildStepperModal();
        });
        return;
      }

      /* Step 1: Welcome + Continue with Google + Mode tabs */
      var step1El = document.createElement('div');
      step1El.innerHTML =
        '<h3 class="auth-step-title">Welcome to DeadFromInside.</h3>' +
        '<p class="auth-step-desc">Sign in to star tools and sync your developer pass with Firebase — or skip straight to the library.</p>' +
        '<button type="button" class="auth-google-btn" id="auth-google-s1">' +
          GOOGLE_ICON_SVG + '<span>Continue with Google</span>' +
        '</button>' +
        '<div class="auth-divider"><span>or continue with email</span></div>' +
        '<div class="auth-tabs" role="group" aria-label="Account mode">' +
          '<button type="button" class="auth-tab" data-mode="signup" aria-pressed="true">Create account</button>' +
          '<button type="button" class="auth-tab" data-mode="signin" aria-pressed="false">Sign in</button>' +
        '</div>' +
        '<div class="auth-err" id="auth-s1-err" hidden></div>';

      /* Step 2: Account credentials + Continue with Google */
      var step2El = document.createElement('div');
      step2El.innerHTML =
        '<h3 class="auth-step-title" id="auth-s2-title">Create your account</h3>' +
        '<p class="auth-step-desc">Use Google or an email address and password.</p>' +
        '<button type="button" class="auth-google-btn" id="auth-google-s2">' +
          GOOGLE_ICON_SVG + '<span>Continue with Google</span>' +
        '</button>' +
        '<div class="auth-divider"><span>or</span></div>' +
        '<div class="auth-field" id="auth-name-wrap">' +
          '<label for="auth-name-in">Display name</label>' +
          '<input id="auth-name-in" type="text" placeholder="Ada Lovelace" autocomplete="name">' +
        '</div>' +
        '<div class="auth-field">' +
          '<label for="auth-email-in">Email address</label>' +
          '<input id="auth-email-in" type="email" placeholder="you@example.com" autocomplete="email">' +
        '</div>' +
        '<div class="auth-field">' +
          '<label for="auth-pass-in">Password</label>' +
          '<input id="auth-pass-in" type="password" placeholder="At least 6 characters" autocomplete="current-password">' +
        '</div>' +
        '<div class="auth-err" id="auth-s2-err" hidden></div>';

      /* Step 3: Profile & interests */
      var step3El = document.createElement('div');
      step3El.innerHTML =
        '<h3 class="auth-step-title">Your build environment</h3>' +
        '<p class="auth-step-desc">Optional preferences stored with your developer profile.</p>' +
        '<div class="auth-field">' +
          '<label for="auth-gh-in">GitHub handle (optional)</label>' +
          '<input id="auth-gh-in" type="text" placeholder="@username">' +
        '</div>' +
        '<div class="auth-field">' +
          '<label>Primary OS</label>' +
          '<div class="auth-chips" id="auth-os-chips">' +
            '<button type="button" class="auth-chip" data-os="Windows" aria-pressed="' + (formState.os === 'Windows') + '">Windows</button>' +
            '<button type="button" class="auth-chip" data-os="macOS" aria-pressed="' + (formState.os === 'macOS') + '">macOS</button>' +
            '<button type="button" class="auth-chip" data-os="Linux" aria-pressed="' + (formState.os === 'Linux') + '">Linux</button>' +
          '</div>' +
        '</div>' +
        '<div class="auth-field" style="margin-bottom:0">' +
          '<label>Tool categories</label>' +
          '<div class="auth-chips" id="auth-int-chips">' +
            '<button type="button" class="auth-chip" data-int="Packaging" aria-pressed="true">Packaging</button>' +
            '<button type="button" class="auth-chip" data-int="Systems" aria-pressed="true">Systems</button>' +
            '<button type="button" class="auth-chip" data-int="Firmware" aria-pressed="false">Firmware</button>' +
            '<button type="button" class="auth-chip" data-int="Mobile" aria-pressed="false">Mobile</button>' +
            '<button type="button" class="auth-chip" data-int="Containers" aria-pressed="false">Containers</button>' +
          '</div>' +
        '</div>';

      /* Step 4: Review & save */
      var step4El = document.createElement('div');
      step4El.innerHTML =
        '<h3 class="auth-step-title">Looking good</h3>' +
        '<p class="auth-step-desc">Review your details before saving.</p>' +
        '<div class="auth-review" id="auth-review-box"></div>' +
        '<div class="auth-err" id="auth-s4-err" hidden></div>';

      var completedEl = document.createElement('div');
      completedEl.className = 'auth-done-box';
      completedEl.innerHTML =
        '<h3>You\'re in.</h3>' +
        '<p id="auth-done-msg">Your profile has been saved to Firebase.</p>' +
        '<div class="auth-done-actions">' +
          '<button type="button" class="btn btn-sm" id="auth-finish-enter">Enter DeadFromInside →</button>' +
        '</div>';
      completedEl.querySelector('#auth-finish-enter').addEventListener('click', function () {
        closeAuthOverlay(false);
      });

      function handleGoogleClick(btn, errEl) {
        if (!global.DFI_FIREBASE || btn.disabled) return;
        if (errEl) errEl.hidden = true;
        var span = btn.querySelector('span');
        var origText = span ? span.textContent : 'Continue with Google';
        btn.disabled = true;
        if (span) span.textContent = 'Connecting to Google...';

        global.DFI_FIREBASE.signInWithGoogle({
          os: formState.os,
          interests: formState.interests
        }).then(function (res) {
          btn.disabled = false;
          if (span) span.textContent = origText;
          if (res && res.ok) {
            saveUserProfile(Object.assign({ storedInFirebase: true }, res.user));
            syncAuthTrigger();
            hydrateUserStars();
            completedEl.querySelector('#auth-done-msg').textContent =
              'Signed in with Google and saved to Firebase (' + (res.user.email || res.user.name) + ').';
            stepperInstance.go(5);
          } else {
            if (errEl) {
              errEl.textContent = (res && res.message) || 'Google sign-in failed.';
              errEl.hidden = false;
            }
          }
        });
      }

      step1El.querySelector('#auth-google-s1').addEventListener('click', function () {
        handleGoogleClick(this, step1El.querySelector('#auth-s1-err'));
      });
      step2El.querySelector('#auth-google-s2').addEventListener('click', function () {
        handleGoogleClick(this, step2El.querySelector('#auth-s2-err'));
      });

      step1El.querySelectorAll('.auth-tab').forEach(function (btn) {
        btn.addEventListener('click', function () {
          formState.mode = btn.getAttribute('data-mode');
          step1El.querySelectorAll('.auth-tab').forEach(function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          var isUp = formState.mode === 'signup';
          step2El.querySelector('#auth-name-wrap').hidden = !isUp;
          step2El.querySelector('#auth-s2-title').textContent = isUp ? 'Create your account' : 'Sign in';
        });
      });

      step3El.querySelectorAll('[data-os]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          formState.os = btn.getAttribute('data-os');
          step3El.querySelectorAll('[data-os]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
        });
      });

      step3El.querySelectorAll('[data-int]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = btn.getAttribute('data-int');
          var idx = formState.interests.indexOf(key);
          if (idx >= 0) formState.interests.splice(idx, 1);
          else formState.interests.push(key);
          btn.setAttribute('aria-pressed', String(idx < 0));
        });
      });

      function refreshReview() {
        var box = step4El.querySelector('#auth-review-box');
        if (!box) return;
        var rows = [
          ['Action', formState.mode === 'signup' ? 'Sign up' : 'Sign in'],
          ['Email', formState.email || '—']
        ];
        if (formState.mode === 'signup') rows.push(['Name', formState.name || '—']);
        if (formState.github) rows.push(['GitHub', formState.github]);
        rows.push(['OS', formState.os]);
        if (formState.interests.length) rows.push(['Focus', formState.interests.join(', ')]);
        box.innerHTML = rows.map(function (r) {
          return '<div class="auth-review-row"><span>' + escapeHtml(r[0]) + '</span><strong>' + escapeHtml(r[1]) + '</strong></div>';
        }).join('');
      }

      stepperInstance = global.createStepper(stepperHost, {
        initialStep: 1,
        indicator: 'numbers',
        transition: 'slide',
        theme: 'dark',
        accentColor: '#ff630f',
        frame: true,
        radius: 24,
        width: 500,
        backButtonText: 'Back',
        nextButtonText: 'Continue',
        completeButtonText: 'Complete',
        skipButtonText: 'Skip for now',
        completedContent: completedEl,
        steps: [
          { title: 'Welcome', el: step1El },
          { title: 'Account', el: step2El },
          { title: 'Profile', el: step3El },
          { title: 'Confirm', el: step4El }
        ],
        onSkip: function () {
          closeAuthOverlay(true);
        },
        onStepChange: function (nextStep) {
          if (nextStep === 4) refreshReview();
        },
        onBeforeStepChange: function (cur, next) {
          if (next < cur) return true;

          if (cur === 2) {
            var nameIn = step2El.querySelector('#auth-name-in');
            var emailIn = step2El.querySelector('#auth-email-in');
            var passIn = step2El.querySelector('#auth-pass-in');
            var errEl = step2El.querySelector('#auth-s2-err');

            formState.name = nameIn ? nameIn.value.trim() : '';
            formState.email = emailIn ? emailIn.value.trim() : '';
            formState.password = passIn ? passIn.value : '';

            if (formState.mode === 'signup' && !formState.name) {
              errEl.textContent = 'Please enter a display name (or click Skip for now).';
              errEl.hidden = false;
              return false;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.email)) {
              errEl.textContent = 'Please enter a valid email address.';
              errEl.hidden = false;
              return false;
            }
            if (formState.password.length < 6) {
              errEl.textContent = 'Password must be at least 6 characters.';
              errEl.hidden = false;
              return false;
            }
            errEl.hidden = true;
            return true;
          }

          if (cur === 3) {
            var ghIn = step3El.querySelector('#auth-gh-in');
            formState.github = ghIn ? ghIn.value.trim() : '';
            refreshReview();
            return true;
          }

          if (cur === 4 && next === 5) {
            var s4Err = step4El.querySelector('#auth-s4-err');
            s4Err.hidden = true;
            if (!global.DFI_FIREBASE) {
              s4Err.textContent = 'Firebase module unavailable.';
              s4Err.hidden = false;
              return false;
            }

            stepperInstance.setNextText('Saving...');
            return global.DFI_FIREBASE.submitAuthStepper(formState).then(function (res) {
              stepperInstance.setNextText('Complete');
              if (res && res.ok) {
                saveUserProfile(Object.assign({ storedInFirebase: true }, res.user));
                syncAuthTrigger();
                hydrateUserStars();
                completedEl.querySelector('#auth-done-msg').textContent =
                  'Your account data has been saved to Firebase (' + res.user.email + ').';
                return true;
              }
              s4Err.textContent = (res && res.message) || 'Could not save to Firebase.';
              s4Err.hidden = false;
              return false;
            });
          }

          return true;
        }
      });
    }

    function openAuthOverlay() {
      if (!authOverlay) return;
      buildStepperModal();
      authOverlay.hidden = false;
      document.documentElement.classList.add('modal-open');
    }

    if (authTriggerBtn) authTriggerBtn.addEventListener('click', openAuthOverlay);
    if (authCloseX) authCloseX.addEventListener('click', function () { closeAuthOverlay(true); });
    if (authOverlay) {
      authOverlay.addEventListener('click', function (ev) {
        if (ev.target === authOverlay) closeAuthOverlay(true);
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !authOverlay.hidden) closeAuthOverlay(true);
      });
    }

    /* ---------- 4. Live Firestore Auth State & Backend Stars Sync ---------- */
    var starsLoaded = false;

    function slugsToCheckForUser() {
      if (!starsLoaded) return allSlugs;
      return allSlugs.filter(function (s) {
        return (serverCounts[s] || 0) > 0 || !!serverStarred[s] || !!userStarred[s];
      });
    }

    function hydrateUserStars() {
      if (!global.DFI_FIREBASE || !global.DFI_FIREBASE.isSignedIn()) {
        userStarred = {};
        serverStarred = {};
        syncAllStarsUI();
        saveStarPaint();
        return;
      }
      var targetSlugs = slugsToCheckForUser();
      if (!targetSlugs.length) {
        userStarred = {};
        serverStarred = {};
        syncAllStarsUI();
        saveStarPaint();
        return;
      }
      global.DFI_FIREBASE.fetchUserStars(targetSlugs).then(function (map) {
        if (!global.DFI_FIREBASE.isSignedIn()) return;
        allSlugs.forEach(function (slug) {
          var serverVal = !!(map && map[slug]);
          serverStarred[slug] = serverVal;
          if (!starSyncRunning[slug]) {
            userStarred[slug] = serverVal;
          }
        });
        syncAllStarsUI();
        saveStarPaint();
      });
    }

    if (global.DFI_FIREBASE && global.DFI_FIREBASE.isConfigured()) {
      global.DFI_FIREBASE.subscribeStars(function (counts, existsMap) {
        var newlyNonZero = [];
        starsLoaded = true;
        knownStarDocs = existsMap || {};
        serverCounts = counts || {};

        allSlugs.forEach(function (slug) {
          var srvC = typeof serverCounts[slug] === 'number' ? serverCounts[slug] : 0;
          if (!starSyncRunning[slug]) {
            var oldC = typeof starCounts[slug] === 'number' ? starCounts[slug] : 0;
            starCounts[slug] = srvC;
            if (srvC > 0 && oldC === 0 && !serverStarred[slug]) {
              newlyNonZero.push(slug);
            }
          }
        });

        syncAllStarsUI();
        saveStarPaint();

        if (newlyNonZero.length && global.DFI_FIREBASE.isSignedIn()) {
          global.DFI_FIREBASE.fetchUserStars(newlyNonZero).then(function (map) {
            if (!global.DFI_FIREBASE.isSignedIn()) return;
            newlyNonZero.forEach(function (slug) {
              var v = !!(map && map[slug]);
              serverStarred[slug] = v;
              if (!starSyncRunning[slug]) userStarred[slug] = v;
            });
            syncAllStarsUI();
            saveStarPaint();
          });
        }
      });

      var initialResolved = false;
      global.DFI_FIREBASE.onAuthChange(function (fbUser) {
        authSettled = true;
        if (fbUser) {
          var stored = loadUserProfile();
          if (!stored || stored.uid !== fbUser.uid) {
            saveUserProfile({
              uid: fbUser.uid,
              email: fbUser.email || '',
              name: fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : ''),
              os: detectDefaultOS(),
              storedInFirebase: true
            });
          }
          syncAuthTrigger();
          hydrateUserStars();
        } else {
          saveUserProfile(null);
          userStarred = {};
          serverStarred = {};
          desiredStar = {};
          syncAuthTrigger();
          syncAllStarsUI();
          saveStarPaint();

          if (!initialResolved) {
            var alreadySkipped = false;
            try { alreadySkipped = sessionStorage.getItem(SKIP_SESSION_KEY) === '1'; } catch (_e) {}
            if (!alreadySkipped) {
              setTimeout(openAuthOverlay, 250);
            }
          }
        }
        initialResolved = true;
      });
    } else {
      authSettled = true;
    }

    /* ---------- 5. StaggeredMenu on the left side ---------- */
    var smRoot = document.getElementById('staggered-menu-root');
    if (smRoot && typeof global.createStaggeredMenu === 'function') {
      global.DFI_MENU = global.createStaggeredMenu(smRoot, {
        position: 'left',
        colors: ['#ff630f', '#1c1917'],
        accentColor: '#ff630f',
        menuButtonColor: '#ffffff',
        openMenuButtonColor: '#0b0b0b',
        changeMenuColorOnOpen: true,
        displaySocials: true,
        displayItemNumbering: true,
        kickerText: '[dfi]/oss — 17 tools · pure python',
        items: [
          { label: 'Home', ariaLabel: 'Go to home section', link: '#top' },
          { label: 'Work', ariaLabel: 'Browse all 17 tools', link: '#work' },
          { label: 'About', ariaLabel: 'Learn why this exists', link: '#about' },
          { label: 'Workshop', ariaLabel: 'View roadmap and next releases', link: '#workshop' },
          { label: 'Contact', ariaLabel: 'Get in touch', link: '#contact' },
          { label: 'Coffee', ariaLabel: 'Buy me a coffee', link: 'coffee.html' }
        ],
        extraActions: [
          { label: 'Sign in / Pass', onClick: function () { openAuthOverlay(); } },
          { label: 'Buy me a coffee', href: 'coffee.html', accent: true }
        ],
        socialItems: [
          { label: 'GitHub', link: 'https://github.com/DeadFromInside-skibidi' },
          { label: 'Instagram', link: 'https://instagram.com/deadfrominside.exe' },
          { label: 'Telegram', link: 'https://t.me/DeadFromInside0' },
          { label: 'Email', link: 'mailto:hackerno.0000000@gmail.com' }
        ]
      });
    }

    if (!gsapReady && global.console) {
      console.warn('GSAP not loaded; StaggeredMenu using fallback transitions.');
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);

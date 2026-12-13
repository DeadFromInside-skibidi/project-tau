/* Firebase Modular SDK bridge for DeadFromInside:
   - Email/Password Auth + Google Sign-In (signInWithPopup)
   - User profile & signup audit persistence in Cloud Firestore
   - Real-time backend star counts (stars/{slug}) and fast atomic writeBatch + transaction sync */
(function (global) {
  'use strict';

  var SDK_VERSION = '11.0.2';
  var initPromise = null;
  var latestCtx = null;

  function hasValidConfig(cfg) {
    return !!(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
  }

  function detectOS() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var plat = (navigator.platform || '').toLowerCase();
    if (plat.indexOf('mac') >= 0 || ua.indexOf('mac os') >= 0) return 'macOS';
    if (plat.indexOf('linux') >= 0 || ua.indexOf('linux') >= 0) return 'Linux';
    return 'Windows';
  }

  function loadFirebase() {
    var cfg = global.DFI_FIREBASE_CONFIG;
    if (!hasValidConfig(cfg)) {
      return Promise.resolve({ configured: false });
    }
    if (initPromise) return initPromise;

    var base = 'https://www.gstatic.com/firebasejs/' + SDK_VERSION + '/';
    initPromise = Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-firestore.js')
    ]).then(function (mods) {
      var appMod = mods[0];
      var authMod = mods[1];
      var fsMod = mods[2];

      var app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp({
        apiKey: cfg.apiKey,
        authDomain: cfg.authDomain || (cfg.projectId + '.firebaseapp.com'),
        projectId: cfg.projectId,
        storageBucket: cfg.storageBucket || '',
        messagingSenderId: cfg.messagingSenderId || '',
        appId: cfg.appId
      });

      var auth = authMod.getAuth(app);
      var db = fsMod.getFirestore(app);

      latestCtx = {
        configured: true,
        cfg: cfg,
        app: app,
        auth: auth,
        db: db,
        authMod: authMod,
        fsMod: fsMod
      };
      return latestCtx;
    });

    return initPromise;
  }

  /* Eagerly preload Firebase SDKs on page load */
  if (hasValidConfig(global.DFI_FIREBASE_CONFIG)) {
    loadFirebase();
  }

  async function saveUserProfileDocs(ctx, user, profileInput, mode) {
    var colName = (ctx.cfg && ctx.cfg.collection) || 'signups';
    var email = String((user && user.email) || profileInput.email || '').trim();
    var name = String(profileInput.name || (user && user.displayName) || '').trim().slice(0, 120);
    var github = String(profileInput.github || '').trim().slice(0, 80);
    var os = ['Windows', 'macOS', 'Linux'].indexOf(profileInput.os) >= 0 ? profileInput.os : detectOS();
    var interests = Array.isArray(profileInput.interests) ? profileInput.interests.slice(0, 10) : ['Packaging', 'Systems'];

    var record = {
      uid: user.uid,
      email: email,
      name: name,
      github: github,
      os: os,
      interests: interests,
      mode: mode,
      source: 'deadfrominside-web',
      updatedAt: ctx.fsMod.serverTimestamp()
    };

    var userRef = ctx.fsMod.doc(ctx.db, 'users', user.uid);
    var existingSnap = null;
    try {
      existingSnap = await ctx.fsMod.getDoc(userRef);
    } catch (_e) {}

    if (existingSnap && existingSnap.exists()) {
      var prev = existingSnap.data() || {};
      if (!record.name && prev.name) record.name = prev.name;
      if (!record.github && prev.github) record.github = prev.github;
      if (!profileInput.os && prev.os) record.os = prev.os;
      if (!profileInput.interests && Array.isArray(prev.interests)) record.interests = prev.interests;
      await ctx.fsMod.setDoc(userRef, record, { merge: true });
    } else {
      await ctx.fsMod.setDoc(userRef, Object.assign({
        createdAt: ctx.fsMod.serverTimestamp()
      }, record), { merge: true });
    }

    if (mode === 'signup') {
      await ctx.fsMod.addDoc(ctx.fsMod.collection(ctx.db, colName), Object.assign({
        createdAt: ctx.fsMod.serverTimestamp()
      }, record));
    }

    return {
      uid: user.uid,
      email: email,
      name: record.name,
      github: record.github,
      os: record.os,
      interests: record.interests
    };
  }

  async function submitAuthStepper(payload) {
    var ctx = await loadFirebase();
    if (!ctx.configured) {
      return {
        ok: false,
        reason: 'not-configured',
        message: 'Firebase project credentials are not set in firebase-config.js yet.'
      };
    }

    var mode = payload.mode === 'signin' ? 'signin' : 'signup';
    var email = String(payload.email || '').trim();
    var password = String(payload.password || '');
    var name = String(payload.name || '').trim();
    var user = null;

    try {
      if (mode === 'signin') {
        var credIn = await ctx.authMod.signInWithEmailAndPassword(ctx.auth, email, password);
        user = credIn.user;
      } else {
        var credUp = await ctx.authMod.createUserWithEmailAndPassword(ctx.auth, email, password);
        user = credUp.user;
        if (name) {
          try { await ctx.authMod.updateProfile(user, { displayName: name }); } catch (_e) {}
        }
      }
    } catch (authErr) {
      return {
        ok: false,
        reason: (authErr && authErr.code) || 'auth-error',
        message: (authErr && authErr.message) || 'Authentication failed.'
      };
    }

    try {
      var savedUser = await saveUserProfileDocs(ctx, user, payload, mode);
      return {
        ok: true,
        storedInFirebase: true,
        user: savedUser
      };
    } catch (fsErr) {
      return {
        ok: false,
        reason: (fsErr && fsErr.code) || 'firestore-error',
        message: (fsErr && fsErr.message) || 'Could not write sign-up data to Firestore.'
      };
    }
  }

  async function signInWithGoogle(extraPrefs) {
    var ctx = await loadFirebase();
    if (!ctx.configured) {
      return {
        ok: false,
        reason: 'not-configured',
        message: 'Firebase project credentials are not set yet.'
      };
    }

    try {
      var provider = new ctx.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      var result = await ctx.authMod.signInWithPopup(ctx.auth, provider);
      var user = result.user;
      var info = ctx.authMod.getAdditionalUserInfo ? ctx.authMod.getAdditionalUserInfo(result) : null;
      var isNew = !!(info && info.isNewUser);
      if (!isNew) {
        try {
          var existingDoc = await ctx.fsMod.getDoc(ctx.fsMod.doc(ctx.db, 'users', user.uid));
          if (!existingDoc.exists()) isNew = true;
        } catch (_e) {}
      }
      var mode = isNew ? 'signup' : 'signin';
      var savedUser = await saveUserProfileDocs(ctx, user, Object.assign({
        name: user.displayName || '',
        email: user.email || ''
      }, extraPrefs || {}), mode);

      return {
        ok: true,
        storedInFirebase: true,
        mode: mode,
        user: savedUser
      };
    } catch (err) {
      var code = (err && err.code) || 'google-auth-error';
      var msg = (err && err.message) || 'Google sign-in failed.';
      if (code === 'auth/popup-closed-by-user') msg = 'Google sign-in popup was closed before finishing.';
      else if (code === 'auth/popup-blocked') msg = 'Popup was blocked by your browser. Please allow popups for this site.';
      return { ok: false, reason: code, message: msg };
    }
  }

  async function signOutUser() {
    var ctx = await loadFirebase();
    if (ctx.configured && ctx.auth) {
      await ctx.authMod.signOut(ctx.auth);
    }
  }

  async function onAuthChange(cb) {
    var ctx = await loadFirebase();
    if (!ctx.configured || !ctx.auth) return function () {};
    return ctx.authMod.onAuthStateChanged(ctx.auth, cb);
  }

  async function subscribeStars(onSnapshotMap) {
    var ctx = await loadFirebase();
    if (!ctx.configured || !ctx.db) return function () {};
    var colRef = ctx.fsMod.collection(ctx.db, 'stars');
    return ctx.fsMod.onSnapshot(colRef, function (snap) {
      var counts = {};
      var existsMap = {};
      snap.forEach(function (d) {
        var data = d.data() || {};
        existsMap[d.id] = true;
        counts[d.id] = typeof data.count === 'number' && data.count >= 0 ? data.count : 0;
      });
      onSnapshotMap(counts, existsMap);
    }, function (err) {
      if (global.console) console.warn('Stars subscription error:', err);
    });
  }

  async function fetchUserStars(slugs) {
    var ctx = await loadFirebase();
    if (!ctx.configured || !ctx.auth || !ctx.auth.currentUser || !slugs || !slugs.length) return {};
    var uid = ctx.auth.currentUser.uid;
    var map = {};
    await Promise.all(slugs.map(async function (slug) {
      try {
        var snap = await ctx.fsMod.getDoc(ctx.fsMod.doc(ctx.db, 'stars', slug, 'stargazers', uid));
        map[slug] = snap.exists();
      } catch (_e) {
        map[slug] = false;
      }
    }));
    return map;
  }

  async function setStarState(slug, desiredLiked, knownDocExists) {
    var ctx = await loadFirebase();
    if (!ctx.configured || !ctx.auth || !ctx.auth.currentUser) {
      return { ok: false, reason: 'unauthenticated', message: 'Please sign in to star repositories.' };
    }
    var uid = ctx.auth.currentUser.uid;
    var starRef = ctx.fsMod.doc(ctx.db, 'stars', slug);
    var gazRef = ctx.fsMod.doc(ctx.db, 'stars', slug, 'stargazers', uid);

    /* Fast single-round-trip atomic writeBatch first */
    try {
      var batch = ctx.fsMod.writeBatch(ctx.db);
      if (desiredLiked) {
        batch.set(gazRef, {
          uid: uid,
          slug: slug,
          createdAt: ctx.fsMod.serverTimestamp()
        });
        if (knownDocExists) {
          batch.update(starRef, {
            slug: slug,
            count: ctx.fsMod.increment(1),
            updatedAt: ctx.fsMod.serverTimestamp()
          });
        } else {
          batch.set(starRef, {
            slug: slug,
            count: 1,
            updatedAt: ctx.fsMod.serverTimestamp()
          });
        }
      } else {
        batch.delete(gazRef);
        batch.update(starRef, {
          slug: slug,
          count: ctx.fsMod.increment(-1),
          updatedAt: ctx.fsMod.serverTimestamp()
        });
      }
      await batch.commit();
      return { ok: true, slug: slug, liked: !!desiredLiked };
    } catch (_batchErr) {
      /* Fallback to full transaction to reconcile any concurrent/stale state cleanly */
    }

    try {
      var outcome = await ctx.fsMod.runTransaction(ctx.db, async function (tx) {
        var starSnap = await tx.get(starRef);
        var gazSnap = await tx.get(gazRef);
        var curCount = starSnap.exists() && typeof starSnap.data().count === 'number'
          ? Math.max(0, starSnap.data().count)
          : 0;
        var currentlyLiked = gazSnap.exists();

        if (currentlyLiked === !!desiredLiked) {
          return { liked: currentlyLiked, count: curCount };
        }

        if (desiredLiked) {
          var incCount = curCount + 1;
          tx.set(gazRef, {
            uid: uid,
            slug: slug,
            createdAt: ctx.fsMod.serverTimestamp()
          });
          if (starSnap.exists()) {
            tx.update(starRef, {
              slug: slug,
              count: incCount,
              updatedAt: ctx.fsMod.serverTimestamp()
            });
          } else {
            tx.set(starRef, {
              slug: slug,
              count: 1,
              updatedAt: ctx.fsMod.serverTimestamp()
            });
          }
          return { liked: true, count: incCount };
        } else {
          var decCount = Math.max(0, curCount - 1);
          tx.delete(gazRef);
          if (starSnap.exists()) {
            tx.update(starRef, {
              slug: slug,
              count: decCount,
              updatedAt: ctx.fsMod.serverTimestamp()
            });
          }
          return { liked: false, count: decCount };
        }
      });

      return { ok: true, slug: slug, liked: outcome.liked, count: outcome.count };
    } catch (err) {
      return {
        ok: false,
        reason: (err && err.code) || 'star-error',
        message: (err && err.message) || 'Could not update star in Firestore.'
      };
    }
  }

  global.DFI_FIREBASE = {
    isConfigured: function () { return hasValidConfig(global.DFI_FIREBASE_CONFIG); },
    isSignedIn: function () { return !!(latestCtx && latestCtx.auth && latestCtx.auth.currentUser); },
    getCurrentUser: function () { return latestCtx && latestCtx.auth ? latestCtx.auth.currentUser : null; },
    init: loadFirebase,
    submitAuthStepper: submitAuthStepper,
    signInWithGoogle: signInWithGoogle,
    signOut: signOutUser,
    onAuthChange: onAuthChange,
    subscribeStars: subscribeStars,
    fetchUserStars: fetchUserStars,
    setStarState: setStarState
  };
})(window);

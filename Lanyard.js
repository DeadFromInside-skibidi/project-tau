/* Lanyard — a physics-driven ID card that hangs from a woven band. Drag, stretch and throw it,
   or click to flip it. Built on three.js.
   Runs with no framework and no build step. Exposed as createLanyard(host, props).

   var instance = createLanyard(document.querySelector('#badge'), { cardColor: '#0a0a0a' });
   instance.destroy(); */
(function (global) {
  'use strict';

  var CARD_SIZES = {
    portrait: [1.6, 2.25],
    landscape: [2.25, 1.6]
  };
  var ANCHORS = { left: 0.27, center: 0.5, right: 0.73 };
  var THICKNESS = 0.018;
  var BEVEL = 0.007;
  var JOINTS = 4;
  var NODE_WEIGHT = 1 / 0.05;
  var MAX_STEP = 1 / 960;
  var ITERATIONS = 2;
  var SAMPLES = 72;
  var FOV = 24;
  var STRAP_WIDTH = 0.36;
  var RING_RADIUS = 0.095;
  var RING_TUBE = 0.0135;
  var EYELET_RADIUS = 0.036;
  var CLAMP_BODY = 0.15;
  var FACE_WIDTH = 1024;

  var FINISHES = {
    glossy: { roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, foil: 0, anisotropy: 0 },
    matte: { roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.6, foil: 0, anisotropy: 0 },
    holographic: { roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, foil: 1, anisotropy: 0 },
    metallic: { roughness: 0.36, metalness: 0.75, clearcoat: 0.5, clearcoatRoughness: 0.18, foil: 0, anisotropy: 0.7 }
  };

  var BAND_COLUMNS = [0, 0.07, 0.93, 1];
  var BAND_BEND = [-0.95, -0.28, 0.28, 0.95];
  var FLIP_SPIN = 9;

  var FOIL_VERTEX_HEAD = [
    'varying vec2 vFoilUv;',
    'varying vec3 vFoilX;',
    'varying vec3 vFoilY;'
  ].join('\n');

  var FOIL_VERTEX_BODY = [
    'vFoilUv = uv;',
    'vFoilX = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);',
    'vFoilY = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'
  ].join('\n');

  var FOIL_FRAGMENT_HEAD = [
    'uniform float foilStrength;',
    'uniform float foilAspect;',
    'uniform vec3 foilKey;',
    'uniform vec3 foilFill;',
    'uniform vec3 foilTop;',
    'varying vec2 vFoilUv;',
    'varying vec3 vFoilX;',
    'varying vec3 vFoilY;',
    '',
    'float foilHash(vec2 p) {',
    '  p = fract(p * vec2(234.34, 435.345));',
    '  p += dot(p, p + 34.23);',
    '  return fract(p.x * p.y);',
    '}',
    '',
    'float foilBump(float t, float center, float width) {',
    '  float x = (t - center) / width;',
    '  return max(0.0, 1.0 - x * x);',
    '}',
    '',
    'vec3 foilSpectrum(float t) {',
    '  return vec3(',
    '    foilBump(t, 0.82, 0.32) + 0.4 * foilBump(t, 0.02, 0.12),',
    '    foilBump(t, 0.5, 0.26),',
    '    foilBump(t, 0.18, 0.24)',
    '  );',
    '}',
    '',
    'vec3 foilGrating(float u, float spacing) {',
    '  vec3 color = vec3(0.0);',
    '  for (int m = 1; m <= 2; m++) {',
    '    float order = float(m);',
    '    float t = (spacing * abs(u) / order - 0.38) / 0.32;',
    '    color += foilSpectrum(t) / order;',
    '  }',
    '  return color;',
    '}',
    '',
    'vec3 foilShard(vec2 p) {',
    '  vec2 base = floor(p);',
    '  float best = 9.0;',
    '  float edge = 9.0;',
    '  vec2 id = base;',
    '  for (int j = -1; j <= 1; j++) {',
    '    for (int i = -1; i <= 1; i++) {',
    '      vec2 cell = base + vec2(float(i), float(j));',
    '      vec2 site = cell + vec2(foilHash(cell), foilHash(cell + 7.31)) * 0.9 + 0.05;',
    '      float d = length(site - p);',
    '      if (d < best) {',
    '        edge = best;',
    '        best = d;',
    '        id = cell;',
    '      } else if (d < edge) {',
    '        edge = d;',
    '      }',
    '    }',
    '  }',
    '  return vec3(foilHash(id + 3.17), foilHash(id + 11.73), edge - best);',
    '}'
  ].join('\n');

  var FOIL_FRAGMENT_BODY = [
    'if (foilStrength > 0.0) {',
    '  vec3 foilView = normalize(vViewPosition);',
    '  vec3 foilNormal = normalize(normal);',
    '  vec2 foilP = vec2(vFoilUv.x, vFoilUv.y * foilAspect);',
    '  vec3 shard = foilShard(foilP * 26.0);',
    '  vec2 ray = foilP - vec2(-1.6, 2.6 * foilAspect);',
    '  float angle = atan(ray.y, ray.x) + (shard.x - 0.5) * 0.16;',
    '  vec3 grating = normalize(vFoilX * cos(angle) + vFoilY * sin(angle));',
    '  float spacing = 1.7 * (0.95 + shard.y * 0.1);',
    '  vec3 rainbow = foilGrating(dot(foilKey + foilView, grating), spacing);',
    '  rainbow += 0.6 * foilGrating(dot(foilTop + foilView, grating), spacing);',
    '  rainbow *= 0.8 + 0.2 * smoothstep(0.0, 0.04, shard.z);',
    '  rainbow = max(rainbow - 0.35 * min(rainbow.r, min(rainbow.g, rainbow.b)), 0.0);',
    '  vec2 grid = foilP * 64.0;',
    '  vec2 cell = floor(grid);',
    '  vec2 jitter = vec2(foilHash(cell + 1.7), foilHash(cell + 9.2));',
    '  float flake = smoothstep(0.32, 0.06, length(fract(grid) - jitter * 0.6 - 0.2)) * step(0.45, foilHash(cell + 4.4));',
    '  vec3 facet = normalize(foilNormal + (vFoilX * (jitter.x - 0.5) + vFoilY * (jitter.y - 0.5)) * 0.8);',
    '  float glint = pow(max(dot(reflect(-foilKey, facet), foilView), 0.0), 28.0);',
    '  glint += 0.7 * pow(max(dot(reflect(-foilTop, facet), foilView), 0.0), 28.0);',
    '  float fine = 1.0 - smoothstep(0.35, 0.9, max(fwidth(grid.x), fwidth(grid.y)));',
    '  vec3 sparkle = flake * glint * fine * (vec3(0.7) + foilGrating(dot(foilKey + foilView, grating) + jitter.x * 0.4, spacing));',
    '  float ink = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));',
    '  float foil = foilStrength * (0.08 + 0.92 * smoothstep(0.04, 0.7, ink));',
    '  float facing = clamp(dot(foilNormal, foilView), 0.0, 1.0);',
    '  float tint = clamp(dot(rainbow, vec3(0.4)), 0.0, 1.0);',
    '  outgoingLight = outgoingLight * (1.0 - foil * (0.3 + 0.32 * tint)) + (rainbow * 0.62 * (0.4 + 0.6 * facing) + sparkle * 1.6) * foil;',
    '}'
  ].join('\n');

  var METALS = {
    silver: { color: '#d9dce2', roughness: 0.16 },
    gold: { color: '#e4b965', roughness: 0.2 },
    graphite: { color: '#4d4f55', roughness: 0.28 }
  };

  var DEFAULTS = {
    frontImage: undefined,
    backImage: undefined,
    imageFit: 'cover',
    cardColor: '#ffffff',
    orientation: 'portrait',
    finish: 'glossy',
    cornerRadius: 0.3,
    size: 0.6,
    anchor: 'center',
    strapLength: 0.5,
    strapImage: undefined,
    strapColor: '#111111',
    strapWidth: 0.65,
    metal: 'silver',
    gravity: 1,
    damping: 0.5,
    elasticity: 0.5,
    breeze: 0.5,
    interactive: true,
    intro: true,
    className: '',
    style: null
  };

  var clampValue = function (value, min, max) {
    return Math.min(max, Math.max(min, value));
  };
  var mix = function (a, b, t) {
    return a + (b - a) * t;
  };

  var parseColor = function (value, fallback) {
    try {
      var ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return fallback;
      ctx.fillStyle = '#000000';
      ctx.fillStyle = value;
      var resolved = ctx.fillStyle;
      if (resolved.indexOf('#') === 0) {
        var n = parseInt(resolved.slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
      var parts = resolved.match(/[\d.]+/g);
      if (!parts || parts.length < 3) return fallback;
      return [Number(parts[0]) / 255, Number(parts[1]) / 255, Number(parts[2]) / 255];
    } catch (e) {
      return fallback;
    }
  };

  var luminance = function (rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  var toCss = function (rgb, alpha) {
    if (alpha == null) alpha = 1;
    return (
      'rgba(' +
      Math.round(rgb[0] * 255) +
      ', ' +
      Math.round(rgb[1] * 255) +
      ', ' +
      Math.round(rgb[2] * 255) +
      ', ' +
      alpha +
      ')'
    );
  };

  var seeded = function (start) {
    var state = start >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  var traceRoundedRect = function (path, x, y, width, height, radius) {
    var r = Math.max(0, Math.min(radius, width / 2, height / 2));
    var k = r * 0.4477;
    path.moveTo(x + r, y);
    path.lineTo(x + width - r, y);
    path.bezierCurveTo(x + width - k, y, x + width, y + k, x + width, y + r);
    path.lineTo(x + width, y + height - r);
    path.bezierCurveTo(x + width, y + height - k, x + width - k, y + height, x + width - r, y + height);
    path.lineTo(x + r, y + height);
    path.bezierCurveTo(x + k, y + height, x, y + height - k, x, y + height - r);
    path.lineTo(x, y + r);
    path.bezierCurveTo(x, y + k, x + k, y, x + r, y);
  };

  var loadImage = function (cache, THREE, url) {
    if (!url) return Promise.resolve(null);
    var cached = cache.get(url);
    if (cached) return cached;
    var promise = new Promise(function (resolve) {
      var image = new Image();
      image.crossOrigin = 'anonymous';
      image.decoding = 'async';
      image.onload = function () {
        resolve(image);
      };
      image.onerror = function () {
        resolve(null);
      };
      image.src = url;
    });
    cache.set(url, promise);
    return promise;
  };

  var cardLayout = function (orientation, cornerRadius) {
    var size = CARD_SIZES[orientation] || CARD_SIZES.portrait;
    var width = size[0];
    var height = size[1];
    var radius = mix(0.03, Math.min(width, height) * 0.2, clampValue(cornerRadius, 0, 1));
    var slot = { width: 0.34, height: 0.07, y: height / 2 - 0.13 };
    var ringY = height / 2 - 0.055;
    return { width: width, height: height, radius: radius, slot: slot, ringY: ringY, hangY: ringY + RING_RADIUS };
  };

  var buildCardGeometry = function (THREE, layout) {
    var width = layout.width;
    var height = layout.height;
    var radius = layout.radius;
    var slot = layout.slot;
    var outline = new THREE.Shape();
    traceRoundedRect(
      outline,
      -width / 2 + BEVEL,
      -height / 2 + BEVEL,
      width - BEVEL * 2,
      height - BEVEL * 2,
      Math.max(radius - BEVEL, 0.005)
    );
    var hole = new THREE.Path();
    traceRoundedRect(
      hole,
      -slot.width / 2 - BEVEL,
      slot.y - slot.height / 2 - BEVEL,
      slot.width + BEVEL * 2,
      slot.height + BEVEL * 2,
      slot.height / 2 + BEVEL
    );
    outline.holes.push(hole);
    var body = new THREE.ExtrudeGeometry(outline, {
      depth: THICKNESS,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 5,
      curveSegments: 24
    });
    body.translate(0, 0, -THICKNESS / 2);
    var face = new THREE.ShapeGeometry(outline, 24);
    var position = face.getAttribute('position');
    var uv = face.getAttribute('uv');
    for (var i = 0; i < position.count; i++) {
      uv.setXY(i, (position.getX(i) + width / 2) / width, (position.getY(i) + height / 2) / height);
    }
    uv.needsUpdate = true;
    return { body: body, face: face };
  };

  var buildClampGeometry = function (THREE, width) {
    var shape = new THREE.Shape();
    var w = width * 1.16;
    traceRoundedRect(shape, -w / 2 + 0.014, -CLAMP_BODY / 2 + 0.014, w - 0.028, CLAMP_BODY - 0.028, 0.024);
    var geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 6,
      curveSegments: 10
    });
    geometry.translate(0, 0, -0.01);
    return geometry;
  };

  var buildBandGeometry = function (THREE, count) {
    var columns = BAND_COLUMNS.length;
    var geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * columns * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * columns * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * columns * 2), 2));
    var index = [];
    for (var i = 0; i < count - 1; i++) {
      for (var c = 0; c < columns - 1; c++) {
        var a = i * columns + c;
        index.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
      }
    }
    geometry.setIndex(index);
    return geometry;
  };

  var buildEnvironment = function (THREE, renderer) {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0.035, 0.035, 0.04);
    var geometry = new THREE.PlaneGeometry(1, 1);
    var materials = [];
    var panel = function (intensity, position, scale, rotation) {
      if (rotation == null) rotation = 0;
      var material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(intensity, intensity, intensity),
        side: THREE.DoubleSide
      });
      materials.push(material);
      var mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(position[0], position[1], position[2]);
      mesh.scale.set(scale[0], scale[1], 1);
      mesh.lookAt(0, 0, 0);
      mesh.rotateZ(rotation);
      scene.add(mesh);
    };
    panel(2.6, [0, 4.5, 8], [9, 4]);
    panel(6, [-5.5, 0.5, 7], [0.9, 14]);
    panel(4, [5, -0.5, 8], [0.6, 14]);
    panel(3.5, [0, -1, 9], [24, 0.35], Math.PI / 3);
    panel(2.5, [1, 2.5, 9], [24, 0.2], Math.PI / 3);
    panel(1.4, [0, 6, -6], [12, 4]);
    panel(0.5, [0, -7, 1], [16, 6]);
    panel(0.9, [8, 0, -2], [4, 10]);
    var pmrem = new THREE.PMREMGenerator(renderer);
    var target = pmrem.fromScene(scene, 0.035);
    pmrem.dispose();
    geometry.dispose();
    materials.forEach(function (material) {
      material.dispose();
    });
    return target;
  };

  var makeCanvasTexture = function (THREE, canvas, anisotropy) {
    var texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    return texture;
  };

  var buildGrainTexture = function (THREE) {
    var size = 128;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    if (!ctx) return new THREE.CanvasTexture(canvas);
    var random = seeded(7);
    var field = new Float32Array(size * size);
    for (var f = 0; f < field.length; f++) field[f] = random();
    var height = function (x, y) {
      var sum = 0;
      for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) sum += field[((y + j + size) % size) * size + ((x + i + size) % size)];
      }
      return (sum / 9) * 1.6;
    };
    var image = ctx.createImageData(size, size);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var nx = height((x - 1 + size) % size, y) - height((x + 1) % size, y);
        var ny = height(x, (y - 1 + size) % size) - height(x, (y + 1) % size);
        var length = Math.hypot(nx, ny, 1);
        var i2 = (y * size + x) * 4;
        image.data[i2] = ((nx / length) * 0.5 + 0.5) * 255;
        image.data[i2 + 1] = ((ny / length) * 0.5 + 0.5) * 255;
        image.data[i2 + 2] = ((1 / length) * 0.5 + 0.5) * 255;
        image.data[i2 + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    var texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(5, 7);
    return texture;
  };

  var buildWeaveTexture = function (THREE) {
    var size = 128;
    var threads = 8;
    var random = seeded(19);
    var fiber = new Float32Array(size * size);
    for (var f = 0; f < fiber.length; f++) fiber[f] = random();
    var profile = function (v) {
      return Math.sqrt(Math.max(0, 1 - 4 * v * v));
    };
    var height = function (x, y) {
      var px = ((x % size) + size) % size;
      var py = ((y % size) + size) % size;
      var u = (px / size) * threads;
      var v = (py / size) * threads;
      var cu = Math.floor(u);
      var cv = Math.floor(v);
      var fu = u - cu - 0.5;
      var fv = v - cv - 0.5;
      var lift = (cu + cv) % 2 === 0;
      var warp = profile(fu) * (0.55 + 0.45 * Math.cos(fv * Math.PI * (lift ? 1 : 0.6)));
      var weft = profile(fv) * (0.55 + 0.45 * Math.cos(fu * Math.PI * (lift ? 0.6 : 1)));
      return (lift ? Math.max(warp, weft * 0.7) : Math.max(weft, warp * 0.7)) + fiber[py * size + px] * 0.08;
    };
    var data = new Uint8Array(size * size * 4);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var nx = (height(x - 1, y) - height(x + 1, y)) * 1.6;
        var ny = (height(x, y - 1) - height(x, y + 1)) * 1.6;
        var length = Math.hypot(nx, ny, 1);
        var i = (y * size + x) * 4;
        data[i] = ((nx / length) * 0.5 + 0.5) * 255;
        data[i + 1] = ((ny / length) * 0.5 + 0.5) * 255;
        data[i + 2] = ((1 / length) * 0.5 + 0.5) * 255;
        data[i + 3] = 255;
      }
    }
    var texture = new THREE.DataTexture(data, size, size);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  };

  var drawFitted = function (ctx, image, width, height, fit) {
    var scale = (fit === 'contain' ? Math.min : Math.max)(width / image.width, height / image.height);
    var w = image.width * scale;
    var h = image.height * scale;
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  };

  var paintFace = function (canvas, image, color, fit) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = toCss(color);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (image) drawFitted(ctx, image, canvas.width, canvas.height, fit);
  };

  var paintStrap = function (canvas, image, color) {
    var across = 192;
    var along = image ? Math.max(64, Math.round((image.width / image.height) * across)) : across * 2;
    canvas.width = across;
    canvas.height = along;
    var ctx = canvas.getContext('2d');
    if (!ctx) return along / across;
    ctx.fillStyle = toCss(color);
    ctx.fillRect(0, 0, across, along);
    if (image) {
      ctx.save();
      ctx.translate(across, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(image, 0, 0, along, across);
      ctx.restore();
      return along / across;
    }
    var ink = luminance(color) > 0.5 ? [0, 0, 0] : [1, 1, 1];
    ctx.fillStyle = toCss(ink, 0.05);
    for (var y = 0; y < along; y += 4) ctx.fillRect(0, y, across, 1);
    ctx.fillStyle = toCss(ink, 0.2);
    for (var y2 = 0; y2 < along; y2 += 14) {
      ctx.fillRect(across * 0.075, y2, 2, 8);
      ctx.fillRect(across * 0.925 - 2, y2, 2, 8);
    }
    return along / across;
  };

  function createLanyard(host, props) {
    if (!host) throw new Error('createLanyard: host element is required');
    if (!global.THREE) throw new Error('createLanyard: three.js is not loaded');

    var THREE = global.THREE;

    var container = document.createElement('div');
    var config = Object.assign({}, DEFAULTS, props || {});
    container.className = ('lanyard ' + (config.className || '')).trim();
    if (config.style) Object.assign(container.style, config.style);
    host.appendChild(container);

    var settings = {
      frontImage: config.frontImage,
      backImage: config.backImage,
      imageFit: config.imageFit === 'contain' ? 'contain' : 'cover',
      cardColor: config.cardColor,
      orientation: config.orientation === 'landscape' ? 'landscape' : 'portrait',
      finish: config.finish,
      cornerRadius: config.cornerRadius,
      size: config.size,
      anchor: config.anchor,
      strapLength: config.strapLength,
      strapImage: config.strapImage,
      strapColor: config.strapColor,
      strapWidth: config.strapWidth,
      metal: config.metal,
      gravity: config.gravity,
      damping: config.damping,
      elasticity: config.elasticity,
      breeze: config.breeze,
      interactive: config.interactive,
      intro: config.intro
    };

    var createSimulation = function () {
      var vectors = function () {
        var list = [];
        for (var i = 0; i <= JOINTS; i++) list.push(new THREE.Vector3());
        return list;
      };
      return {
        nodes: vectors(),
        previous: vectors(),
        velocities: vectors(),
        lengths: new Float64Array(JOINTS),
        impulses: new Float64Array(JOINTS),
        rest: 1,
        anchor: new THREE.Vector3(),
        body: {
          position: new THREE.Vector3(),
          previous: new THREE.Vector3(),
          velocity: new THREE.Vector3(),
          quaternion: new THREE.Quaternion(),
          previousQuaternion: new THREE.Quaternion(),
          angular: new THREE.Vector3(),
          mass: 1,
          inverseInertia: new THREE.Vector3(1, 1, 1),
          hang: new THREE.Vector3()
        },
        grab: null,
        turn: 0,
        twist: 0,
        twistRaw: 0,
        calm: 0
      };
    };

    var scratch = {
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      c: new THREE.Vector3(),
      d: new THREE.Vector3(),
      e: new THREE.Vector3(),
      f: new THREE.Vector3(),
      g: new THREE.Vector3(),
      pin: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      r: new THREE.Quaternion()
    };

    var applyInverseInertia = function (body, vector, out) {
      scratch.r.copy(body.quaternion).invert();
      out.copy(vector).applyQuaternion(scratch.r);
      out.set(out.x * body.inverseInertia.x, out.y * body.inverseInertia.y, out.z * body.inverseInertia.z);
      return out.applyQuaternion(body.quaternion);
    };

    var rotateBody = function (q, w) {
      var qx = q.x;
      var qy = q.y;
      var qz = q.z;
      var qw = q.w;
      q.x += 0.5 * (w.x * qw + w.y * qz - w.z * qy);
      q.y += 0.5 * (w.y * qw + w.z * qx - w.x * qz);
      q.z += 0.5 * (w.z * qw + w.x * qy - w.y * qx);
      q.w += 0.5 * (-w.x * qx - w.y * qy - w.z * qz);
      q.normalize();
    };

    var bodyWeight = function (body, r, normal) {
      var rn = scratch.c.crossVectors(r, normal);
      return 1 / body.mass + rn.dot(applyInverseInertia(body, rn, scratch.d));
    };

    var pushBody = function (body, r, impulse) {
      body.position.addScaledVector(impulse, 1 / body.mass);
      rotateBody(body.quaternion, applyInverseInertia(body, scratch.e.crossVectors(r, impulse), scratch.f));
    };

    var solveSegment = function (sim, i, h, physics) {
      var nodes = sim.nodes;
      var body = sim.body;
      var a = nodes[i];
      var wa = i === 0 ? 0 : NODE_WEIGHT;
      var last = i === JOINTS - 1;
      var r = scratch.g;
      var b = nodes[i + 1];
      if (last) {
        r.copy(body.hang).applyQuaternion(body.quaternion);
        b = scratch.b.copy(body.position).add(r);
      }
      var delta = scratch.a.subVectors(b, a);
      var length = delta.length();
      var stretch = length - sim.rest;
      if (stretch <= 0 || length < 1e-9) return;
      var normal = delta.divideScalar(length);
      var wb = last ? bodyWeight(body, r, normal) : NODE_WEIGHT;
      var rate = (length - sim.lengths[i]) / h;
      var tension =
        physics.hold * Math.tanh((physics.stiffness * stretch) / physics.hold) +
        physics.spring * stretch +
        physics.bandDamping * Math.max(0, rate);
      var room = tension * h * h - sim.impulses[i];
      if (room <= 0) return;
      var lambda = Math.min(stretch / (wa + wb), room);
      sim.impulses[i] += lambda;
      if (wa) a.addScaledVector(normal, lambda * wa);
      if (last) pushBody(body, r, normal.multiplyScalar(-lambda));
      else b.addScaledVector(normal, -lambda * wb);
    };

    var solvePin = function (body, grab, target) {
      var r = scratch.g.copy(grab.local).applyQuaternion(body.quaternion);
      var delta = scratch.a.copy(target).sub(body.position).sub(r);
      var distance = delta.length();
      if (distance < 1e-9) return;
      var normal = delta.divideScalar(distance);
      var lambda = distance / bodyWeight(body, r, normal);
      pushBody(body, r, normal.multiplyScalar(lambda));
    };

    var placeHanging = function (sim, layout, intro) {
      var nodes = sim.nodes;
      var previous = sim.previous;
      var velocities = sim.velocities;
      var body = sim.body;
      var anchor = sim.anchor;
      nodes[0].copy(anchor);
      for (var i = 1; i <= JOINTS; i++) {
        nodes[i].copy(nodes[i - 1]);
        if (intro) nodes[i].x += sim.rest;
        else nodes[i].y -= sim.rest;
      }
      body.quaternion.identity();
      if (intro) body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
      body.hang.set(0, layout.hangY, 0);
      var offset = scratch.a.copy(body.hang).applyQuaternion(body.quaternion);
      body.position.copy(nodes[JOINTS]).sub(offset);
      body.previous.copy(body.position);
      body.previousQuaternion.copy(body.quaternion);
      body.velocity.set(0, 0, 0);
      body.angular.set(0, 0, 0);
      for (var j = 0; j <= JOINTS; j++) {
        previous[j].copy(nodes[j]);
        velocities[j].set(0, 0, 0);
      }
      sim.lengths.fill(sim.rest);
      sim.turn = 0;
      sim.twist = 0;
      sim.twistRaw = 0;
      sim.calm = 0;
    };

    var configureSimulation = function (sim, layout, length) {
      sim.rest = length / JOINTS;
      var width = layout.width;
      var height = layout.height;
      var body = sim.body;
      var t = THICKNESS + BEVEL * 2;
      body.mass = 1;
      body.inverseInertia.set(
        12 / (height * height + t * t),
        12 / (width * width + t * t),
        12 / (width * width + height * height)
      );
      body.hang.set(0, layout.hangY, 0);
    };

    var stepSimulation = function (sim, dt, physics, time) {
      var steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
      var h = dt / steps;
      var nodes = sim.nodes;
      var previous = sim.previous;
      var velocities = sim.velocities;
      var body = sim.body;
      var windX = physics.breeze * (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.31 + 1.7) * 0.3) * 3;
      var windZ = physics.breeze * Math.sin(time * 0.37 + 0.6) * 2;
      var grab = sim.grab;
      var pin = scratch.pin;
      var nodeDrag = Math.exp(-physics.nodeDrag * h);
      var linearDrag = Math.exp(-physics.linearDrag * h);
      var angularDrag = Math.exp(-physics.angularDrag * h);

      for (var s = 0; s < steps; s++) {
        for (var i = 1; i < JOINTS; i++) {
          var v = velocities[i];
          v.y -= physics.gravity * h;
          v.x += windX * h;
          v.z += windZ * h;
          previous[i].copy(nodes[i]);
          nodes[i].addScaledVector(v, h);
        }

        body.previous.copy(body.position);
        body.previousQuaternion.copy(body.quaternion);
        var q = body.quaternion;
        if (grab) {
          var turn = scratch.q.copy(grab.rotation).multiply(scratch.r.copy(q).invert());
          if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
          var torque = scratch.a.set(turn.x, turn.y, turn.z).multiplyScalar(2 * physics.grip);
          torque.addScaledVector(body.angular, -physics.gripDamping);
          body.angular.addScaledVector(applyInverseInertia(body, torque, scratch.b), h);
        }
        var up = scratch.a.set(0, 1, 0).applyQuaternion(q);
        var front = scratch.b.set(-up.x * up.z, -up.y * up.z, 1 - up.z * up.z);
        if (front.lengthSq() > 1e-3) {
          var facing = scratch.d.set(0, 0, 1).applyQuaternion(q);
          var raw = Math.atan2(scratch.e.crossVectors(front, facing).dot(up), front.dot(facing));
          var turned = raw - sim.twistRaw;
          if (turned > Math.PI) turned -= Math.PI * 2;
          else if (turned < -Math.PI) turned += Math.PI * 2;
          sim.twist += turned;
          sim.twistRaw = raw;
        }
        if (!grab) {
          var spin = body.angular.dot(up);
          body.angular.addScaledVector(up, (physics.twist * (sim.turn - sim.twist) - physics.twistDamping * spin) * h);
        }
        body.velocity.y -= physics.gravity * h;
        body.velocity.x += windX * 0.35 * h;
        body.velocity.z += windZ * 0.35 * h;
        body.position.addScaledVector(body.velocity, h);
        rotateBody(body.quaternion, scratch.f.copy(body.angular).multiplyScalar(h));

        sim.impulses.fill(0);
        if (grab) pin.lerpVectors(grab.from, grab.target, (s + 1) / steps);
        for (var iteration = 0; iteration < ITERATIONS; iteration++) {
          for (var j = 0; j < JOINTS; j++) solveSegment(sim, j, h, physics);
          if (grab) solvePin(body, grab, pin);
        }

        for (var k = 1; k < JOINTS; k++) {
          var nodeVelocity = velocities[k].subVectors(nodes[k], previous[k]).divideScalar(h).multiplyScalar(nodeDrag);
          nodeVelocity.multiplyScalar(1 / (1 + physics.nodeAir * nodeVelocity.length() * h));
        }
        body.velocity.subVectors(body.position, body.previous).divideScalar(h);
        var dq = scratch.q.copy(body.previousQuaternion).invert().premultiply(body.quaternion);
        body.angular.set(dq.x, dq.y, dq.z).multiplyScalar((2 / h) * (dq.w < 0 ? -1 : 1));

        var normal = scratch.a.set(0, 0, 1).applyQuaternion(body.quaternion);
        var across = body.velocity.dot(normal);
        var along = scratch.b.copy(body.velocity).addScaledVector(normal, -across);
        along.multiplyScalar(1 / (1 + physics.air * along.length() * h));
        body.velocity
          .copy(along)
          .addScaledVector(normal, across / (1 + physics.broadside * Math.abs(across) * h))
          .multiplyScalar(linearDrag);
        body.angular.multiplyScalar(angularDrag / (1 + physics.spinAir * body.angular.length() * h));
        if (body.velocity.lengthSq() > 3600) body.velocity.setLength(60);
        if (body.angular.lengthSq() > 1600) body.angular.setLength(40);

        nodes[JOINTS].copy(body.hang).applyQuaternion(body.quaternion).add(body.position);
        for (var m = 0; m < JOINTS; m++) sim.lengths[m] = nodes[m].distanceTo(nodes[m + 1]);
      }

      if (grab) grab.from.copy(grab.target);

      var energy = body.velocity.lengthSq() + body.angular.lengthSq() * 0.3;
      for (var n = 1; n < JOINTS; n++) energy += velocities[n].lengthSq() * 0.05;
      sim.calm = energy < 2e-4 ? sim.calm + dt : 0;
    };

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      container.parentNode.removeChild(container);
      return { el: null, destroy: function () {} };
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping =
      THREE.NeutralToneMapping != null ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    var canvas = renderer.domElement;
    canvas.className = 'lanyard-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    var anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    var scene = new THREE.Scene();
    var environment = buildEnvironment(THREE, renderer);
    scene.environment = environment.texture;
    var camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    var keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(-2.5, 4, 6);
    var fillLight = new THREE.DirectionalLight(0xffffff, 0.35);
    fillLight.position.set(3, -1, 4);
    scene.add(keyLight, fillLight);

    var imageCache = new Map();
    var images = { front: null, back: null, strap: null };
    var frontCanvas = document.createElement('canvas');
    var backCanvas = document.createElement('canvas');
    var strapCanvas = document.createElement('canvas');
    var frontTexture = makeCanvasTexture(THREE, frontCanvas, anisotropy);
    var backTexture = makeCanvasTexture(THREE, backCanvas, anisotropy);
    var strapTexture = makeCanvasTexture(THREE, strapCanvas, anisotropy);
    strapTexture.wrapS = THREE.ClampToEdgeWrapping;
    strapTexture.wrapT = THREE.RepeatWrapping;
    var grain = buildGrainTexture(THREE);
    var weave = buildWeaveTexture(THREE);
    var foilUniforms = {
      foilStrength: { value: 0 },
      foilAspect: { value: 1.4 },
      foilKey: { value: new THREE.Vector3() },
      foilFill: { value: new THREE.Vector3() },
      foilTop: { value: new THREE.Vector3() }
    };
    var injectFoil = function (shader) {
      Object.assign(shader.uniforms, foilUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + FOIL_VERTEX_HEAD)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + FOIL_VERTEX_BODY);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FOIL_FRAGMENT_HEAD)
        .replace('#include <opaque_fragment>', FOIL_FRAGMENT_BODY + '\n#include <opaque_fragment>');
    };

    var frontMaterial = new THREE.MeshPhysicalMaterial({
      map: frontTexture,
      normalMap: grain,
      normalScale: new THREE.Vector2(0.06, 0.06)
    });
    var backMaterial = new THREE.MeshPhysicalMaterial({
      map: backTexture,
      normalMap: grain,
      normalScale: new THREE.Vector2(0.06, 0.06)
    });
    frontMaterial.onBeforeCompile = injectFoil;
    backMaterial.onBeforeCompile = injectFoil;
    var edgeMaterial = new THREE.MeshPhysicalMaterial();
    var metalMaterial = new THREE.MeshStandardMaterial({ metalness: 1 });
    var bandMaterial = new THREE.MeshPhysicalMaterial({
      map: strapTexture,
      normalMap: weave,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.68,
      sheen: 1,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color(0.32, 0.32, 0.34),
      side: THREE.DoubleSide
    });

    var cardGroup = new THREE.Group();
    var bodyMesh = new THREE.Mesh(undefined, edgeMaterial);
    var frontMesh = new THREE.Mesh(undefined, frontMaterial);
    var backMesh = new THREE.Mesh(undefined, backMaterial);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 18, 72), metalMaterial);
    ring.rotation.y = Math.PI / 2 - 0.7;
    cardGroup.add(bodyMesh, frontMesh, backMesh, ring);
    scene.add(cardGroup);

    var bandGeometry = buildBandGeometry(THREE, SAMPLES);
    var band = new THREE.Mesh(bandGeometry, bandMaterial);
    band.frustumCulled = false;
    scene.add(band);

    var clampGroup = new THREE.Group();
    var clampMesh = new THREE.Mesh(buildClampGeometry(THREE, STRAP_WIDTH), metalMaterial);
    clampMesh.position.y = EYELET_RADIUS + CLAMP_BODY / 2 - 0.004;
    var eyelet = new THREE.Mesh(new THREE.TorusGeometry(EYELET_RADIUS, 0.0105, 14, 40), metalMaterial);
    clampGroup.add(clampMesh, eyelet);
    scene.add(clampGroup);

    var sim = createSimulation(THREE);
    var controls = [];
    var mouth = new THREE.Vector3();
    var tuck = new THREE.Vector3();
    var curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal');
    var view = { width: 1, height: 1 };
    var layout = cardLayout('portrait', 0.3);
    var applied = {};
    var strapScale = STRAP_WIDTH;
    var tileRatio = 2;
    var raf = 0;
    var last = performance.now();
    var time = 0;
    var visible = true;
    var alive = true;
    var placed = false;
    var hovering = false;
    var press = null;
    var imageToken = 0;
    var reducedMotion =
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || false;

    var paintFaces = function () {
      var s = settings;
      var color = parseColor(s.cardColor, [1, 1, 1]);
      var width = FACE_WIDTH;
      var height = Math.round((FACE_WIDTH * layout.height) / layout.width);
      if (frontCanvas.width !== width || frontCanvas.height !== height) {
        frontCanvas.width = width;
        frontCanvas.height = height;
        backCanvas.width = width;
        backCanvas.height = height;
        frontTexture.dispose();
        backTexture.dispose();
      }
      paintFace(frontCanvas, images.front, color, s.imageFit);
      paintFace(backCanvas, images.back || images.front, color, s.imageFit);
      frontTexture.needsUpdate = true;
      backTexture.needsUpdate = true;
      start();
    };

    var repaintStrap = function () {
      var s = settings;
      tileRatio = paintStrap(strapCanvas, images.strap, parseColor(s.strapColor, [0.07, 0.07, 0.07]));
      weave.repeat.set(2, 2 * tileRatio);
      strapTexture.dispose();
      strapTexture.needsUpdate = true;
      start();
    };

    var frameView = function () {
      var s = settings;
      var aspect = view.width / view.height;
      var viewHeight = layout.height / clampValue(s.size, 0.15, 0.9);
      var minimumWidth = layout.width / 0.72;
      if (viewHeight * aspect < minimumWidth) viewHeight = minimumWidth / aspect;
      var viewWidth = viewHeight * aspect;
      camera.aspect = aspect;
      camera.position.set(0, 0, viewHeight / 2 / Math.tan((FOV * Math.PI) / 360));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      foilUniforms.foilKey.value.set(-2.5, 4, 6).normalize().transformDirection(camera.matrixWorldInverse);
      foilUniforms.foilFill.value.set(3, -1, 4).normalize().transformDirection(camera.matrixWorldInverse);
      foilUniforms.foilTop.value.set(0.5, 4.5, 8).normalize().transformDirection(camera.matrixWorldInverse);
      var anchorX = ((ANCHORS[s.anchor] == null ? 0.5 : ANCHORS[s.anchor]) - 0.5) * viewWidth;
      var anchorY = viewHeight / 2 + 0.2;
      var cardTop = viewHeight / 2 - viewHeight * mix(0.12, 0.42, clampValue(s.strapLength, 0, 1));
      var hangTop = cardTop + (layout.hangY - layout.height / 2);
      sim.anchor.set(anchorX, anchorY, 0);
      configureSimulation(sim, layout, anchorY - hangTop);
      sim.nodes[0].copy(sim.anchor);
      sim.previous[0].copy(sim.anchor);
    };

    var apply = function () {
      var s = settings;
      var layoutKey = s.orientation + '|' + s.cornerRadius;
      if (layoutKey !== applied.layoutKey) {
        layout = cardLayout(s.orientation, s.cornerRadius);
        var geometry = buildCardGeometry(THREE, layout);
        bodyMesh.geometry.dispose();
        frontMesh.geometry.dispose();
        backMesh.geometry.dispose();
        bodyMesh.geometry = geometry.body;
        frontMesh.geometry = geometry.face;
        backMesh.geometry = geometry.face.clone();
        frontMesh.position.z = THICKNESS / 2 + BEVEL + 0.0006;
        backMesh.rotation.y = Math.PI;
        backMesh.position.z = -(THICKNESS / 2 + BEVEL + 0.0006);
        ring.position.set(0, layout.ringY, 0);
        applied.framingKey = '';
      }
      var framingKey = layoutKey + '|' + s.size + '|' + s.anchor + '|' + s.strapLength + '|' + view.width + '|' + view.height;
      if (framingKey !== applied.framingKey) {
        frameView();
        if (!placed) {
          placeHanging(sim, layout, s.intro && !reducedMotion);
          placed = true;
        } else if (layoutKey !== applied.layoutKey) {
          placeHanging(sim, layout, false);
        }
      }

      var imageKey = s.frontImage + '|' + s.backImage + '|' + s.strapImage;
      if (imageKey !== applied.imageKey) {
        var token = ++imageToken;
        Promise.all([
          loadImage(imageCache, THREE, s.frontImage),
          loadImage(imageCache, THREE, s.backImage),
          loadImage(imageCache, THREE, s.strapImage)
        ]).then(function (result) {
          if (!alive || token !== imageToken) return;
          images.front = result[0];
          images.back = result[1];
          images.strap = result[2];
          paintFaces();
          repaintStrap();
        });
      }
      var faceKey = layoutKey + '|' + s.cardColor + '|' + s.imageFit;
      if (faceKey !== applied.faceKey) paintFaces();
      if (s.strapColor !== applied.strapColor) repaintStrap();

      var finish = FINISHES[s.finish] || FINISHES.glossy;
      var card = parseColor(s.cardColor, [1, 1, 1]);
      [frontMaterial, backMaterial].forEach(function (material) {
        material.roughness = finish.roughness;
        material.metalness = finish.metalness;
        material.clearcoat = finish.clearcoat;
        material.clearcoatRoughness = finish.clearcoatRoughness;
        material.anisotropy = finish.anisotropy;
      });
      foilUniforms.foilStrength.value = finish.foil;
      foilUniforms.foilAspect.value = layout.height / layout.width;
      edgeMaterial.color.setRGB(card[0] * 0.92, card[1] * 0.92, card[2] * 0.92, THREE.SRGBColorSpace);
      edgeMaterial.roughness = Math.min(finish.roughness, 0.35);
      edgeMaterial.metalness = finish.metalness;
      edgeMaterial.clearcoat = 1;
      edgeMaterial.clearcoatRoughness = 0.08;
      var metalLook = METALS[s.metal] || METALS.silver;
      metalMaterial.color.set(metalLook.color);
      metalMaterial.roughness = metalLook.roughness;
      strapScale = STRAP_WIDTH * clampValue(s.strapWidth, 0.4, 2);
      if (strapScale !== applied.strapScale) {
        clampMesh.geometry.dispose();
        clampMesh.geometry = buildClampGeometry(THREE, strapScale);
      }
      canvas.style.touchAction = s.interactive ? 'pan-y' : 'auto';

      applied = {
        layoutKey: layoutKey,
        framingKey: framingKey,
        imageKey: imageKey,
        faceKey: faceKey,
        strapColor: s.strapColor,
        strapScale: strapScale
      };
      start();
    };

    var points = [];
    var sides = [];
    for (var p = 0; p < SAMPLES; p++) {
      points.push(new THREE.Vector3());
      sides.push(new THREE.Vector3());
    }
    var bends = BAND_BEND.map(function (angle) {
      return [Math.cos(angle), Math.sin(angle)];
    });
    var work = {
      tangent: new THREE.Vector3(),
      toCamera: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
      up: new THREE.Vector3(),
      across: new THREE.Vector3(),
      facing: new THREE.Vector3(),
      end: new THREE.Vector3()
    };

    var updateBand = function () {
      var hang = sim.nodes[JOINTS];
      var reach = EYELET_RADIUS + CLAMP_BODY + 0.05;
      var guide = JOINTS - 1;
      while (guide > 0 && sim.nodes[guide].distanceTo(hang) < reach * 1.1) guide--;
      var axis = work.up.subVectors(sim.nodes[guide], hang);
      if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
      axis.normalize();
      mouth.copy(hang).addScaledVector(axis, reach);
      tuck.copy(hang).addScaledVector(axis, EYELET_RADIUS + CLAMP_BODY * 0.35);
      controls.length = 0;
      for (var i = 0; i <= guide; i++) controls.push(sim.nodes[i]);
      controls.push(mouth, tuck);
      curve.updateArcLengths();
      for (var sIndex = 0; sIndex < SAMPLES; sIndex++) curve.getPointAt(sIndex / (SAMPLES - 1), points[sIndex]);
      var length = curve.getLength();
      var held = 1 - mouth.distanceTo(tuck) / Math.max(length, 0.001);
      var position = bandGeometry.getAttribute('position');
      var normal = bandGeometry.getAttribute('normal');
      var uv = bandGeometry.getAttribute('uv');
      var columns = BAND_COLUMNS.length;
      var restLength = sim.rest * JOINTS;
      var repeats = restLength / (strapScale * tileRatio);
      var width = strapScale / Math.pow(Math.max(1, length / Math.max(restLength, 0.001)), 0.35);
      var tangent = work.tangent;
      var toCamera = work.toCamera;
      var across = work.across;
      var facing = work.facing;
      for (var k = 0; k < SAMPLES; k++) {
        tangent.subVectors(points[Math.min(SAMPLES - 1, k + 1)], points[Math.max(0, k - 1)]);
        if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
        tangent.normalize();
        toCamera.subVectors(camera.position, points[k]).normalize();
        var side = sides[k].crossVectors(toCamera, tangent);
        if (side.lengthSq() < 1e-10) side.copy(k > 0 ? sides[k - 1] : scratch.a.set(1, 0, 0));
        side.normalize();
        if (k > 0 && side.dot(sides[k - 1]) < 0) side.negate();
        var angle = -sim.twist * Math.pow(Math.min(1, k / (SAMPLES - 1) / held), 1.3);
        facing.crossVectors(tangent, side);
        across.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(facing, Math.sin(angle));
        facing.crossVectors(tangent, across);
        var point = points[k];
        var v = (1 - k / (SAMPLES - 1)) * repeats;
        for (var c = 0; c < columns; c++) {
          var index = k * columns + c;
          var offset = (BAND_COLUMNS[c] - 0.5) * width;
          var bendCos = bends[c][0];
          var bendSin = bends[c][1];
          position.setXYZ(
            index,
            point.x + across.x * offset,
            point.y + across.y * offset,
            point.z + across.z * offset
          );
          normal.setXYZ(
            index,
            facing.x * bendCos + across.x * bendSin,
            facing.y * bendCos + across.y * bendSin,
            facing.z * bendCos + across.z * bendSin
          );
          uv.setXY(index, BAND_COLUMNS[c], v);
        }
      }
      work.end.copy(across);
      position.needsUpdate = true;
      normal.needsUpdate = true;
      uv.needsUpdate = true;

      across.copy(work.end).addScaledVector(axis, -work.end.dot(axis)).normalize();
      facing.crossVectors(across, axis).normalize();
      work.basis.makeBasis(across, axis, facing);
      clampGroup.quaternion.setFromRotationMatrix(work.basis);
      clampGroup.position.copy(hang);
    };

    var render = function () {
      cardGroup.position.copy(sim.body.position);
      cardGroup.quaternion.copy(sim.body.quaternion);
      updateBand();
      renderer.render(scene, camera);
    };

    var physics = function () {
      var s = settings;
      var gravity = 40 * clampValue(s.gravity, 0, 3);
      var weight = Math.max(gravity, 20);
      var springy = clampValue(s.elasticity, 0, 1);
      var settle = clampValue(s.damping, 0, 1);
      return {
        gravity: gravity,
        hold: weight * mix(2.2, 5.5, springy),
        stiffness: weight * 10 * JOINTS,
        spring: weight * mix(0.1, 0.4, springy) * JOINTS,
        bandDamping: weight * mix(0.3, 0.08, springy) * JOINTS,
        linearDrag: 0.25 * Math.pow(16, settle),
        angularDrag: 0.5 * Math.pow(12, settle),
        air: 0.15,
        broadside: 0.5,
        spinAir: 0.03,
        nodeDrag: 2,
        nodeAir: 0.2,
        twist: 30,
        twistDamping: 3,
        grip: 40,
        gripDamping: 6,
        breeze: reducedMotion ? 0 : clampValue(s.breeze, 0, 1)
      };
    };

    var tick = function (now) {
      raf = 0;
      if (!alive) return;
      var dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
      last = now;
      time += dt;
      var current = physics();
      stepSimulation(sim, dt, current, time);
      var body = sim.body;
      if (!Number.isFinite(body.position.x + body.position.y + body.position.z + body.quaternion.w)) {
        sim.grab = null;
        placeHanging(sim, layout, false);
      }
      render();
      var resting = sim.calm > 1.2 && !sim.grab && current.breeze === 0;
      if (visible && !resting) raf = requestAnimationFrame(tick);
    };

    var start = function () {
      if (raf || !visible || !alive) return;
      sim.calm = 0;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    var raycaster = new THREE.Raycaster();
    var pointer = new THREE.Vector2();

    var toPointer = function (event) {
      var rect = canvas.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
    };

    var pickCard = function () {
      cardGroup.updateMatrixWorld();
      var hits = raycaster.intersectObjects([bodyMesh, frontMesh, backMesh], false);
      return hits[0] || null;
    };

    var setCursor = function (value) {
      if (canvas.style.cursor !== value) canvas.style.cursor = value;
    };

    var flip = function (point) {
      var body = sim.body;
      var up = scratch.a.set(0, 1, 0).applyQuaternion(body.quaternion);
      var direction = sim.turn > 0 ? -1 : 1;
      if (sim.turn === 0) {
        var away = scratch.c.subVectors(point, camera.position).normalize();
        direction = scratch.b.subVectors(point, body.position).cross(away).dot(up) < 0 ? -1 : 1;
      }
      sim.turn = sim.turn === 0 ? Math.PI * direction : 0;
      body.angular.addScaledVector(up, FLIP_SPIN * direction);
    };

    var onPointerDown = function (event) {
      if (!settings.interactive || event.button > 0) return;
      toPointer(event);
      var hit = pickCard();
      if (!hit) return;
      sim.grab = {
        local: hit.point.clone().sub(sim.body.position).applyQuaternion(sim.body.quaternion.clone().invert()),
        rotation: sim.body.quaternion.clone(),
        reach: hit.distance,
        from: hit.point.clone(),
        target: hit.point.clone()
      };
      press = { x: event.clientX, y: event.clientY, time: performance.now(), point: hit.point.clone() };
      if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
      setCursor('grabbing');
      event.preventDefault();
      start();
    };

    var onPointerMove = function (event) {
      if (!settings.interactive) return;
      toPointer(event);
      if (sim.grab) {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press = null;
        raycaster.ray.at(sim.grab.reach, sim.grab.target);
        start();
        return;
      }
      if (event.pointerType === 'touch') return;
      hovering = !!pickCard();
      setCursor(hovering ? 'grab' : '');
    };

    var onPointerUp = function (event) {
      if (!sim.grab) return;
      sim.grab = null;
      if (press && event.type === 'pointerup' && performance.now() - press.time < 450) flip(press.point);
      press = null;
      if (canvas.releasePointerCapture) canvas.releasePointerCapture(event.pointerId);
      setCursor(hovering && event.pointerType !== 'touch' ? 'grab' : '');
      start();
    };

    var onTouchStart = function (event) {
      if (!settings.interactive || event.touches.length !== 1) return;
      toPointer(event.touches[0]);
      if (pickCard()) event.preventDefault();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', onPointerUp);
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });

    var resize = function () {
      view.width = Math.max(1, container.clientWidth);
      view.height = Math.max(1, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(view.width, view.height, false);
      apply();
      render();
    };

    var resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    var intersectionObserver = new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) start();
    });
    intersectionObserver.observe(container);
    var onVisibility = function () {
      if (!document.hidden) start();
    };
    document.addEventListener('visibilitychange', onVisibility);

    resize();

    return {
      el: container,
      update: function (patch) {
        Object.assign(config, patch || {});
        settings = Object.assign(settings, {
          frontImage: config.frontImage,
          backImage: config.backImage,
          imageFit: config.imageFit === 'contain' ? 'contain' : 'cover',
          cardColor: config.cardColor,
          orientation: config.orientation === 'landscape' ? 'landscape' : 'portrait',
          finish: config.finish,
          cornerRadius: config.cornerRadius,
          size: config.size,
          anchor: config.anchor,
          strapLength: config.strapLength,
          strapImage: config.strapImage,
          strapColor: config.strapColor,
          strapWidth: config.strapWidth,
          metal: config.metal,
          gravity: config.gravity,
          damping: config.damping,
          elasticity: config.elasticity,
          breeze: config.breeze,
          interactive: config.interactive,
          intro: config.intro
        });
        resize();
      },
      destroy: function () {
        alive = false;
        cancelAnimationFrame(raf);
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        document.removeEventListener('visibilitychange', onVisibility);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('lostpointercapture', onPointerUp);
        canvas.removeEventListener('touchstart', onTouchStart);
        [bodyMesh, frontMesh, backMesh, ring, clampMesh, eyelet, band].forEach(function (mesh) {
          if (mesh.geometry) mesh.geometry.dispose();
        });
        [frontMaterial, backMaterial, edgeMaterial, metalMaterial, bandMaterial].forEach(function (material) {
          material.dispose();
        });
        [frontTexture, backTexture, strapTexture, grain, weave].forEach(function (texture) {
          texture.dispose();
        });
        environment.dispose();
        renderer.dispose();
        container.parentNode && container.parentNode.removeChild(container);
      }
    };
  }

  global.createLanyard = createLanyard;
})(window);

// Modèle 3D du HCY-K006, en millimètres, d'après le plan du fabricant.
// Pad3D.create(canvas, options) -> { update(state), resize(), dispose() }
(function () {
  const T = window.THREE;
  const CASE = { w: 130, d: 52, h: 13, r: 7 };
  const KEYS = [-51.6, -32.5, -13.3].flatMap((x) => [[x, -10.1], [x, 9.9]]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const KNOB = [31, 0];
  const TOP = CASE.h;

  function outline(w, d, r, n) {
    const pts = [];
    for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
      for (let i = 0; i <= n; i++) {
        const a = (a0 + i / n) * Math.PI / 2;
        pts.push([sx * (w / 2 - r) + Math.cos(a) * r, sz * (d / 2 - r) + Math.sin(a) * r]);
      }
    return pts;
  }
  // Même contour avec des points le long des bords droits, pour que le creux soit lisse.
  function denseOutline(w, d, r, n, m) {
    const p = outline(w, d, r, n), out = [];
    p.forEach((a, i) => {
      out.push(a);
      if (i % (n + 1) !== n) return;
      const b = p[(i + 1) % p.length];
      for (let k = 1; k < m; k++) out.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]);
    });
    return out;
  }

  // Capuchon : anneaux empilés, congé en haut, puis dessus creusé en cylindre.
  function keycap() {
    const base = 16.9, tw = 11.6, td = 13, h = 9.4, n = 8, back = -0.9, dish = 1;
    const rings = [];
    const add = (w, d, r, y, oz, scoop) => rings.push(denseOutline(w, d, r, n, 12).map(([x, z]) =>
      [x, y - (scoop ? dish * (1 - Math.min(1, (2 * x / (tw + 1.6)) ** 2)) * scoop : 0), z + oz]));
    add(base - 0.6, base - 0.6, 1.2, 0, 0);
    add(base, base, 1.4, 0.4, 0);
    for (let i = 1; i <= 5; i++) {
      const t = i / 5, k = Math.pow(t, 0.85);
      add(base + (tw + 1.6 - base) * k, base + (td + 1.6 - base) * k, 1.4 + t, 0.4 + (h - 1.5) * t, back * t, t * t * 0.8);
    }
    for (let i = 1; i <= 5; i++) {
      const a = i / 5 * Math.PI / 2;
      add(tw + 1.6 * Math.cos(a), td + 1.6 * Math.cos(a), 2.4, h - 1.1 + 1.1 * Math.sin(a), back, 0.8 + 0.2 * i / 5);
    }
    for (let i = 1; i <= 7; i++) {
      const s = 1 - i / 7.01;
      add(tw * s, td * s, 2.4 * s, h, back, 1);
    }
    const m = rings[0].length, pos = [], uv = [], idx = [];
    for (const r of rings) for (const [x, y, z] of r) { pos.push(x, y, z); uv.push(x / base + 0.5, 0.5 - z / base); }
    for (let i = 0; i + 1 < rings.length; i++)
      for (let j = 0; j < m; j++) {
        const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m;
        idx.push(a, c, b, b, c, d);
      }
    const g = new T.BufferGeometry(), glow = [];
    for (let i = 1; i < pos.length; i += 3) { const k = Math.pow(Math.max(0, 1 - pos[i] / 6.5), 1.6); glow.push(k, k, k); }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(glow, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function roundRect(P, w, d, r, cx = 0, cy = 0) {
    const p = new P(), x = cx - w / 2, y = cy - d / 2;
    p.moveTo(x + r, y);
    p.lineTo(x + w - r, y); p.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    p.lineTo(x + w, y + d - r); p.absarc(x + w - r, y + d - r, r, 0, Math.PI / 2);
    p.lineTo(x + r, y + d); p.absarc(x + r, y + d - r, r, Math.PI / 2, Math.PI);
    p.lineTo(x, y + r); p.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return p;
  }

  function shell() {
    const b = 1.3, s = roundRect(T.Shape, CASE.w - 2 * b, CASE.d - 2 * b, CASE.r - b);
    for (const [x, z] of KEYS) s.holes.push(roundRect(T.Path, 18.9, 18.9, 1.6, x, -z));
    const g = new T.ExtrudeGeometry(s, { depth: 8 - b, bevelThickness: b, bevelSize: b, bevelSegments: 6, curveSegments: 16 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, TOP - 8, 0);
    return g;
  }

  function base() {
    const g = new T.ExtrudeGeometry(roundRect(T.Shape, CASE.w - 1.6, CASE.d - 1.6, CASE.r - 1), { depth: TOP - 8.4, bevelEnabled: false, curveSegments: 16 });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  // Molette : jupe crantée puis plateau biseauté.
  function knob() {
    const s = new T.Shape(), teeth = 44, R = 10.6;
    for (let i = 0; i <= teeth * 6; i++) {
      const a = i / (teeth * 6) * Math.PI * 2, k = Math.max(-0.55, Math.min(0.55, Math.sin(a * teeth) * 1.1));
      s[i ? "lineTo" : "moveTo"](Math.cos(a) * (R + k * 0.5), Math.sin(a) * (R + k * 0.5));
    }
    const skirt = new T.ExtrudeGeometry(s, { depth: 10, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 2 });
    skirt.rotateX(-Math.PI / 2);
    const top = new T.LatheGeometry([[10.5, 10.3], [10.3, 11], [9.5, 11.7], [8.9, 11.8], [8.4, 11.55], [0, 11.25]].map(([x, y]) => new T.Vector2(x, y)).reverse(), 72);
    top.computeVertexNormals();
    return { skirt, top };
  }

  function legend(text) {
    const c = document.createElement("canvas"); c.width = c.height = 512;
    const g = c.getContext("2d");
    const tex = new T.CanvasTexture(c); tex.anisotropy = 8;
    const draw = (t) => {
      g.fillStyle = "#000"; g.fillRect(0, 0, 512, 512);
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
      const max = 290, font = (s) => { g.font = `600 ${s}px -apple-system, "Segoe UI", system-ui, sans-serif`; };
      const words = t.split(" ");
      let size = 130, lines;
      for (; size > 34; size -= 4) {
        font(size); lines = [];
        for (const w of words) {
          const last = lines.length - 1;
          if (last >= 0 && g.measureText(lines[last] + " " + w).width <= max) lines[last] += " " + w; else lines.push(w);
        }
        if (lines.every((l) => g.measureText(l).width <= max) && lines.length * size * 1.12 <= (lines.length > 1 ? 210 : 260)) break;
      }
      lines.forEach((l, i) => g.fillText(l, 256, 228 + (i - (lines.length - 1) / 2) * size * 1.12));
      tex.needsUpdate = true;
    };
    draw(text);
    return { tex, draw };
  }

  function arrow(dir) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, 256, 256);
    g.translate(128, 128); g.scale(dir, 1);
    g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 15; g.lineCap = "round";
    g.beginPath(); g.arc(-90, 0, 130, -0.62, 0.5); g.stroke();
    g.translate(-90 + 130 * Math.cos(0.62), 130 * Math.sin(0.62)); g.rotate(0.62);
    g.beginPath(); g.moveTo(-27, -12); g.lineTo(27, -12); g.lineTo(0, 27); g.closePath(); g.fill();
    return new T.CanvasTexture(c);
  }

  function halo() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "#fff"); r.addColorStop(0.35, "#8a8a8a"); r.addColorStop(0.7, "#222"); r.addColorStop(1, "#000");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }

  // Studio de prise de vue : panneaux lumineux dans une pièce, pour des reflets crédibles.
  function studio(renderer, o) {
    const s = new T.Scene(), box = new T.BoxGeometry();
    const put = (color, k, x, y, z, sx, sy, sz, side) => {
      const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: side || T.FrontSide }));
      m.position.set(x, y, z); m.scale.set(sx, sy, sz); s.add(m);
    };
    put(o.room, 1, 0, 0, 0, 40, 40, 40, T.BackSide);
    put(o.keyColor, o.key * 9, -7, 15, -5, 16, 0.4, 8);
    put(o.fillColor, o.fill * 5, 17, 6, 5, 0.4, 14, 14);
    put(o.fillColor, o.fill * 3, -17, 4, 8, 0.4, 7, 12);
    const p = new T.PMREMGenerator(renderer), rt = p.fromScene(s, 0.03);
    p.dispose();
    return rt.texture;
  }

  function hsv(h, s, v) { return new T.Color().setHSL(h, s, 0.5).multiplyScalar(v); }

  function create(canvas, options) {
    const o = Object.assign({
      az: 0, el: 52, fill: 0.7, shift: [0, 0], fov: 24, ink: "#ffffff", body: "#4d4c4f", cap: "#3b3b3a", dial: "#77777a",
      room: "#55585c", keyColor: "#ffffff", fillColor: "#ffffff", key: 1, fillLight: 1, sun: 2.2, env: 1, shadow: 0.35,
      glow: 1, floor: 0, anchors: null, onSelect() {}, onFrame() {}, tilt: 5,
    }, options);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = o.exposure || 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(o.fov, 1, 10, 3000);
    scene.environment = studio(renderer, { room: o.room, keyColor: o.keyColor, fillColor: o.fillColor, key: o.key, fill: o.fillLight });

    const mat = (color, rough, metal, extra) => new T.MeshPhysicalMaterial(Object.assign({ color, roughness: rough, metalness: metal, envMapIntensity: o.env }, extra));
    const pad = new T.Group();
    pad.rotation.x = o.tilt * Math.PI / 180;
    pad.position.y = Math.sin(pad.rotation.x) * CASE.d / 2;
    scene.add(pad);
    const mesh = (g, m, parent, cast = true) => {
      const x = new T.Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; (parent || pad).add(x); return x;
    };
    const bodyMat = mat(o.body, 0.42, o.metal ?? 0.35);
    mesh(shell(), bodyMat);
    mesh(base(), mat("#18181a", 0.7, 0));

    const capGeo = keycap(), haloTex = halo(), plate = new T.PlaneGeometry(18.8, 18.8).rotateX(-Math.PI / 2);
    const hit = [];
    const keys = KEYS.map(([x, z], i) => {
      const led = new T.MeshBasicMaterial({ toneMapped: false });
      const p = mesh(plate, led, pad, false); p.position.set(x, TOP - 7.6, z); p.receiveShadow = false;
      const light = new T.PointLight("#fff", 0, 40, 2); light.position.set(x, TOP + 3, z); pad.add(light);
      const l = legend("");
      const m = mat(o.cap, 0.5, 0, { emissiveMap: l.tex, emissive: new T.Color(o.ink), clearcoat: 0.15, clearcoatRoughness: 0.6 });
      const cap = mesh(capGeo, m); cap.position.set(x, TOP - 2.6, z); cap.userData.key = i; hit.push(cap);
      // Lumière qui remonte à travers le bas du capuchon.
      const skin = new T.MeshBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      mesh(capGeo, skin, cap, false).receiveShadow = false;
      return { cap, m, led, skin, light, l, text: "", y: cap.position.y, down: 0, flash: 0 };
    });

    const kg = knob(), dialMat = mat(o.dial, 0.32, o.dialMetal ?? 0.75);
    const dial = new T.Group(); dial.position.set(KNOB[0], TOP - 0.2, KNOB[1]); pad.add(dial);
    for (const g of [kg.skirt, kg.top]) { const m = mesh(g, dialMat, dial); m.userData.key = 16; hit.push(m); }
    const mark = mesh(new T.BoxGeometry(0.9, 0.3, 4.4), new T.MeshBasicMaterial({ color: o.ink }), dial, false); mark.position.set(0, 11.75, -6);
    const collar = mesh(new T.CylinderGeometry(12, 12.3, 0.5, 64), mat("#1b1b1c", 0.5, 0.2)); collar.position.set(KNOB[0], TOP + 0.2, 0);
    const arrows = [[17, 1], [18, -1]].map(([key, dir]) => {
      const m = new T.MeshBasicMaterial({ alphaMap: arrow(dir), transparent: true, opacity: 0.45, depthWrite: false, color: o.ink });
      const a = mesh(new T.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), m, pad, false);
      a.position.set(KNOB[0] + dir * 17.5, TOP + 0.08, 0); a.receiveShadow = false; a.userData.key = key; hit.push(a);
      return { key, m };
    });

    // Repère de sélection : un liseré autour de la touche ou de la molette.
    const ringMat = new T.MeshBasicMaterial({ color: o.ring || o.ink, toneMapped: false });
    const rs = roundRect(T.Shape, 20.7, 20.7, 2.6); rs.holes.push(roundRect(T.Path, 19.5, 19.5, 2));
    const ringKey = mesh(new T.ShapeGeometry(rs, 10).rotateX(-Math.PI / 2), ringMat, pad, false);
    const ringDial = mesh(new T.RingGeometry(12.6, 13.3, 80).rotateX(-Math.PI / 2), ringMat, pad, false);
    ringDial.position.set(KNOB[0], TOP + 0.1, 0);

    const floor = mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: o.shadow }), scene, false);
    const contact = mesh(new T.PlaneGeometry(CASE.w * 1.34, CASE.d * 1.75).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: "#000", alphaMap: haloTex, transparent: true, opacity: o.shadow * 1.5, depthWrite: false }), scene, false);
    contact.position.set(0, 0.05, 3); contact.receiveShadow = false;
    const spill = [-1, 1].map((s) => {
      const m = new T.MeshBasicMaterial({ alphaMap: haloTex, transparent: true, depthWrite: false, toneMapped: false });
      const p = mesh(new T.PlaneGeometry(210, 130).rotateX(-Math.PI / 2), m, scene, false);
      p.position.set(-32, 0.1, s * 26); p.receiveShadow = false; p.visible = o.floor > 0; return m;
    });

    const sun = new T.DirectionalLight(o.keyColor, o.sun);
    sun.position.set(-70, 150, -60); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 7; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.25;
    Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 80, bottom: -80, near: 20, far: 340 });
    scene.add(sun);

    const lines = [];
    if (o.anchors) for (const k in o.anchors) {
      const [from, to] = o.anchors[k];
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(...from), new T.Vector3(...to)]);
      const l = new T.Line(g, new T.LineBasicMaterial({ color: o.lineColor || "#000", transparent: true, depthTest: false }));
      scene.add(l); lines.push({ k: +k, l, to: new T.Vector3(...to) });
    }

    let st = { selected: 0, mode: "fixe", colors: Array(6).fill("#ffffff"), color: "#ffffff", rainbow: false, brightness: 1, speed: 0.5, labels: [] };
    const view = { az: o.az, el: o.el, taz: o.az, tel: o.el };
    let W = 0, H = 0, raf = 0, dirty = true, alive = true, spin = 0, tspin = 0, last = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");

    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h;
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      dirty = true;
    }
    function frame() {
      const f = typeof o.fill === "function" ? o.fill(W, H) : o.fill, sh = typeof o.shift === "function" ? o.shift(W, H) : o.shift;
      const t = Math.tan(o.fov * Math.PI / 360), a = view.az * Math.PI / 180, e = view.el * Math.PI / 180;
      const dist = CASE.w / f / (2 * t * (W / H));
      cam.aspect = W / H;
      cam.position.set(Math.sin(a) * Math.cos(e) * dist, 6 + Math.sin(e) * dist, Math.cos(a) * Math.cos(e) * dist);
      cam.lookAt(0, 6, 0);
      cam.setViewOffset(W, H, -sh[0] * W, -sh[1] * H, W, H);
      cam.updateProjectionMatrix();
    }
    function ledColor(i, t) {
      const col = i % 3, row = i > 2 ? 1 : 0, sp = 0.4 + st.speed * 2.2;
      let c = st.mode === "touche" ? new T.Color(st.colors[i])
        : st.rainbow ? hsv((col * 0.17 + row * 0.09 + (st.mode === "maree" ? t * sp * 0.12 : 0)) % 1, 1, 1) : new T.Color(st.color);
      let k = st.brightness;
      if (st.mode === "eteint") k = 0;
      if (st.mode === "respiration") k *= 0.12 + 0.88 * (0.5 - 0.5 * Math.cos(t * sp * 1.6 + 2));
      if (st.mode === "maree" && !st.rainbow) k *= 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(t * sp * 1.8 - col * 1.1 - row * 0.5));
      if (st.mode === "appui") k *= keys[i].flash;
      return c.multiplyScalar(k);
    }
    function tick(now) {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      resize();
      if (!W) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      const moving = !calm.matches && (st.mode === "respiration" || st.mode === "maree");
      const t = calm.matches ? 1.4 : now / 1000, ease = calm.matches ? 1 : 1 - Math.exp(-dt * 12);
      let busy = dirty || moving;
      for (const [a, b] of [["az", "taz"], ["el", "tel"]]) if (Math.abs(view[b] - view[a]) > 0.01) { view[a] += (view[b] - view[a]) * ease; busy = true; }
      if (Math.abs(tspin - spin) > 0.001) { spin += (tspin - spin) * ease; busy = true; }
      keys.forEach((k, i) => {
        const y = k.y - k.down * 2.6;
        if (Math.abs(k.cap.position.y - y) > 0.01) { k.cap.position.y += (y - k.cap.position.y) * Math.min(1, ease * 2.2); busy = true; }
        if (k.flash > 0.001 && !k.down) { k.flash *= 1 - ease * 0.25; busy = true; }
      });
      if (!busy) return;
      dirty = false;
      dial.rotation.y = -spin;
      const mix = [new T.Color(0, 0, 0), new T.Color(0, 0, 0)];
      keys.forEach((k, i) => {
        const c = ledColor(i, t);
        k.led.color.copy(c).multiplyScalar(1.3 * o.glow);
        k.skin.color.copy(c).multiplyScalar(0.75 * o.glow);
        k.light.color.copy(c); k.light.intensity = 110 * o.glow;
        k.m.emissive.copy(new T.Color(o.ink)).multiplyScalar(o.legend ?? 0.55).add(c.clone().multiplyScalar(o.legendLed ?? 0.25));
        mix[i > 2 ? 1 : 0].add(c.multiplyScalar(1 / 3));
      });
      spill.forEach((m, i) => {
        const p = Math.max(mix[i].r, mix[i].g, mix[i].b, 1e-4);
        m.color.copy(mix[i]).multiplyScalar(1 / p); m.opacity = Math.min(1, p * o.floor);
      });
      const s = st.selected;
      ringKey.visible = s < 6 && s >= 0; ringDial.visible = s === 16;
      if (ringKey.visible) ringKey.position.set(KEYS[s][0], TOP + 0.08, KEYS[s][1]);
      arrows.forEach((a) => { a.m.opacity = a.key === s ? 1 : 0.32; });
      lines.forEach(({ k, l }) => { l.material.opacity = k === s ? 1 : 0.35; });
      frame();
      renderer.render(scene, cam);
      if (lines.length) {
        cam.updateMatrixWorld();
        const out = {};
        lines.forEach(({ k, to }) => { const v = to.clone().project(cam); out[k] = [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
        o.onFrame(out);
      }
    }

    const ray = new T.Raycaster();
    const pick = (e) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
      const h = ray.intersectObjects(hit, false)[0];
      return h ? h.object.userData.key : -1;
    };
    let drag = null;
    const on = {
      pointerdown(e) {
        const k = pick(e);
        drag = { x: e.clientX, y: e.clientY, az: view.taz, el: view.tel, k, moved: false };
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        if (k >= 0 && k < 6) { keys[k].down = 1; keys[k].flash = 1; }
        dirty = true;
      },
      pointermove(e) {
        if (!drag) { canvas.style.cursor = pick(e) >= 0 ? "pointer" : "grab"; return; }
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 5) drag.moved = true;
        if (!drag.moved) return;
        view.taz = Math.max(o.az - 50, Math.min(o.az + 50, drag.az - dx * 0.25));
        view.tel = Math.max(14, Math.min(89, drag.el + dy * 0.25));
      },
      pointerup() {
        if (drag && !drag.moved && drag.k >= 0) {
          if (drag.k === 17) tspin += Math.PI / 6;
          if (drag.k === 18) tspin -= Math.PI / 6;
          o.onSelect(drag.k);
        }
        keys.forEach((k) => { k.down = 0; });
        drag = null; dirty = true;
      },
      dblclick() { view.taz = o.az; view.tel = o.el; },
    };
    on.pointercancel = on.pointerup;
    for (const n in on) canvas.addEventListener(n, on[n]);
    canvas.style.touchAction = "none";
    raf = requestAnimationFrame(tick);

    return {
      update(next) {
        st = Object.assign({}, st, next);
        keys.forEach((k, i) => { const t = st.labels[i] || ""; if (t !== k.text) { k.text = t; k.l.draw(t); } });
        dirty = true;
      },
      resize,
      dispose() {
        alive = false; cancelAnimationFrame(raf);
        for (const n in on) canvas.removeEventListener(n, on[n]);
        renderer.dispose();
      },
    };
  }
  window.Pad3D = { create, KEYS, KNOB, CASE };
})();

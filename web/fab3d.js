// Q-Vault website, the Fab Lab's 3D chip and its cross-section.
// The model is fab3d-engine.js: a region around one qubit as stacked layers, built from the record of the chosen
// paper and device. It is drawn with three.js (web/vendor, loaded only on this page). Drag to turn it, scroll or pinch
// to zoom, shift-drag to pan. Each layer can be hidden, the stack can be pulled apart, a cut opens the chip, and the
// cross-section below is the same model cut along the same line. With "Build it step by step" the model follows the
// process steps above, so resists appear and are lifted off as on a real wafer.
"use strict";

const F3_COLORS = { resist: "#e86fb0", oxide: "#d8c08a", alox: "#f3b6bd", al: "#b9c6d3", al2: "#eef3f8", barrier: "#ff4d5e", bandage: "#9cc9ff" };
const F3_VIEWS = { region: ["Whole region", 150], qubit: ["Qubit", 120], junction: ["Junction", 6] };
const f3Sub = m => (/sapph/i.test(m || "") ? "#8db4dc" : /\bsi\b|silicon/i.test(m || "") ? "#55536b" : "#6d7686");
function f3Color(layer) {
  if (layer.kind === "substrate") return f3Sub(layer.material);
  if (layer.kind === "film") return filmColor(layer.material);
  return F3_COLORS[layer.kind] || "#cccccc";
}
const f3Opacity = l => (l.kind === "substrate" ? (/sapph/i.test(l.material) ? 0.55 : 1) : l.kind === "resist" ? 0.32 : l.kind === "oxide" ? 0.28 : l.kind === "alox" ? 0.45 : 1);
const nm = um => (um >= 1 ? `${fmt(um, 3)} µm` : `${fmt(um * 1000, 3)} nm`);
const f3Thick = l => (l.kind === "substrate" ? l.statedText : l.stated ? `${nm(l.t)} thick (stated)` : `about ${nm(l.t)}, illustrative (not stated)`);
const f3StepName = i => (FL_STEPS[i] ? `${i + 1}. ${FL_STEPS[i].title}` : "");

// The spec of the model from a device record.
function f3Spec(d) {
  const f = d?.fabrication || {}, q = d?.qubit || {};
  const num = v => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const cap = f.base_film?.capping_layer;
  return {
    geometry: q.capacitor_geometry || null, padL: num(q.pad_length_um), padW: num(q.pad_width_um), padGap: num(q.pad_gap_um),
    film: { material: f.base_film?.material || d?.base_metal || "", thickness_nm: num(f.base_film?.thickness_nm), capping: cap && !/^none/i.test(cap) ? String(cap).split(/[,(]/)[0].trim() : null },
    substrate: { material: f.substrate?.material || d?.substrate || "", thickness_um: num(f.substrate?.thickness_um) },
    junction: { method: f.junction?.method || null, bandage: !!f.junction?.bandage, ion_clean: !!f.junction?.ion_clean, stack: f.junction?.stack || "" },
  };
}

function fab3dViewer({ onStep } = {}) {
  const st = { view: "region", E: F3_VIEWS.region[1], explode: 0, cut: "none", at: null, follow: false, step: null, hidden: new Set(), model: null, label: "" };
  const wrap = h("div.f3");
  const canvasBox = h("div.f3-canvas", { tabindex: "0", "aria-label": "3D model of the chip. Drag to turn, scroll to zoom, shift-drag to pan." });
  const tip = h("div.tooltip.f3-tip", { hidden: true });
  const legend = h("div.f3-legend");
  const notes = h("p.small.muted.f3-notes");
  const section = h("div.f3-section");
  const controls = h("div.f3-controls");
  canvasBox.append(tip);
  wrap.append(controls, h("div.f3-main", {}, canvasBox, legend), notes, h("h3", {}, "Cross-section"), section);

  let THREE = null, renderer, scene, camera, group, meshes = [], plane, cam = null, needs = true;

  // ---------------------------------------------------------------- model -> boxes
  const scope = () => st.model.scopes[st.view];
  const span = () => { const s = scope(); return Math.max(s.x1 - s.x0, s.y1 - s.y0); };
  const boxesFor3D = () => QVFab3D.stack(st.model, { step: st.follow ? st.step : null, minT: span() / 300 / st.E, subT: span() * 0.04 / st.E })
    .filter(b => !st.hidden.has(b.layer.id));
  const cutAt = () => (st.at != null ? st.at : st.cut === "y" ? st.model.junction[0] : st.model.junction[1]);

  // ---------------------------------------------------------------- 3D
  function initGL() {
    THREE = window.THREE;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch (e) { canvasBox.append(h("p.notice", {}, "This browser cannot draw 3D (WebGL is off). The cross-section below still works.")); return false; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.localClippingEnabled = true;
    canvasBox.prepend(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1e6);
    camera.up.set(0, 0, 1);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(-0.6, -1, 1.4);
    scene.add(sun);
    plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    group = new THREE.Group();
    scene.add(group);
    new ResizeObserver(() => { const w = canvasBox.clientWidth, hgt = canvasBox.clientHeight; renderer.setSize(w, hgt, false); camera.aspect = w / Math.max(1, hgt); camera.updateProjectionMatrix(); needs = true; }).observe(canvasBox);
    controlsFor(renderer.domElement);
    // Draw only when something changed; place() asks for another frame while the camera is still easing.
    const loop = () => { if (!wrap.isConnected) return; if (needs) { needs = false; place(); renderer.render(scene, camera); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    return true;
  }

  function rebuild() {
    if (!renderer) return;
    meshes.forEach(m => { group.remove(m); m.geometry.dispose(); m.material.dispose(); });
    meshes = [];
    const boxes = boxesFor3D();
    const layers = [...new Set(boxes.map(b => b.layer))];
    const rank = new Map(layers.filter(l => l.kind !== "substrate").map((l, i) => [l, i + 1]));
    const lift = l => (st.explode * (rank.get(l) || 0) * span() * 0.035) / st.E;
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const clip = st.cut === "none" ? [] : [plane];
    for (const l of layers) {
      const bs = boxes.filter(b => b.layer === l);
      const op = f3Opacity(l);
      const mat = new THREE.MeshStandardMaterial({ color: f3Color(l), metalness: l.kind === "film" || l.kind.startsWith("al") || l.kind === "bandage" ? 0.55 : 0.05,
        roughness: l.kind === "substrate" ? 0.3 : 0.45, transparent: op < 1, opacity: op, clippingPlanes: clip,
        // Both faces only when cut open (to see inside the cut boxes); one face otherwise, so see-through layers stay clean.
        side: clip.length && op === 1 ? THREE.DoubleSide : THREE.FrontSide, depthWrite: op === 1, polygonOffset: l.kind === "oxide" || l.kind === "alox", polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const mesh = new THREE.InstancedMesh(unit, mat, bs.length);
      bs.forEach((b, i) => {
        p.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2 + lift(l));
        s.set(b.x1 - b.x0, b.y1 - b.y0, Math.max(1e-6, b.z1 - b.z0));
        mesh.setMatrixAt(i, m4.compose(p, q, s));
      });
      mesh.userData = { layer: l, boxes: bs };
      mesh.renderOrder = op < 1 ? 2 : 1;
      group.add(mesh);
      meshes.push(mesh);
    }
    group.scale.set(1, 1, st.E);
    // Keep the half away from the default camera (which looks along +y and +x), so the open face points at the viewer.
    if (st.cut === "x") plane.set(new THREE.Vector3(0, 1, 0), -cutAt());
    else if (st.cut === "y") plane.set(new THREE.Vector3(1, 0, 0), -cutAt());
    if (st.cut !== "none") addCaps(boxes, lift, unit);
    needs = true;
  }

  // The cut faces: each layer the plane passes through gets a thin solid face just on the kept side, so a cut layer
  // reads as solid (not as a hollow shell) and its thickness can be seen and hovered.
  function addCaps(boxes, lift, unit) {
    const axis = st.cut, at = cutAt(), eps = span() * 2e-4;
    const segs = QVFab3D.cut(boxes, axis, at);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const l of [...new Set(segs.map(x => x.layer))]) {
      const ss = segs.filter(x => x.layer === l);
      const mat = new THREE.MeshStandardMaterial({ color: f3Color(l), emissive: f3Color(l), emissiveIntensity: 0.25, metalness: 0.1, roughness: 0.6,
        transparent: l.kind === "resist" || l.kind === "oxide", opacity: l.kind === "resist" ? 0.5 : l.kind === "oxide" ? 0.6 : 1, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(unit, mat, ss.length);
      ss.forEach((x, i) => {
        const z = (x.z0 + x.z1) / 2 + lift(l), dz = Math.max(1e-6, x.z1 - x.z0), c = (x.a0 + x.a1) / 2, w = x.a1 - x.a0;
        if (axis === "x") { p.set(c, at + eps / 2, z); s.set(w, eps, dz); } else { p.set(at + eps / 2, c, z); s.set(eps, w, dz); }
        mesh.setMatrixAt(i, m4.compose(p, q, s));
      });
      mesh.userData = { layer: l, cap: true };
      mesh.renderOrder = 3;
      group.add(mesh);
      meshes.push(mesh);
    }
  }

  // Camera: a target point, a distance and two angles, eased toward their goals.
  function goalFor(view) {
    const sc = st.model.scopes[view], c = [(sc.x0 + sc.x1) / 2, (sc.y0 + sc.y1) / 2];
    return { tx: c[0], ty: c[1], tz: 0, r: Math.max(sc.x1 - sc.x0, sc.y1 - sc.y0) * (view === "junction" ? 0.8 : 1.25), th: -Math.PI / 2 - 0.45,
      // The junction view looks down more steeply, so the resist walls of "step by step" do not hide the junction.
      ph: view === "junction" ? 0.62 : 0.95 };
  }
  function place() {
    if (!cam) return;
    const k = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0.18;
    let moving = false;
    for (const key of ["tx", "ty", "tz", "r", "th", "ph"]) {
      const d = cam.goal[key] - cam[key];
      if (Math.abs(d) > (key === "r" ? cam.goal.r * 1e-4 : 1e-5 * (key.startsWith("t") ? cam.goal.r : 1))) { cam[key] += d * k; moving = true; } else cam[key] = cam.goal[key];
    }
    camera.position.set(cam.tx + cam.r * Math.sin(cam.ph) * Math.cos(cam.th), cam.ty + cam.r * Math.sin(cam.ph) * Math.sin(cam.th), cam.tz + cam.r * Math.cos(cam.ph));
    camera.near = cam.r / 500; camera.far = cam.r * 50;
    camera.updateProjectionMatrix();
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    if (moving) needs = true;
  }
  function controlsFor(el) {
    const ptrs = new Map();
    let drag = null, pinch = null;
    el.addEventListener("pointerdown", e => { el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2, moved: false };
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } tip.hidden = true; });
    el.addEventListener("pointermove", e => {
      if (!ptrs.has(e.pointerId)) { hover(e); return; }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); cam.goal.r *= pinch / d; cam.r = cam.goal.r; pinch = d; needs = true; return; }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) {
        // Move the target in the ground plane: right with the camera's right vector, forward with its heading.
        const k = cam.r * 0.0016, rx = -Math.sin(cam.th), ry = Math.cos(cam.th), fx = -Math.cos(cam.th), fy = -Math.sin(cam.th);
        cam.goal.tx += -dx * k * rx + dy * k * fx;
        cam.goal.ty += -dx * k * ry + dy * k * fy;
      } else {
        cam.goal.th -= dx * 0.006;
        cam.goal.ph = Math.max(0.05, Math.min(1.55, cam.goal.ph - dy * 0.006));
      }
      Object.assign(cam, cam.goal, { goal: cam.goal });
      needs = true;
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (drag && !drag.moved && e.type === "pointerup") pick(e); if (!ptrs.size) drag = null; };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { if (!drag) tip.hidden = true; });
    el.addEventListener("contextmenu", e => e.preventDefault());
    el.addEventListener("wheel", e => { e.preventDefault(); cam.goal.r = Math.max(span() / 60, Math.min(span() * 6, cam.goal.r * Math.exp(e.deltaY * 0.0012))); needs = true; }, { passive: false });
    canvasBox.addEventListener("keydown", e => {
      const k = { ArrowLeft: ["th", 0.1], ArrowRight: ["th", -0.1], ArrowUp: ["ph", -0.08], ArrowDown: ["ph", 0.08] }[e.key];
      if (k) { e.preventDefault(); cam.goal[k[0]] += k[1]; cam.goal.ph = Math.max(0.05, Math.min(1.55, cam.goal.ph)); needs = true; }
      if (e.key === "+" || e.key === "=") { cam.goal.r *= 0.85; needs = true; }
      if (e.key === "-") { cam.goal.r /= 0.85; needs = true; }
    });
  }

  // Hover and click: which layer is under the pointer (ignoring what the cut has removed).
  const ray = () => new THREE.Raycaster();
  function hit(e) {
    if (!renderer) return null;
    const r = renderer.domElement.getBoundingClientRect();
    const rc = ray();
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = rc.intersectObjects(meshes, false).filter(x => st.cut === "none" || plane.distanceToPoint(x.point) >= -1e-9);
    return hits[0] ? hits[0].object.userData.layer : null;
  }
  let hoverRaf = 0;
  function hover(e) {
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const l = hit(e);
      if (!l) { tip.hidden = true; return; }
      tip.innerHTML = layerTip(l) + `<br><span class="tip-muted">Click to show its step above</span>`;
      tip.hidden = false;
      const r = canvasBox.getBoundingClientRect();
      tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - 290)}px`;
      tip.style.top = `${e.clientY - r.top - 10}px`;
    });
  }
  function pick(e) { const l = hit(e); if (l && onStep) onStep(l.step); }
  function layerTip(l) {
    const extra = l.id === "barrier" || l.id === "al2" ? `<br>Junction area here ${esc(fmt(QVFab3D.union(st.model.junctionArea).reduce((a, r) => a + QVFab3D.area(r), 0), 3))} µm² (illustrative ${esc(st.model.method)} geometry)` : "";
    return `<b>${esc(l.name)}</b><br>${esc(l.material)}<br>${esc(f3Thick(l))}<br>Made in step ${esc(f3StepName(l.step))}${l.until < 99 ? `, removed in step ${esc(f3StepName(l.until))}` : ""}${extra}`;
  }

  // ---------------------------------------------------------------- cross-section (SVG)
  function drawSection() {
    const sc = scope(), axis = st.cut === "y" ? "y" : "x", at = cutAt();
    const lo = axis === "x" ? sc.x0 : sc.y0, hi = axis === "x" ? sc.x1 : sc.y1;
    // Its own vertical scale: the tallest stack fills the drawing, and layers thinner than 1/60 of it are drawn at that.
    const raw = QVFab3D.stack(st.model, { step: st.follow ? st.step : null }).filter(b => !st.hidden.has(b.layer.id));
    const zTop = Math.max(0.01, ...QVFab3D.cut(raw, axis, at, lo, hi).filter(s => s.layer.kind !== "substrate").map(s => s.z1));
    const minT = zTop / 60;
    const boxes = QVFab3D.stack(st.model, { step: st.follow ? st.step : null, minT, subT: zTop * 0.35 }).filter(b => !st.hidden.has(b.layer.id));
    const segs = QVFab3D.cut(boxes, axis, at, lo, hi);
    const W = 900, H = 260, ml = 64, mr = 16, mt = 14, mb = 40;
    const z1 = Math.max(...segs.map(s => s.z1), zTop), z0 = -zTop * 0.35;
    const X = a => ml + (a - lo) / (hi - lo) * (W - ml - mr), Y = z => mt + (z1 - z) / (z1 - z0) * (H - mt - mb);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "f3-svg", role: "img", "aria-label": `Cross-section along ${axis} at ${fmt(at)} µm` });
    const host = h("div.f3-svg-host", {}, svg);
    const bind = attachTip(host);
    for (const v of axisTicks(lo, hi, false)) {
      svg.append(svgEl("line", { x1: X(v), x2: X(v), y1: H - mb, y2: H - mb + 4, class: "axis" }));
      svg.append(svgEl("text", { x: X(v), y: H - mb + 16, class: "tick", "text-anchor": "middle" }, tickText(v)));
    }
    svg.append(svgEl("text", { x: (W + ml) / 2, y: H - 4, class: "label", "text-anchor": "middle" }, `${axis} (µm), cut at ${axis === "x" ? "y" : "x"} = ${fmt(at, 4)} µm`));
    for (const v of axisTicks(0, z1, false)) {
      svg.append(svgEl("line", { x1: ml - 4, x2: ml, y1: Y(v), y2: Y(v), class: "axis" }));
      svg.append(svgEl("text", { x: ml - 7, y: Y(v) + 4, class: "tick", "text-anchor": "end" }, nm(v).replace(" ", " ")));
    }
    const order = s => (s.layer.kind === "substrate" ? 0 : 1);
    segs.sort((a, b) => order(a) - order(b) || a.z0 - b.z0).forEach(s => {
      const r = svgEl("rect", { x: X(s.a0), y: Y(s.z1), width: Math.max(0.6, X(s.a1) - X(s.a0)), height: Math.max(1, Y(s.z0) - Y(s.z1)), fill: f3Color(s.layer),
        "fill-opacity": f3Opacity(s.layer), class: `f3-seg ${s.layer.kind}` });
      bind(r, layerTip(s.layer), s.layer.name);
      svg.append(r);
    });
    // The substrate continues far below: a break mark.
    svg.append(svgEl("path", { d: `M${ml},${H - mb - 6} l12,-6 l12,6 l12,-6`, class: "f3-break" }));
    const present = [...new Set(segs.map(s => s.layer))];
    section.replaceChildren(host,
      h("div.legend", {}, present.map(l => h("span", {}, h("i", { style: `background:${f3Color(l)};opacity:${f3Opacity(l)}` }), l.name))),
      h("p.small.muted", {}, `The model cut along the line shown in the 3D view${st.cut === "none" ? " (choose a cut above to open the 3D model there)" : ""}. Lateral scale in µm across the `,
        h("b", {}, F3_VIEWS[st.view][0].toLowerCase()), ` view, heights in their own scale: layers thinner than ${nm(minT)} are drawn at ${nm(minT)}, and the substrate is cut short. Hover over a layer for what it is.`));
  }

  // ---------------------------------------------------------------- controls and legend
  function drawControls() {
    const sc = scope(), axis = st.cut === "y" ? "y" : "x";
    const lo = axis === "x" ? sc.y0 : sc.x0, hi = axis === "x" ? sc.y1 : sc.x1;
    const chips = (name, opts, cur, fn) => h("div.chips", { role: "group", "aria-label": name }, opts.map(([v, label, title]) =>
      h("button.chip", { type: "button", title: title || null, "aria-pressed": v === cur ? "true" : "false", onclick: () => fn(v) }, label)));
    const range = (label, min, max, stepv, val, fn, fmtv) => {
      const out = h("output", {}, fmtv(val));
      const inp = h("input", { type: "range", min, max, step: stepv, value: val, "aria-label": label, oninput: e => { out.textContent = fmtv(+e.target.value); fn(+e.target.value); } });
      return h("label.f3-range", {}, h("span", {}, label), inp, out);
    };
    controls.replaceChildren(
      h("div.f3-row", {},
        chips("View", Object.entries(F3_VIEWS).map(([k, [label]]) => [k, label]), st.view, v => { st.view = v; st.E = F3_VIEWS[v][1]; st.at = null; cam.goal = goalFor(v); refresh(); }),
        chips("Show", [["done", "Finished chip"], ["follow", "Build it step by step", "Follow the process steps above, with resists and lift-off"]], st.follow ? "follow" : "done", v => { st.follow = v === "follow"; refresh(); }),
        chips("Cut", [["none", "No cut"], ["x", "Cut along x"], ["y", "Cut along y"]], st.cut, v => { st.cut = v; st.at = null; refresh(); })),
      h("div.f3-row", {},
        range("Height ×", 1, Math.log10(1000), 0.01, Math.log10(st.E), v => { st.E = 10 ** v; rebuild(); drawSection(); }, v => `×${fmt(10 ** v, 2)}`),
        range("Pull layers apart", 0, 1, 0.01, st.explode, v => { st.explode = v; rebuild(); }, v => `${Math.round(v * 100)} %`),
        st.cut !== "none" ? range(`Cut position (${axis === "x" ? "y" : "x"}, µm)`, lo, hi, (hi - lo) / 400, cutAt(), v => { st.at = v; rebuild(); drawSection(); }, v => fmt(v, 4)) : null,
        h("button.link", { type: "button", onclick: () => { cam.goal = goalFor(st.view); needs = true; } }, "Reset the camera")));
  }
  function drawLegend() {
    const layers = st.model.layers.filter(l => (st.follow ? l.step <= (st.step ?? 99) && (st.step ?? 99) < l.until : l.until === 99));
    legend.replaceChildren(h("h4", {}, st.follow ? `After step ${f3StepName(st.step ?? 0)}` : "Layers of the finished chip"),
      h("ul", {}, layers.map(l => h("li", {},
        h("label", {}, h("input", { type: "checkbox", checked: !st.hidden.has(l.id), onchange: e => { if (e.target.checked) st.hidden.delete(l.id); else st.hidden.add(l.id); rebuild(); drawSection(); } }),
          h("i.f3-sw", { style: `background:${f3Color(l)};opacity:${Math.max(0.6, f3Opacity(l))}` }), h("span", {}, h("b", {}, l.name), h("small", {}, `${l.material} · ${f3Thick(l)}`)),
          h("button.link.f3-step", { type: "button", title: "Show this step above", onclick: e => { e.preventDefault(); onStep?.(l.step); } }, `step ${l.step + 1}`))))),
      h("p.small.muted", {}, "Untick a layer to see what is under it."));
  }
  function refresh() { drawControls(); drawLegend(); rebuild(); drawSection(); }

  // ---------------------------------------------------------------- public
  const api = {
    el: wrap,
    setDevice(d, label) {
      st.model = QVFab3D.layout(f3Spec(d));
      st.label = label;
      st.hidden.clear();
      const g = goalFor(st.view);
      cam = { ...g, goal: { ...g } };
      const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
      notes.textContent = `${label}, drawn as a ${st.model.geometry.replace(/_/g, " ")} qubit with a ${cap(st.model.method)} junction. ${st.model.notes.join(" ")} Pad sizes are ${d?.qubit?.pad_length_um ? "the stated ones" : "typical values, not stated"}, the resonator and feedline are generic, and heights are exaggerated (the Height slider). The junction is a thousand times smaller than the pads: use the Junction view.`;
      refresh();
    },
    setStep(i) { st.step = i; if (st.follow) refresh(); },
  };
  canvasBox.append(h("p.muted.f3-loading", {}, "Loading the 3D view..."));
  (window.THREE ? Promise.resolve() : loadScript("vendor/three-0.159.0.min.js"))
    .then(() => { canvasBox.querySelector(".f3-loading")?.remove(); if (initGL() && st.model) rebuild(); })
    .catch(() => { canvasBox.querySelector(".f3-loading")?.replaceWith(h("p.notice", {}, "The 3D library could not be loaded. The cross-section below still works.")); });
  return api;
}

/* LGCrystal • museum adaptation, 2026-12-26. Native frost, spring controls, window actions, search and layouts 05/08/10. */
(function(global){
"use strict";
  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function rubberBand(offset, limit = 24) {
    if (Math.abs(offset) < 0.01) return 0;
    const abs = Math.abs(offset);
    return Math.sign(offset) * ((abs * 0.28) / (1 + abs / (limit * 2.2)));
  }
  function sizeRimFactor(w, h) {
    const geom = Math.sqrt(Math.max(1, w * h));
    return clamp(0.38 + smoothstep(36, 220, geom) * 0.62, 0.38, 1.0);
  }
  function isReducedMotion() {
    return Boolean(
      global.LiquidGlass?.reducedMotion?.matches ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
  }

  // Native frost on controls. Exhibit lenses share the museum's Glasswork renderer.
  function attachGlassSurface(el, opts={}){
    let on=!!opts.active;
    const update=()=>{
      const radius=on ? opts.fallbackBlur : opts.idleMode==='none'?0:opts.idleBlur;
      el.style.setProperty('--lg-frost', (radius||0)+'px');
    };
    el.classList.add('lg-frost');
    update();
    return {setActive(next){if(on!==next){on=next;update()}},destroy(){el.classList.remove('lg-frost')}};
  }
  const C=global.LGCrystal={clamp,lerp,smoothstep,sizeRimFactor,rubberBand,isReducedMotion,attachGlassSurface};
  function attachSiblingGlass(el, opts = {}) {
    const C = global.LGCrystal;
    if (!el || !C || el.querySelector(':scope > .lg-glass-bg')) return;
    const bg = document.createElement('span');
    bg.className = 'lg-glass-bg lg-crystal-rim';
    bg.setAttribute('aria-hidden', 'true');
    el.prepend(bg);
    C.attachGlassSurface(bg, Object.assign({
      bezel: 12, pxStrength: 5.5, pxCa: 1.5, blur: 3, fallbackBlur: 14,
      lazy: true, idleMode: 'frost', idleBlur: 10,
    }, opts));
  }

  global.LGLayoutGlass={attachSiblingGlass};
  const ITEM_SELECTOR=':scope > button';
  function mount(container) {
    const C = global.LGCrystal;
    if (!container || container.__lgAutoShell || !C) return container && container.__lgAutoShell;


    const items = Array.from(container.querySelectorAll(ITEM_SELECTOR));
    if (!items.length) return null;

    const shellEl = document.createElement('span');
    shellEl.className = 'lg-sh__shell';
    shellEl.setAttribute('aria-hidden', 'true');

    const lensEl = document.createElement('span');
    lensEl.className = 'lg-sh__lens';
    lensEl.setAttribute('aria-hidden', 'true');

    container.prepend(shellEl);
    container.append(lensEl);

    let cachedRect = null;
    let cachedMetrics = [];

    function syncMetrics() {
      const cr = container.getBoundingClientRect();
      cachedRect = cr;
      const ox = cr.left + container.clientLeft;
      const oy = cr.top + container.clientTop;
      cachedMetrics = items.map((item) => {
        const ir = item.getBoundingClientRect();
        return { x: ir.left - ox, y: ir.top - oy, w: ir.width, h: ir.height };
      });
    }
    syncMetrics();

    let activeIndex = items.findIndex((el) =>
      el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-current') === 'page' ||
      (el.hasAttribute('data-active') && el.dataset.active !== 'false')
    );
    if (activeIndex < 0) activeIndex = 0;

    const pillSurface = C.attachGlassSurface(lensEl, {
      bezel: 8, pxStrength: 0, pxCa: 0, blur: 0, brightVar: '--lg-pill-b', satVar: '--lg-pill-s', fallbackBlur: 0, active: false, idleMode: 'none',
    });

    const state = {
      x: 0, y: 0, w: 0, h: 0, tx: 0, ty: 0, tw: 0, th: 0,
      vx: 0, vy: 0, vw: 0, vh: 0, lift: 0, tLift: 0, vLift: 0,
      squish: 0, vSquish: 0, hx: 50, hy: 0, lastStr: -1, lastCa: -1, raf: 0, lastTime: 0,
    };
    const drag = { active: false, moved: false, pointerId: -1, downIndex: -1, startX: 0, lastX: 0, lastT: 0, vx: 0, grabOffsetX: 0, suppressClick: false };

    function widthAt(pos, metrics) {
      if (metrics.length < 2) return metrics[0].w;
      if (pos <= metrics[0].x) return metrics[0].w;
      if (pos >= metrics[metrics.length - 1].x) return metrics[metrics.length - 1].w;
      let i = 0;
      while (i < metrics.length - 2 && pos > metrics[i + 1].x) i++;
      return C.lerp(metrics[i].w, metrics[i + 1].w, C.clamp((pos - metrics[i].x) / (metrics[i + 1].x - metrics[i].x || 1), 0, 1));
    }
    function nearestByCenter(cx, metrics) {
      let best = activeIndex, bestD = Infinity;
      for (let i = 0; i < metrics.length; i++) {
        const d = Math.abs(cx - (metrics[i].x + metrics[i].w / 2));
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }
    const setFocused = (idx) => items.forEach((el, i) => { el.dataset.lgFocused = String(i===idx);el.setAttribute('aria-pressed',String(i===idx)); });

    function applyGeometry() {
      const flight = C.clamp(Math.abs(state.vx) / 900, 0, 1);
      const liftV = C.clamp(Math.max(state.lift, flight * 0.72), 0, 1);
      const stretchX = C.clamp(Math.abs(state.vx) * 0.018, 0, 16);
      const w = Math.max(24, state.w + stretchX + state.lift * 8 + state.squish * 3.0);
      const h = Math.max(22, state.h - stretchX * 0.20 + state.lift * 5 - state.squish * 1.8);
      const x = state.x - (w - state.w) / 2 + C.clamp(state.vx * 0.004, -3, 3);
      const y = state.y - (h - state.h) / 2;
      const r = h / 2;

      const tf = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      shellEl.style.width = `${w.toFixed(2)}px`;
      shellEl.style.height = `${h.toFixed(2)}px`;
      shellEl.style.borderRadius = `${r.toFixed(2)}px`;
      shellEl.style.transform = tf;
      shellEl.style.setProperty('--lg-lift', liftV.toFixed(3));
      shellEl.style.setProperty('--lg-hx', `${state.hx.toFixed(1)}%`);
      shellEl.style.setProperty('--lg-hy', `${state.hy.toFixed(1)}%`);
      shellEl.style.setProperty('--lg-rim-k', C.sizeRimFactor(w, h).toFixed(3));

      lensEl.style.width = `${w.toFixed(2)}px`;
      lensEl.style.height = `${h.toFixed(2)}px`;
      lensEl.style.borderRadius = `${r.toFixed(2)}px`;
      lensEl.style.transform = tf;
      lensEl.style.opacity = C.smoothstep(0.03, 0.28, liftV).toFixed(3);
    }

    function integrate(dt) {
      const kP = drag.active && drag.moved ? 760 : 340;
      const cP = drag.active && drag.moved ? 48 : 23;
      const kS = drag.active && drag.moved ? 640 : 380;
      const cS = drag.active && drag.moved ? 42 : 26;
      state.vx += (-kP * (state.x - state.tx) - cP * state.vx) * dt;
      state.vy += (-kP * (state.y - state.ty) - cP * state.vy) * dt;
      state.x += state.vx * dt; state.y += state.vy * dt;
      state.vw += (-kS * (state.w - state.tw) - cS * state.vw) * dt;
      state.vh += (-kS * (state.h - state.th) - cS * state.vh) * dt;
      state.w += state.vw * dt; state.h += state.vh * dt;
      state.vLift += (-480 * (state.lift - state.tLift) - 26 * state.vLift) * dt;
      state.lift += state.vLift * dt;
      state.vSquish += (-520 * state.squish - 19 * state.vSquish) * dt;
      state.squish += state.vSquish * dt;
    }

    function tick(now) {
      let rem = Math.min(0.08, (now - state.lastTime) / 1000 || 1 / 60);
      state.lastTime = now;
      while (rem > 1e-6) { const dt = Math.min(1 / 120, rem); integrate(dt); rem -= dt; }
      if (Math.abs(state.x - state.tx) < 0.05 && Math.abs(state.vx) < 0.25 && Math.abs(state.lift - state.tLift) < 0.004 && Math.abs(state.vLift) < 0.02 && Math.abs(state.squish) < 0.004 && Math.abs(state.vSquish) < 0.02) {
        state.x = state.tx; state.y = state.ty; state.w = state.tw; state.h = state.th;
        state.vx = state.vy = state.vw = state.vh = state.vLift = state.squish = state.vSquish = 0;
        state.lift = state.tLift; state.raf = 0;
        applyGeometry();
        if (!drag.active) pillSurface?.setActive(false);
        return;
      }
      applyGeometry(); state.raf = requestAnimationFrame(tick);
    }
    const wake = () => {
      if(C.isReducedMotion()){select(activeIndex,{immediate:true});return;}
      pillSurface?.setActive(true);
      if (!state.raf) { state.lastTime = performance.now(); state.raf = requestAnimationFrame(tick); }
    };

    function select(idx, { immediate = false, emit = false, impulseX = 0, squishImpulse = 0 } = {}) {
      if (idx < 0 || idx >= items.length) return;
      const changed = idx !== activeIndex;
      activeIndex = idx; setFocused(idx);
      const m = cachedMetrics[idx] || (syncMetrics(), cachedMetrics[idx]);
      state.tx = m.x; state.ty = m.y; state.tw = m.w; state.th = m.h;
      if (immediate || C.isReducedMotion()) {
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        state.x = m.x; state.y = m.y; state.w = m.w; state.h = m.h;
        state.vx = state.vy = state.vw = state.vh = state.vLift = state.squish = state.vSquish = 0;
        state.lift = state.tLift; applyGeometry();
        if (!drag.active) pillSurface?.setActive(false);
      } else {
        if (impulseX) state.vx += impulseX;
        state.vSquish += squishImpulse || (changed ? 0 : 2.0);
        wake();
      }
      if (emit && changed) {
        const el = items[idx];
        container.dispatchEvent(new CustomEvent('lg-change', { bubbles: true, detail: { index: idx, value: el.value || el.dataset.value || el.textContent.trim(), item: el } }));
      }
    }

    function updateSpotFromRect(clientX, clientY, cr) {
      if (!cr) return;
      state.hx = C.clamp(((clientX - (cr.left + container.clientLeft) - state.x) / Math.max(1, state.w)) * 100, 10, 90);
      state.hy = C.clamp(((clientY - (cr.top + container.clientTop) - state.y) / Math.max(1, state.h)) * 100, 10, 90);
    }

    container.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      syncMetrics();
      const cr = cachedRect;
      const px = e.clientX - (cr.left + container.clientLeft);
      const hitEl = e.target.closest('button');
      const hitIdx = hitEl && hitEl.parentElement === container ? items.indexOf(hitEl) : -1;
      drag.active = true; drag.moved = false; drag.pointerId = e.pointerId;
      drag.downIndex = hitIdx >= 0 ? hitIdx : nearestByCenter(px, cachedMetrics);
      drag.startX = px; drag.lastX = px; drag.lastT = performance.now(); drag.vx = 0; drag.suppressClick = false;
      drag.grabOffsetX = (px >= state.x && px <= state.x + state.w) ? px - state.x : cachedMetrics[drag.downIndex].w / 2;
      updateSpotFromRect(e.clientX, e.clientY, cr);
      state.tLift = 1; state.vSquish += 1.5; wake();
    });

    container.addEventListener('pointermove', (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const cr = cachedRect;
      if (!cr) return;
      updateSpotFromRect(e.clientX, e.clientY, cr);
      const px = e.clientX - (cr.left + container.clientLeft);
      const now = performance.now();
      drag.vx = C.lerp(drag.vx, (px - drag.lastX) / Math.max(0.004, (now - drag.lastT) / 1000), 0.35);
      drag.lastX = px; drag.lastT = now;
      if (!drag.moved && Math.abs(px - drag.startX) > 4) {
        drag.moved = true;
        try { container.setPointerCapture?.(e.pointerId); } catch (_) {}
      }
      if (drag.moved) {
        const metrics = cachedMetrics;
        let nextX = px - drag.grabOffsetX;
        const minX = metrics[0].x, maxX = metrics[metrics.length - 1].x;
        if (nextX < minX) nextX = minX + C.rubberBand(nextX - minX);
        else if (nextX > maxX) nextX = maxX + C.rubberBand(nextX - maxX);
        state.tx = nextX; state.tw = widthAt(nextX, metrics); state.ty = metrics[0].y; state.th = metrics[0].h;
        setFocused(nearestByCenter(nextX + state.tw / 2, metrics));
        wake();
      }
    });

    container.addEventListener('pointerup', (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const wasMoved = drag.moved, downIdx = drag.downIndex;
      const releaseVx = C.clamp(drag.vx * 0.35, -800, 800);
      drag.active = false; drag.moved = false; drag.pointerId = -1; drag.downIndex = -1;
      if (wasMoved) { try { container.releasePointerCapture?.(e.pointerId); } catch (_) {} }
      state.tLift = 0; drag.suppressClick = true; setTimeout(() => { drag.suppressClick = false; }, 80);
      if (wasMoved) {
        select(nearestByCenter(state.tx + state.tw / 2 + drag.vx * 0.08, cachedMetrics), { emit: true, impulseX: releaseVx, squishImpulse: 1.6 });
      } else if (downIdx >= 0) {
        const dir = downIdx > activeIndex ? 1 : downIdx < activeIndex ? -1 : 0;
        select(downIdx, { emit: true, impulseX: dir * 130, squishImpulse: dir ? 1.1 : 2.0 });
      } else wake();
    });

    container.addEventListener('pointercancel', () => { drag.active = false; drag.moved = false; drag.pointerId = -1; state.tLift = 0; select(activeIndex); });
    container.addEventListener('click', (e) => { if (drag.suppressClick) { e.preventDefault(); e.stopPropagation(); drag.suppressClick = false; } }, true);
    items.forEach((el, idx) => el.addEventListener('click', () => { if (!drag.suppressClick) select(idx, { emit: true }); }));
    container.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (activeIndex + step + items.length) % items.length;
      select(next, { emit: true }); items[next].focus();
    });

    const ro = new ResizeObserver(() => { syncMetrics(); select(activeIndex, { immediate: true }); });
    ro.observe(container);
    document.fonts?.ready.then(() => { syncMetrics(); select(activeIndex, { immediate: true }); });

    select(activeIndex, { immediate: true });
    container.__lgAutoShell = { select, refresh: () => { syncMetrics(); applyGeometry(); }, destroy() { if (state.raf) cancelAnimationFrame(state.raf); ro.disconnect(); pillSurface?.destroy(); } };
    return container.__lgAutoShell;
  }


  global.LGAutoShell={mount};
  function mountSwitch(host) {
    const C = global.LGCrystal;
    if (!host || host.__lgSwitch || !C) return host && host.__lgSwitch;
    const input = host.querySelector('input[type="checkbox"]');
    if (!input) return null;


    input.classList.add('lg-sw__input');
    input.setAttribute('role', 'switch');

    const control = document.createElement('span');
    control.className = 'lg-sw__control';

    const trackEl = document.createElement('span');
    trackEl.className = 'lg-sw__track';

    const thumbEl = document.createElement('span');
    thumbEl.className = 'lg-sw__thumb lg-crystal-rim';
    thumbEl.setAttribute('aria-hidden', 'true');

    control.append(trackEl, thumbEl);
    input.insertAdjacentElement('afterend', control);

    const thumbSurface = C.attachGlassSurface(thumbEl, {
      bezel: 7, pxStrength: 6.0, pxCa: 1.9, blur: 1.8, idleMode: 'frost', idleBlur: 3, active: false, fallbackBlur: 6,
    });

    const state = {
      p: input.checked ? 1 : 0,
      tp: input.checked ? 1 : 0,
      vp: 0,
      lift: 0, tLift: 0, vLift: 0,
      overX: 0, tOverX: 0,
      raf: 0, lastTime: 0,
    };
    const drag = { active: false, moved: false, pointerId: -1, startX: 0, suppressClick: false, trackRect: null };

    function syncAttrs() {
      host.dataset.checked = input.checked ? 'true' : 'false';
      host.dataset.disabled = input.disabled ? 'true' : 'false';
    }

    function applyGeometry() {
      const trackW = 62;
      const trackH = 32;
      const liftC = C.clamp(state.lift, 0, 1);
      const speed = Math.abs(state.vp);
      const stretch = C.clamp(speed * 2.4, 0, 10) + Math.abs(state.overX) * 0.4;

      const w = C.lerp(34, 46, liftC) + stretch;
      const h = C.lerp(26, 36, liftC) - stretch * 0.2;
      const minC = 17;
      const maxC = trackW - 17;
      const cx = C.lerp(minC, maxC, state.p) + state.overX * 0.4;
      const left = cx - w / 2;
      const top = trackH / 2 - h / 2;
      const r = h / 2;

      control.style.setProperty('--p', C.clamp(state.p, 0, 1).toFixed(4));
      control.style.setProperty('--lift', liftC.toFixed(3));

      thumbEl.style.width = `${w.toFixed(2)}px`;
      thumbEl.style.height = `${h.toFixed(2)}px`;
      thumbEl.style.borderRadius = `${r.toFixed(2)}px`;
      thumbEl.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;

      const refracting = liftC > 0.05;
      thumbSurface?.setActive(refracting);

    }

    function tick(now) {
      let rem = Math.min(0.08, (now - state.lastTime) / 1000 || 1 / 60);
      state.lastTime = now;
      while (rem > 1e-6) {
        const dt = Math.min(1 / 120, rem);
        const kP = drag.active && drag.moved ? 780 : 380;
        const cP = drag.active && drag.moved ? 48 : 26;
        state.vp += (-kP * (state.p - state.tp) - cP * state.vp) * dt;
        state.p += state.vp * dt;
        state.vLift += (-480 * (state.lift - state.tLift) - 26 * state.vLift) * dt;
        state.lift += state.vLift * dt;
        state.overX = C.lerp(state.overX, state.tOverX, Math.min(1, dt * 16));
        rem -= dt;
      }
      if (
        Math.abs(state.p - state.tp) < 0.002 && Math.abs(state.vp) < 0.01 &&
        Math.abs(state.lift - state.tLift) < 0.004 && Math.abs(state.vLift) < 0.02 &&
        Math.abs(state.overX - state.tOverX) < 0.05
      ) {
        state.p = state.tp; state.vp = 0; state.lift = state.tLift; state.vLift = 0; state.overX = state.tOverX; state.raf = 0;
        applyGeometry();
        return;
      }
      applyGeometry();
      state.raf = requestAnimationFrame(tick);
    }

    function wake() {
      if (C.isReducedMotion()) { state.p = state.tp; state.lift = state.tLift; state.overX = 0; applyGeometry(); return; }
      if (!state.raf) { state.lastTime = performance.now(); state.raf = requestAnimationFrame(tick); }
    }

    control.addEventListener('pointerdown', (e) => {
      if (input.disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
      drag.active = true; drag.moved = false; drag.pointerId = e.pointerId; drag.startX = e.clientX;
      drag.trackRect = control.getBoundingClientRect();
      state.tLift = 1; wake();
    });

    control.addEventListener('pointermove', (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      if (!drag.moved && Math.abs(e.clientX - drag.startX) > 4) {
        drag.moved = true;
        try { control.setPointerCapture?.(e.pointerId); } catch (_) {}
      }
      if (drag.moved) {
        const rect = drag.trackRect || control.getBoundingClientRect();
        const raw = (e.clientX - (rect.left + 17)) / 28;
        if (raw < 0) state.tOverX = C.rubberBand(raw * 28, 12);
        else if (raw > 1) state.tOverX = C.rubberBand((raw - 1) * 28, 12);
        else state.tOverX = 0;
        state.tp = C.clamp(raw, 0, 1);
        wake();
      }
    });

    control.addEventListener('pointerup', (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      const wasMoved = drag.moved;
      drag.active = false; drag.moved = false; drag.pointerId = -1; drag.trackRect = null;
      if (wasMoved) { try { control.releasePointerCapture?.(e.pointerId); } catch (_) {} }
      state.tLift = 0; state.tOverX = 0;
      drag.suppressClick = true; setTimeout(() => { drag.suppressClick = false; }, 80);

      const nextChecked = wasMoved ? state.tp >= 0.5 : !input.checked;
      const changed = nextChecked !== input.checked;
      input.checked = nextChecked;
      state.tp = nextChecked ? 1 : 0;
      syncAttrs();
      if (changed) input.dispatchEvent(new Event('change', { bubbles: true }));
      wake();
    });

    control.addEventListener('pointercancel', () => {
      drag.active = false; drag.moved = false; drag.pointerId = -1; drag.trackRect = null;
      state.tLift = 0; state.tOverX = 0; state.tp = input.checked ? 1 : 0; wake();
    });

    host.addEventListener('click', (e) => {
      if (drag.suppressClick) { e.preventDefault(); e.stopPropagation(); drag.suppressClick = false; }
    }, true);

    input.addEventListener('change', () => { state.tp = input.checked ? 1 : 0; syncAttrs(); wake(); });

    syncAttrs();
    applyGeometry();
    const api = {
      host, input, sync(){state.tp=input.checked?1:0; syncAttrs();wake();},
      destroy() { if (state.raf) cancelAnimationFrame(state.raf); thumbSurface?.destroy(); },
    };
    host.__lgSwitch = api;
    return api;
  }

  global.LGCheckboxGlass={mountSwitch};
  function mountTrafficLights(host) {
    const C = global.LGCrystal;
    if (!host || host.__lgTrafficLights || !C) return host && host.__lgTrafficLights;


    const makeBtn = (action, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lg-tl__btn';
      b.dataset.action = action;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.appendChild(document.createElement('i'));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        host.dispatchEvent(new CustomEvent('lg-window-action', {
          bubbles: true,
          detail: { action },
        }));
      });
      return b;
    };

    const btnClose = makeBtn('close', '关闭');
    const btnMin = makeBtn('minimize', '最小化');
    const btnZoom = makeBtn('zoom', '缩放');
    host.replaceChildren(btnClose, btnMin, btnZoom);

    let surface = null;
    if (host.dataset.glass === 'true') {
      host.classList.add('lg-crystal-rim');
      surface = C.attachGlassSurface(host, {
        bezel: 7, pxStrength: 4.5, pxCa: 1.3, blur: 2, fallbackBlur: 10,
        lazy: true, idleMode: 'frost', idleBlur: 6,
      });
    }

    const api = {
      setInactive(flag) { host.dataset.inactive = flag ? 'true' : 'false'; },
      setZoomed(flag){btnZoom.setAttribute('aria-pressed',String(flag));btnZoom.title=flag?'恢复大小':'放大预览';btnZoom.setAttribute('aria-label',btnZoom.title);},
      destroy() { surface?.destroy(); },
    };
    host.__lgTrafficLights = api;
    return api;
  }


  global.LGWindowGlass={mountTrafficLights};

  // One release listener for dynamic buttons, including controls removed during a press.
  function press(el){
    let p = 0, tp = 0, vp = 0, raf = 0, last = 0;
    function render() {
      const c = C.clamp(p, 0, 1.3);
      el.style.setProperty('--lg-press', c.toFixed(3));
      el.style.scale = (1+p*.05)+' '+(1+p*.04);
    }
    function tick(now) {
      let rem = Math.min(0.08, (now - last) / 1000 || 1 / 60);
      last = now;
      while (rem > 1e-6) { const dt = Math.min(1 / 120, rem); vp += (-460 * (p - tp) - 21 * vp) * dt; p += vp * dt; rem -= dt; }
      if (Math.abs(p - tp) < 0.002 && Math.abs(vp) < 0.01) { p = tp; vp = 0; raf = 0; render(); return; }
      render(); raf = requestAnimationFrame(tick);
    }
    const wake = () => { if (C.isReducedMotion()) { p = tp; render(); return; } if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };

    return hit=>{tp=hit?1:0;vp+=hit?2.2:-1.4;wake()};
  }
  const controls=new WeakMap(),down=new Map();
  document.addEventListener('pointerdown',e=>{
    const el=e.target.closest('[data-lg-button]');
    if(!el||el.disabled||e.button!==0||isReducedMotion())return;
    if(!controls.has(el))controls.set(el,press(el));
    down.set(e.pointerId,el);controls.get(el)(true);
  },true);
  function release(e){const el=down.get(e.pointerId);if(el){controls.get(el)(false);down.delete(e.pointerId)}}
  for(const type of ['pointerup','pointercancel'])global.addEventListener(type,release,true);
  global.addEventListener('blur',()=>{for(const el of down.values())controls.get(el)(false);down.clear()});
  function mountInput(host) {
    const C = global.LGCrystal;
    if (!host || host.__lgInput || !C) return;

    host.classList.add('lg-crystal-rim');

    const field=host.querySelector('input');
    field.classList.add('lg-in__field');
    const clear=document.createElement('button');
    clear.type='button';clear.className='lg-in__clear';clear.setAttribute('aria-label','清空项目名');
    clear.textContent='×';
    host.append(clear);
    C.attachGlassSurface(host,{idleBlur:10});
    function sync(){
      clear.hidden=!field.value;
      host.dataset.hasValue=String(!clear.hidden);
    }
    field.addEventListener('input',sync);
    clear.addEventListener('click',()=>{
      field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
    });
    sync();
    host.__lgInput={field,sync};
  }

  global.LGInputGlass={mountInput};
  {
  function mount(host) {
    if (!host || host.__lgAccordion) return host && host.__lgAccordion;


    const single = host.dataset.single === 'true';
    const items = Array.from(host.querySelectorAll(':scope > [data-acc-item]'));
    const entries = items.map((item, idx) => {
      const trigger = item.querySelector('[data-acc-trigger]');
      const body = item.querySelector('[data-acc-body]');
      if (!trigger || !body) return null;

      trigger.classList.add('lg-acc__trigger');
      const chev = document.createElement('i');
      chev.setAttribute('aria-hidden','true');
      chev.className='lg-acc__chev';
      trigger.appendChild(chev);

      const inner = document.createElement('div');
      inner.className = 'lg-acc__inner';
      while (body.firstChild) inner.appendChild(body.firstChild);
      body.classList.add('lg-acc__body');
      body.appendChild(inner);

      return { item, trigger, body, inner, idx };
    }).filter(Boolean);

    function applyState(entry, open) {
      entry.item.dataset.open = open ? 'true' : 'false';
      entry.body.inert=!open;
      entry.trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      entry.body.style.maxHeight = open ? `${entry.inner.scrollHeight + 4}px` : '0px';
    }

    entries.forEach((entry) => {
      applyState(entry, entry.item.dataset.open === 'true');
      entry.trigger.addEventListener('click', () => {
        const next = entry.item.dataset.open !== 'true';
        if (single && next) {
          entries.forEach((other) => { if (other !== entry) applyState(other, false); });
        }
        applyState(entry, next);
        host.dispatchEvent(new CustomEvent('lg-accordion-toggle', {
          bubbles: true,
          detail: { index: entry.idx, open: next, title: entry.trigger.textContent.trim() },
        }));
      });
    });

    const refresh = () => {
      entries.forEach((entry) => {
        if (entry.item.dataset.open === 'true') {
          entry.body.style.maxHeight = `${entry.inner.scrollHeight + 16}px`;
        }
      });
    };
    host.__lgAccordion = { entries, refresh, collapse:()=>entries.forEach(e=>applyState(e,false)) };
    return host.__lgAccordion;
  }

    global.LGAccordionGlass={mount};
  }
  {
  function mount(host) {
    const C = global.LGCrystal;
    if (!host || host.__lgProgress || !C) return;

    const fill = document.createElement('span');
    fill.className = 'lg-prg__fill';
    host.replaceChildren(fill);

    let val = C.clamp(parseFloat(host.dataset.value || '0'), 0, 100);
    let tv = val, vv = 0, raf = 0, last = 0;

    const render = () => { fill.style.width = `${C.clamp(val, 0, 100).toFixed(2)}%`; };
    function tick(now) {
      let rem = Math.min(0.08, (now - last) / 1000 || 1 / 60); last = now;
      while (rem > 1e-6) { const dt = Math.min(1 / 120, rem); vv += (-280 * (val - tv) - 24 * vv) * dt; val += vv * dt; rem -= dt; }
      if (Math.abs(val - tv) < 0.05 && Math.abs(vv) < 0.1) { val = tv; vv = 0; raf = 0; render(); return; }
      render(); raf = requestAnimationFrame(tick);
    }
    const set = (next, immediate = false) => {
      tv = C.clamp(Number(next), 0, 100);
      host.setAttribute('aria-valuenow', String(Math.round(tv)));
      if (immediate || C.isReducedMotion()) { val = tv; vv = 0; render(); return; }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };

    host.setAttribute('role', 'progressbar');
    host.setAttribute('aria-valuemin', '0');
    host.setAttribute('aria-valuemax', '100');
    set(val, true);
    host.__lgProgress = { set, get value() { return tv; } };
  }

    global.LGProgressGlass={mount};
  }
})(window);

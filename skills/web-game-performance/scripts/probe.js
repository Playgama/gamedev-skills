// A frame probe for any web game: per frame, the time between frames, the JS time spent in requestAnimationFrame
// callbacks, the WebGL draw calls and the triangles they drew, plus long tasks. Engine-agnostic: it wraps
// requestAnimationFrame and the WebGL draw functions, so it must load before the game creates its canvas context.
//
//   perf.mjs injects it into the page before any script runs.
//   On a real phone: copy it into the dev build and load it first (<script src="probe.js"></script> at the top of
//   <head>), open the game with ?perf in the URL, and read the overlay. Never ship it in a release build.
//
// window.__perf.report(warmupMs) summarizes the frames after the warm-up (shader compilation and first meshes);
// window.__perf.reset() starts over (a new scene, a before-and-after).
(() => {
  if (window.__perf) return;
  const now = () => performance.now();
  const frames = []; // { t, dt, js, calls, tris }
  let first = null, cur = null, prevT = null, longTasks = [];

  // every requestAnimationFrame callback of one frame gets the same timestamp: a new timestamp closes the frame
  const close = () => {
    if (!cur) return;
    if (!document.hidden) frames.push(cur);
    if (frames.length > 36000) frames.splice(0, 6000); // ten minutes at 60 fps
    cur = null;
  };
  const open = (t) => {
    close();
    if (first == null) first = t;
    cur = { t: t - first, dt: prevT == null ? 0 : t - prevT, js: 0, calls: 0, tris: 0 };
    prevT = t;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (!cur || prevT !== t) open(t);
    const frame = cur, s = now();
    try { cb(t); } finally { frame.js += now() - s; }
  });
  // a background tab freezes its frames: the gap must not count as one long frame
  document.addEventListener('visibilitychange', () => { close(); prevT = null; });

  // draw calls and triangles, counted on whichever frame is open (one multi-draw counts as one call)
  const TRI = 4, STRIP = 5, FAN = 6;
  const tris = (mode, count, inst = 1) => (mode === TRI ? Math.floor(count / 3) : mode === STRIP || mode === FAN ? Math.max(0, count - 2) : 0) * inst;
  const wrap = (proto, name, count) => {
    const fn = proto && proto[name];
    if (!fn) return;
    proto[name] = function (...a) {
      if (cur) { cur.calls++; cur.tris += count(a); }
      return fn.apply(this, a);
    };
  };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    const p = C && C.prototype;
    wrap(p, 'drawArrays', (a) => tris(a[0], a[2]));
    wrap(p, 'drawElements', (a) => tris(a[0], a[1]));
    wrap(p, 'drawArraysInstanced', (a) => tris(a[0], a[2], a[3]));
    wrap(p, 'drawElementsInstanced', (a) => tris(a[0], a[1], a[4]));
    wrap(p, 'drawRangeElements', (a) => tris(a[0], a[3]));
  }
  // WebGL 1's instancing lives on an extension object
  const getExt = window.WebGLRenderingContext && WebGLRenderingContext.prototype.getExtension;
  if (getExt) {
    WebGLRenderingContext.prototype.getExtension = function (name) {
      const ext = getExt.call(this, name);
      if (ext && name === 'ANGLE_instanced_arrays' && !ext.__perf) {
        ext.__perf = true;
        const p = Object.getPrototypeOf(ext);
        wrap(p, 'drawArraysInstancedANGLE', (a) => tris(a[0], a[2], a[3]));
        wrap(p, 'drawElementsInstancedANGLE', (a) => tris(a[0], a[1], a[4]));
      }
      return ext;
    };
  }
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) longTasks.push({ t: e.startTime - (first || 0), ms: e.duration }); })
      .observe({ type: 'longtask', buffered: true });
  } catch { /* no long-task timing in this browser */ }

  const pct = (xs, p) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
  };
  const r = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
  function report(warmupMs = 10000) {
    const fs = frames.filter((f) => f.t >= warmupMs && f.dt > 0);
    const dt = fs.map((f) => f.dt), js = fs.map((f) => f.js), calls = fs.map((f) => f.calls), tr = fs.map((f) => f.tris);
    const span = dt.reduce((a, b) => a + b, 0);
    const lt = longTasks.filter((x) => x.t >= warmupMs);
    return {
      warmup_ms: warmupMs, measured_ms: r(span, 0), frame_count: fs.length,
      fps_avg: span ? r((fs.length * 1000) / span) : null, fps_p10: dt.length ? r(1000 / pct(dt, 90)) : null,
      frame_time_p50_ms: r(pct(dt, 50)), frame_time_p95_ms: r(pct(dt, 95)), frame_time_p99_ms: r(pct(dt, 99)),
      frame_time_max_ms: r(dt.length ? Math.max(...dt) : null),
      frames_over_50ms: dt.filter((x) => x > 50).length, frames_over_100ms: dt.filter((x) => x > 100).length,
      js_p50_ms: r(pct(js, 50)), js_p95_ms: r(pct(js, 95)), js_max_ms: r(js.length ? Math.max(...js) : null),
      draw_calls_p50: pct(calls, 50), draw_calls_p95: pct(calls, 95), draw_calls_max: calls.length ? Math.max(...calls) : null,
      triangles_p50: pct(tr, 50), triangles_max: tr.length ? Math.max(...tr) : null,
      long_task_count: lt.length, long_task_max_ms: r(lt.length ? Math.max(...lt.map((x) => x.ms)) : null, 0),
      device_pixel_ratio: window.devicePixelRatio, viewport: `${innerWidth}x${innerHeight}`,
    };
  }
  function reset() { frames.length = 0; longTasks = []; first = null; cur = null; prevT = null; }
  window.__perf = { report, reset, get elapsed() { return prevT == null || first == null ? 0 : prevT - first; } };

  // ?perf in the URL: a small overlay with the numbers, for a real phone
  if (/[?&]perf\b/.test(location.search)) {
    const warm = +(new URLSearchParams(location.search).get('warmup') || 10) * 1000;
    const show = () => {
      let el = document.getElementById('__perf');
      if (!el && document.body) {
        el = Object.assign(document.createElement('div'), { id: '__perf' });
        el.style.cssText = 'position:fixed;left:4px;top:4px;z-index:2147483647;font:12px/1.35 monospace;color:#fff;' +
          'background:rgba(0,0,0,.7);padding:4px 6px;border-radius:4px;pointer-events:none;white-space:pre';
        document.body.appendChild(el);
      }
      if (!el) return;
      const e = window.__perf.elapsed;
      if (e < warm) { el.textContent = `warming up ${Math.ceil((warm - e) / 1000)} s`; return; }
      // the last five seconds, so a change shows up quickly
      const s = report(Math.max(warm, e - 5000));
      el.textContent = `${s.fps_avg} fps (p10 ${s.fps_p10})\nframe p95 ${s.frame_time_p95_ms} ms\nJS p50 ${s.js_p50_ms} / p95 ${s.js_p95_ms} ms\n` +
        `${s.draw_calls_p50} draw calls, ${s.triangles_p50} tris\nDPR ${s.device_pixel_ratio}`;
    };
    setInterval(show, 500);
  }
})();

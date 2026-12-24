/* Recap video: draws the year as scenes on a canvas and encodes them to MP4 (WebCodecs) or WebM (MediaRecorder). */
(() => {
'use strict';
const FPS = 30, XF = 0.4;
const INK = '#16142B';
const FD = '"Bricolage Grotesque","Avenir Next",system-ui,sans-serif';
const FB = '"Hanken Grotesk","Helvetica Neue",system-ui,sans-serif';
const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = t => 1 - Math.pow(1 - clamp01(t), 3);
const font = (w, px, fam) => w + ' ' + Math.round(px) + 'px ' + fam;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function wrap(ctx, text, maxW, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || ctx.measureText(t).width <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    lines[maxLines - 1] = last.replace(/\s+$/, '') + '…';
  }
  return lines;
}

function drawCheck(ctx, cx, cy, r, bg, fg) {
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = fg; ctx.lineWidth = r * 0.26; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r * 0.42, cy + r * 0.04); ctx.lineTo(cx - r * 0.1, cy + r * 0.36); ctx.lineTo(cx + r * 0.46, cy - r * 0.3); ctx.stroke();
}

function coverDraw(ctx, img, x, y, w, h) {
  const iw = img.width, ih = img.height;
  const s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawBoard(ctx, board, x, y, side, t) {
  const n = board.size, gap = side * 0.035, cell = (side - gap * (n - 1)) / n;
  const count = n * n, stagger = 1 / (count + 6);
  for (let i = 0; i < count; i++) {
    const a = ease((t - i * stagger) / 0.3);
    if (a <= 0) continue;
    const c = board.cells[i] || {};
    const cx = x + (i % n) * (cell + gap) + cell / 2, cy = y + Math.floor(i / n) * (cell + gap) + cell / 2;
    const s = cell * (0.6 + 0.4 * a);
    ctx.globalAlpha = a;
    ctx.fillStyle = c.done ? c.hue : 'rgba(255,255,255,.13)';
    rrect(ctx, cx - s / 2, cy - s / 2, s, s, s * 0.22); ctx.fill();
    if (c.done) drawCheck(ctx, cx, cy, s * 0.24, INK, c.hue);
  }
  ctx.globalAlpha = 1;
}

function boardScene(info, dur, headline) {
  return {
    dur,
    draw(ctx, t, W, H) {
      ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
      const u = Math.min(W, H), wide = W > H * 1.3;
      const tall = H > W * 1.3;
      const side = wide ? H * 0.62 : Math.min(W * 0.72, H * (tall ? 0.42 : 0.34));
      const bx = wide ? W * 0.08 : (W - side) / 2, by = wide ? (H - side) / 2 : H * (tall ? 0.13 : 0.085);
      drawBoard(ctx, info.board, bx, by, side, t / 1.3);
      const tx = wide ? bx + side + W * 0.06 : W * 0.08;
      const tw = wide ? W - tx - W * 0.06 : W * 0.84;
      let ty = wide ? H * 0.4 : by + side + u * 0.19;
      const a = ease((t - 0.35) / 0.6);
      ctx.globalAlpha = a; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#fff'; ctx.font = font(800, u * 0.19, FD);
      ctx.fillText(headline, tx, ty + (1 - a) * u * 0.02);
      ctx.font = font(700, u * 0.058, FD);
      const tl = wrap(ctx, info.title, tw, 2);
      ty += u * 0.085;
      tl.forEach(l => { ctx.fillText(l, tx, ty); ty += u * 0.068; });
      ctx.font = font(500, u * 0.04, FB); ctx.fillStyle = 'rgba(255,255,255,.74)';
      wrap(ctx, info.statLine, tw, 2).forEach(l => { ctx.fillText(l, tx, ty + u * 0.012); ty += u * 0.052; });
      if (info.prize) {
        ctx.font = font(600, u * 0.036, FB); ctx.fillStyle = '#FFB627';
        wrap(ctx, 'Prize: ' + info.prize, tw, 2).forEach(l => { ctx.fillText(l, tx, ty + u * 0.03); ty += u * 0.048; });
      }
      ctx.globalAlpha = 1;
    }
  };
}

function caption(ctx, item, cap, u, wide, counter) {
  const ds = u * 0.03, pillH = ds * 2.1, ts = u * (wide ? 0.06 : 0.064), ns = u * 0.038, g = u * 0.022;
  let maxT = wide ? 5 : 3, maxN = item.note ? (wide ? 4 : 2) : 0;
  ctx.font = font(700, ts, FD);
  let tl = wrap(ctx, item.text, cap.w, maxT);
  ctx.font = font(500, ns, FB);
  let nl = maxN ? wrap(ctx, item.note, cap.w, maxN) : [];
  const height = () => pillH + g + tl.length * ts * 1.14 + (nl.length ? g * 0.6 + nl.length * ns * 1.32 : 0);
  while (height() > cap.h && nl.length) nl.pop();
  while (height() > cap.h && maxT > 1) { maxT--; ctx.font = font(700, ts, FD); tl = wrap(ctx, item.text, cap.w, maxT); }
  let y = wide ? cap.y + Math.max(0, (cap.h - height()) / 2) : cap.y;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const label = String(item.date || '').toUpperCase() + (counter ? '   ' + counter : '');
  ctx.font = font(700, ds, FB);
  const pw = ctx.measureText(label).width + ds * 1.5;
  ctx.fillStyle = INK; rrect(ctx, cap.x, y, pw, pillH, pillH / 2); ctx.fill();
  ctx.fillStyle = item.hue; ctx.fillText(label, cap.x + ds * 0.75, y + pillH * 0.5 + ds * 0.36);
  y += pillH + g;
  ctx.fillStyle = INK; ctx.font = font(700, ts, FD);
  tl.forEach(l => { y += ts * 1.14; ctx.fillText(l, cap.x, y - ts * 0.24); });
  if (nl.length) {
    y += g * 0.6; ctx.font = font(500, ns, FB); ctx.globalAlpha = 0.82;
    nl.forEach(l => { y += ns * 1.32; ctx.fillText(l, cap.x, y - ns * 0.3); });
    ctx.globalAlpha = 1;
  }
}

function memoryScene(item, ph, k, n, dur) {
  let img = null;
  return {
    dur,
    async prepare() { if (!ph) return; try { img = await ph.load(); } catch (e) { img = null; } },
    dispose() { if (img && img.close) img.close(); img = null; },
    draw(ctx, t, W, H) {
      const u = Math.min(W, H), wide = W > H * 1.3, tall = H > W * 1.3, m = u * 0.07;
      ctx.fillStyle = item.hue; ctx.fillRect(0, 0, W, H);
      const box = wide ? { x: m, y: m, w: W * 0.6 - m, h: H - 2 * m }
        : { x: m, y: m * (tall ? 2 : 1.1), w: W - 2 * m, h: H * (tall ? 0.58 : 0.54) };
      const capY = box.y + box.h + m * 0.7;
      const cap = wide ? { x: W * 0.6 + m * 0.7, y: m, w: W * 0.4 - m * 1.7, h: H - 2 * m }
        : { x: m, y: capY, w: W - 2 * m, h: H - capY - m * 0.8 };
      const p = clamp01(t / dur), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      if (img) {
        const pad = u * 0.016;
        const s = Math.min((box.w - 2 * pad) / img.width, (box.h - 2 * pad) / img.height) * 0.95;
        const dw = img.width * s, dh = img.height * s;
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate((k % 2 ? 1 : -1) * 0.024 * (1 - 0.5 * p)); ctx.scale(1 + 0.04 * p, 1 + 0.04 * p);
        ctx.shadowColor = 'rgba(22,20,43,.3)'; ctx.shadowBlur = u * 0.045; ctx.shadowOffsetY = u * 0.014;
        ctx.fillStyle = '#fff'; rrect(ctx, -dw / 2 - pad, -dh / 2 - pad, dw + 2 * pad, dh + 2 * pad, u * 0.02); ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } else {
        drawCheck(ctx, cx, cy, Math.min(box.w, box.h) * (0.2 + 0.02 * ease(t / 0.5)), INK, item.hue);
      }
      caption(ctx, item, cap, u, wide, n > 1 ? (k + 1) + ' of ' + n : '');
    }
  };
}

function collageScene(thumbs, info, dur) {
  return {
    dur,
    draw(ctx, t, W, H) {
      ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
      const n = thumbs.length, u = Math.min(W, H), gap = Math.round(u * 0.01);
      const cols = Math.max(2, Math.ceil(Math.sqrt(n * W / H)));
      const rows = Math.max(Math.ceil(n / cols), Math.round(cols * H / W), 2);
      const cw = (W - gap * (cols + 1)) / cols, ch = (H - gap * (rows + 1)) / rows;
      const cells = cols * rows, stagger = 1.3 / cells;
      for (let i = 0; i < cells; i++) {
        const a = ease((t - i * stagger) / 0.4);
        if (a <= 0) continue;
        const x = gap + (i % cols) * (cw + gap), y = gap + Math.floor(i / cols) * (ch + gap);
        const s = 0.86 + 0.14 * a;
        ctx.save(); ctx.globalAlpha = a;
        ctx.translate(x + cw / 2, y + ch / 2); ctx.scale(s, s);
        rrect(ctx, -cw / 2, -ch / 2, cw, ch, u * 0.02); ctx.clip();
        coverDraw(ctx, thumbs[i % n], -cw / 2, -ch / 2, cw, ch);
        ctx.restore();
      }
      const v = ease((t - 1.9) / 0.6);
      if (v > 0) {
        ctx.fillStyle = 'rgba(22,20,43,' + (0.72 * v).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = v; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
        ctx.font = font(800, u * 0.2, FD); ctx.fillText(info.done + ' of ' + info.total, W / 2, H / 2 + (1 - v) * u * 0.02);
        ctx.font = font(700, u * 0.056, FD);
        let y = H / 2 + u * 0.09;
        wrap(ctx, info.title, W * 0.84, 2).forEach(l => { ctx.fillText(l, W / 2, y); y += u * 0.066; });
        ctx.font = font(500, u * 0.04, FB); ctx.fillStyle = 'rgba(255,255,255,.78)';
        ctx.fillText(info.statLine, W / 2, y + u * 0.008);
        ctx.globalAlpha = 1; ctx.textAlign = 'left';
      }
    }
  };
}

function makeThumb(img) {
  const c = document.createElement('canvas'); c.width = c.height = 420;
  coverDraw(c.getContext('2d'), img, 0, 0, 420, 420);
  return c;
}

function shape(items) {
  let base = 0;
  items.forEach(it => { const k = it.photos.length; base += k ? 2.8 + (k - 1) * 2.0 : 2.0; });
  const scale = base > 150 ? Math.max(0.5, 150 / base) : 1;
  return { scale, total: 3.0 + base * scale + 4.6 };
}
const estimate = items => Math.round(shape(items).total);

async function pickH264(W, H, bitrate) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window) || !window.Mp4Muxer) return null;
  for (const codec of ['avc1.640028', 'avc1.4D0028', 'avc1.42E028', 'avc1.42001F']) {
    const cfg = { codec, width: W, height: H, bitrate, framerate: FPS };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r && r.supported) return cfg; } catch (e) { /* try next */ }
  }
  return null;
}

function pickRecorderType() {
  if (!('MediaRecorder' in window)) return null;
  const types = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || null;
}

async function render(opts) {
  const { canvas, W, H, items, info } = opts;
  const onProgress = opts.onProgress || (() => {});
  const cancelled = opts.cancelled || (() => false);
  const stop = () => { const e = new Error('cancelled'); e.cancelled = true; return e; };

  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const buf = document.createElement('canvas'); buf.width = W; buf.height = H;
  const bctx = buf.getContext('2d');
  try {
    await Promise.all([document.fonts.load(font(800, 80, FD)), document.fonts.load(font(700, 40, FD)),
      document.fonts.load(font(500, 30, FB)), document.fonts.load(font(700, 30, FB))]);
  } catch (e) { /* fall back to system fonts */ }

  // Pass 1: small copies of every photo for the closing collage; also finds photos that no longer load.
  const all = []; items.forEach(it => it.photos.forEach(p => all.push(p)));
  const thumbs = [];
  for (let i = 0; i < all.length; i++) {
    if (cancelled()) throw stop();
    onProgress(0, 'Reading photo ' + (i + 1) + ' of ' + all.length);
    try { const img = await all[i].load(); thumbs.push(makeThumb(img)); if (img.close) img.close(); }
    catch (e) { all[i].bad = true; }
  }

  const sc = shape(items).scale;
  const scenes = [boardScene(info, 3.0, String(info.year))];
  items.forEach(it => {
    const good = it.photos.filter(p => !p.bad);
    if (good.length) good.forEach((p, k) => scenes.push(memoryScene(it, p, k, good.length, (k ? 2.0 : 2.8) * sc)));
    else scenes.push(memoryScene(it, null, 0, 1, 2.0 * sc));
  });
  scenes.push(thumbs.length ? collageScene(thumbs, info, 4.6) : boardScene(info, 3.6, info.done + ' of ' + info.total));

  const starts = []; let total = 0;
  scenes.forEach(s => { starts.push(total); total += s.dur; });
  const nFrames = Math.ceil(total * FPS);
  let cur = -1;
  const sceneAt = t => { let k = starts.length - 1; while (k > 0 && starts[k] > t) k--; return k; };
  const enter = async k => {
    if (k === cur) return;
    for (let j = Math.max(0, cur + 1); j <= k; j++) if (scenes[j].prepare && !scenes[j].ready) { await scenes[j].prepare(); scenes[j].ready = true; }
    for (let j = 0; j < k - 1; j++) if (scenes[j].dispose && scenes[j].ready) { scenes[j].dispose(); scenes[j].ready = false; }
    cur = k;
  };
  const paint = (t, k) => {
    const loc = t - starts[k];
    if (k > 0 && loc < XF) {
      ctx.save(); scenes[k - 1].draw(ctx, scenes[k - 1].dur + loc, W, H); ctx.restore();
      bctx.save(); scenes[k].draw(bctx, loc, W, H); bctx.restore();
      ctx.globalAlpha = ease(loc / XF); ctx.drawImage(buf, 0, 0); ctx.globalAlpha = 1;
    } else { ctx.save(); scenes[k].draw(ctx, loc, W, H); ctx.restore(); }
  };

  const bitrate = Math.round(W * H * 1.7);
  const cfg = await pickH264(W, H, bitrate);
  if (cfg) {
    try {
      const target = new Mp4Muxer.ArrayBufferTarget();
      const muxer = new Mp4Muxer.Muxer({ target, video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
      let encErr = null;
      const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { encErr = e; } });
      enc.configure(cfg);
      for (let f = 0; f < nFrames; f++) {
        if (cancelled()) { try { enc.close(); } catch (e) { /* closed */ } throw stop(); }
        const t = f / FPS, k = sceneAt(t);
        await enter(k); paint(t, k);
        const vf = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(vf, { keyFrame: f % (FPS * 2) === 0 }); vf.close();
        if (encErr) throw encErr;
        while (enc.encodeQueueSize > 6) await sleep(4);
        if (f % 4 === 0) { onProgress(f / nFrames, 'Making your video'); await sleep(0); }
      }
      await enc.flush(); enc.close();
      if (encErr) throw encErr;
      muxer.finalize();
      onProgress(1, 'Done');
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4', mime: 'video/mp4', seconds: total };
    } catch (e) {
      if (e && e.cancelled) throw e;
      cur = -1; scenes.forEach(s => { if (s.dispose && s.ready) { s.dispose(); s.ready = false; } });
    }
  }

  const type = pickRecorderType();
  if (!type || !canvas.captureStream) { const e = new Error('no-encoder'); e.noEncoder = true; throw e; }
  const mime = type.split(';')[0], ext = mime === 'video/mp4' ? 'mp4' : 'webm';
  const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: bitrate });
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const finished = new Promise((res, rej) => { rec.onstop = res; rec.onerror = () => rej(new Error('recorder')); });
  await enter(0); paint(0, 0); rec.start(250);
  const t0 = performance.now();
  for (;;) {
    if (cancelled()) { try { rec.stop(); } catch (e) { /* stopped */ } throw stop(); }
    const t = (performance.now() - t0) / 1000;
    if (t >= total) break;
    const k = sceneAt(t); await enter(k); paint(t, k);
    onProgress(t / total, 'Recording your video (plays in real time)');
    await sleep(1000 / FPS);
  }
  rec.stop(); await finished;
  onProgress(1, 'Done');
  return { blob: new Blob(chunks, { type: mime }), ext, mime, seconds: total };
}

window.Recap = { render, estimate };
})();

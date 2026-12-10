/* =========================================================================
   PIXELFX REAL ENGINE BRIDGE (ES MODULE)
   Tự động nạp mã nguồn thật từ thư mục ./src/core và ./src/fx của patch-gg/pixelfx
   trên GitHub Pages (https://). Nếu chưa tải thư mục src/, web vẫn chạy mượt
   bằng bản dự phòng trong app.js và không bao giờ báo lỗi treo trang.
   ========================================================================= */

const BASE_CANDIDATES = ['./src', './pixelfx/src'];

const FX_PATHS = [
  'moves/dash-strike',
  'moves/fireball-throw',
  'moves/ground-pound',
  'moves/holy-smite',
  'melee/sword-slash',
  'melee/double-slash',
  'ice/frost-nova',
  'ice/ice-lance',
  'lightning/lightning-strike',
  'arcane/arcane-orb',
  'arcane/arcane-beam',
  'holy/divine-shield',
  'sci-fi/force-field',
  'shadow/dark-explosion',
  'fire/fire-breath'
];

const SKIN_FX_MAP = {
  lofi_boy: {
    normal: ['moves/dash-strike', 'melee/sword-slash'],
    ulti: ['lightning/lightning-strike', 'moves/holy-smite', 'moves/ground-pound'],
    palette: ['#082f49', '#0284c7', '#38bdf8', '#bae6fd', '#ffffff']
  },
  sakura_mage: {
    normal: ['arcane/arcane-orb', 'moves/fireball-throw', 'melee/sword-slash'],
    ulti: ['ice/frost-nova', 'moves/holy-smite', 'arcane/arcane-beam'],
    palette: ['#500724', '#be185d', '#f472b6', '#fbcfe8', '#ffffff']
  },
  cyber_knight: {
    normal: ['melee/double-slash', 'moves/dash-strike', 'melee/sword-slash'],
    ulti: ['arcane/arcane-beam', 'lightning/lightning-strike', 'moves/ground-pound'],
    palette: ['#083344', '#0891b2', '#22d3ee', '#a5f3fc', '#ffffff']
  },
  frost_blade: {
    normal: ['ice/ice-lance', 'melee/sword-slash', 'moves/dash-strike'],
    ulti: ['ice/frost-nova', 'moves/ground-pound', 'lightning/lightning-strike'],
    palette: ['#0c4a6e', '#0284c7', '#7dd3fc', '#e0f2fe', '#ffffff']
  },
  star_scholar: {
    normal: ['moves/fireball-throw', 'arcane/arcane-orb', 'melee/sword-slash'],
    ulti: ['moves/holy-smite', 'lightning/lightning-strike', 'moves/ground-pound'],
    palette: ['#451a03', '#d97706', '#fbbf24', '#fef08a', '#ffffff']
  },
  boss: {
    normal: ['moves/ground-pound', 'shadow/dark-explosion', 'fire/fire-breath', 'moves/fireball-throw'],
    ulti: ['shadow/dark-explosion', 'moves/ground-pound', 'fire/fire-breath'],
    palette: ['#2e1065', '#7e22ce', '#c084fc', '#f43f5e', '#ffffff']
  }
};

const BRIDGE = {
  ready: false,
  base: null,
  core: {},
  fx: {},
  loadedCount: 0,
  bgFormat: 'transparent', // 'hex' | 'rgb' | 'rgba' | 'int' | 'transparent'
  error: null,
  pickEffect,
  getSkinConfig(id, isBoss) {
    return isBoss ? SKIN_FX_MAP.boss : (SKIN_FX_MAP[id] || SKIN_FX_MAP.lofi_boy);
  },
  createStage(canvasId) {
    return new RealPixelFxStage(canvasId);
  }
};

window.RealPixelFx = BRIDGE;

function pickEffect(names) {
  for (const name of names) {
    if (BRIDGE.fx[name]) return { name, mod: BRIDGE.fx[name] };
  }
  const anyKey = Object.keys(BRIDGE.fx)[0];
  return anyKey ? { name: anyKey, mod: BRIDGE.fx[anyKey] } : null;
}

async function tryImport(url) {
  try {
    return await import(url);
  } catch (_) {
    return null;
  }
}

async function readPackageEntry(base) {
  const pkgUrls = base === './src' ? ['./package.json', './src/package.json'] : ['./pixelfx/package.json'];
  for (const u of pkgUrls) {
    try {
      const res = await fetch(u, { cache: 'no-store' });
      if (!res.ok) continue;
      const pkg = await res.json();
      const exp = pkg?.exports?.['.'];
      let rel = typeof exp === 'string' ? exp : (exp?.import || exp?.default || pkg?.module || pkg?.main);
      if (rel) {
        rel = rel.replace(/^\.\//, '');
        const prefix = u.startsWith('./pixelfx/') ? './pixelfx/' : './';
        return prefix + rel;
      }
    } catch (_) {}
  }
  return null;
}

function mergeCoreExports(mod) {
  if (!mod) return;
  const keys = ['createFrame', 'clearFrame', 'createFx', 'createAct', 'composite', 'skeleton', 'posedParts'];
  keys.forEach(k => {
    if (typeof mod[k] === 'function' && !BRIDGE.core[k]) {
      BRIDGE.core[k] = mod[k];
    }
  });
  if (mod.default && typeof mod.default === 'object') {
    keys.forEach(k => {
      if (typeof mod.default[k] === 'function' && !BRIDGE.core[k]) {
        BRIDGE.core[k] = mod.default[k];
      }
    });
  }
}

function hasMinimumCore() {
  const c = BRIDGE.core;
  return Boolean(c.createFrame && c.clearFrame && c.composite && (c.createAct || c.createFx));
}

function detectCompositeBgFormat() {
  const { createFrame, clearFrame, composite } = BRIDGE.core;
  const tests = [
    ['rgb', [18, 17, 29]],
    ['rgba', [18, 17, 29, 255]],
    ['hex', '#12111d'],
    ['int', 0x12111d]
  ];
  for (const [kind, val] of tests) {
    try {
      const fr = createFrame(4, 4);
      const im = new ImageData(4, 4);
      clearFrame(fr);
      composite(fr, im.data, val);
      // Verify it painted opaque dark pixel (alpha === 255 and rgb roughly matches 18,17,29)
      if (im.data[3] === 255 && im.data[0] < 40 && im.data[2] > 10) {
        return kind;
      }
    } catch (_) {}
  }
  return 'transparent';
}

function callComposite(frame, imgData) {
  const { composite } = BRIDGE.core;
  switch (BRIDGE.bgFormat) {
    case 'rgb': return composite(frame, imgData, [18, 17, 29]);
    case 'rgba': return composite(frame, imgData, [18, 17, 29, 255]);
    case 'hex': return composite(frame, imgData, '#12111d');
    case 'int': return composite(frame, imgData, 0x12111d);
    default: return composite(frame, imgData);
  }
}

class RealPixelFxStage {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.W = 320;
    this.H = 180;
    this.groundY = 148;
    if (this.canvas) {
      this.canvas.width = this.W;
      this.canvas.height = this.H;
    }
    this.offCanvas = document.createElement('canvas');
    this.offCanvas.width = this.W;
    this.offCanvas.height = this.H;
    this.offCtx = this.offCanvas.getContext('2d');

    this.frame = BRIDGE.core.createFrame(this.W, this.H);
    this.img = new ImageData(this.W, this.H);

    this.running = false;
    this.rafId = null;
    this.lastTs = 0;

    this.left = { id: 'lofi_boy', isBoss: false, x: 102, shield: false, auraColor: null, recoilX: 0, flash: 0 };
    this.right = { id: 'cyber_knight', isBoss: false, x: 218, shield: false, auraColor: null, recoilX: 0, flash: 0 };

    this.idleLeftAct = null;
    this.idleRightAct = null;
    this.activeAction = null; // { side, act, fx, elapsed, maxDur, impactDone, impactAt, def, dmg, isUlti, blocked }
    this.shieldFxLeft = null;
    this.shieldFxRight = null;
    this.floatTexts = [];
  }

  configure(leftSkin, rightId, rightIsBoss = false, leftAura = null) {
    this.left = { id: leftSkin, isBoss: false, x: 102, shield: false, auraColor: leftAura, recoilX: 0, flash: 0 };
    this.right = { id: rightId, isBoss: rightIsBoss, x: 218, shield: false, auraColor: null, recoilX: 0, flash: 0 };
    this.resetAnimations();
    this.buildIdleActors();
    this.render();
  }

  buildIdleActors() {
    const { createAct } = BRIDGE.core;
    if (!createAct) return;
    const basePick = pickEffect(['melee/sword-slash', 'moves/dash-strike', 'moves/ground-pound']);
    if (!basePick) return;
    const lCfg = BRIDGE.getSkinConfig(this.left.id, false);
    const rCfg = BRIDGE.getSkinConfig(this.right.id, this.right.isBoss);
    try {
      this.idleLeftAct = createAct(basePick.mod, { x: this.left.x, y: this.groundY, flip: false, palette: lCfg.palette });
      this.idleRightAct = createAct(basePick.mod, { x: this.right.x, y: this.groundY, flip: true, palette: rCfg.palette });
    } catch (_) {
      this.idleLeftAct = null;
      this.idleRightAct = null;
    }
  }

  resetAnimations() {
    this.activeAction = null;
    this.floatTexts = [];
    this.left.recoilX = 0; this.left.flash = 0;
    this.right.recoilX = 0; this.right.flash = 0;
    this.shieldFxLeft = null;
    this.shieldFxRight = null;
    this.buildIdleActors();
  }

  start() {
    if (this.running || !this.ctx) return;
    this.running = true;
    this.lastTs = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  ensureShieldFx(side, active) {
    const { createFx } = BRIDGE.core;
    if (!createFx) return;
    const key = side === 'left' ? 'shieldFxLeft' : 'shieldFxRight';
    if (!active) { this[key] = null; return; }
    if (!this[key]) {
      const shPick = pickEffect(['holy/divine-shield', 'sci-fi/force-field']);
      if (shPick) {
        const actor = side === 'left' ? this.left : this.right;
        try {
          this[key] = createFx(shPick.mod, {
            x: actor.x, y: this.groundY - 18,
            palette: ['#082f49', '#0284c7', '#38bdf8', '#bae6fd', '#ffffff']
          });
        } catch (_) {}
      }
    }
  }

  triggerAttack(side, opts = {}) {
    const att = side === 'left' ? this.left : this.right;
    const def = side === 'left' ? this.right : this.left;
    const isUlti = !!opts.isUlti;
    const blocked = !!opts.blocked;
    const dmg = opts.dmg || 100;

    const cfg = BRIDGE.getSkinConfig(att.id, att.isBoss);
    const chosen = pickEffect(isUlti ? cfg.ulti : cfg.normal);
    if (!chosen) return;

    const { createAct, createFx } = BRIDGE.core;
    const flip = side === 'right';
    const mod = chosen.mod;

    // Căn vị trí ra đòn sao cho hiệu ứng trúng thẳng lên đối thủ
    const targetOffset = (mod.act && mod.act.target && Number.isFinite(mod.act.target.x)) ? mod.act.target.x : 78;
    const originX = side === 'left'
      ? Math.max(54, Math.min(130, def.x - targetOffset))
      : Math.min(266, Math.max(190, def.x + targetOffset));

    let actObj = null;
    let fxObj = null;
    let impactAt = 0.45;

    if (createAct && mod.act) {
      try {
        actObj = createAct(mod, { x: originX, y: this.groundY, flip, palette: cfg.palette });
        // Tính thời điểm chạm đòn dựa trên dữ liệu hits của pixelfx
        const firstHitT = Array.isArray(mod.act.hits) && mod.act.hits.length ? mod.act.hits[0].t : 0.08;
        const windup = Array.isArray(mod.act.poses) && mod.act.poses.length ? Math.abs(Math.min(0, mod.act.poses[0][0])) : 0.4;
        impactAt = Math.max(0.15, windup + firstHitT);
      } catch (e) {
        console.warn('[PixelFX] createAct fallback:', e);
      }
    }

    if (!actObj && createFx) {
      try {
        fxObj = createFx(mod, { x: def.x, y: this.groundY - 8, flip, palette: cfg.palette });
        impactAt = 0.12;
      } catch (e) {
        console.warn('[PixelFX] createFx error:', e);
      }
    }

    this.activeAction = {
      side, act: actObj, fx: fxObj,
      elapsed: 0, maxDur: isUlti ? 2.1 : 1.55,
      impactAt, impactDone: false,
      def, dmg, isUlti, blocked
    };
  }

  update(dt) {
    this.ensureShieldFx('left', this.left.shield);
    this.ensureShieldFx('right', this.right.shield);

    if (this.shieldFxLeft) { try { this.shieldFxLeft.update(dt); } catch (_) {} }
    if (this.shieldFxRight) { try { this.shieldFxRight.update(dt); } catch (_) {} }

    [this.left, this.right].forEach(a => {
      a.recoilX *= Math.pow(0.04, dt);
      if (a.flash > 0) a.flash -= dt;
    });

    if (this.activeAction) {
      const a = this.activeAction;
      a.elapsed += dt;
      if (a.act) { try { a.act.update(dt); } catch (_) {} }
      if (a.fx) { try { a.fx.update(dt); } catch (_) {} }

      if (!a.impactDone && a.elapsed >= a.impactAt) {
        a.impactDone = true;
        const dir = a.side === 'left' ? 1 : -1;
        if (a.blocked) {
          a.def.flash = 0.25;
          this.floatTexts.push({ x: a.def.x, y: this.groundY - 58, text: 'BLOCKED!', color: '#38bdf8', t: 0 });
        } else {
          a.def.recoilX = dir * (a.isUlti ? 14 : 8);
          a.def.flash = 0.22;
          this.floatTexts.push({
            x: a.def.x, y: this.groundY - 58,
            text: a.isUlti ? `SUPER -${a.dmg}!` : `-${a.dmg}`,
            color: a.isUlti ? '#fef08a' : '#fb7185', t: 0
          });
        }
      }

      if ((a.act && a.act.done) || (a.fx && a.fx.done) || a.elapsed >= a.maxDur) {
        this.activeAction = null;
      }
    }

    this.floatTexts.forEach(ft => { ft.y -= 24 * dt; ft.t += dt; });
    this.floatTexts = this.floatTexts.filter(ft => ft.t < 1.0);
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const { clearFrame } = BRIDGE.core;

    clearFrame(this.frame);

    const active = this.activeAction;
    const leftAttacking = active && active.side === 'left' && active.act;
    const rightAttacking = active && active.side === 'right' && active.act;

    // 1. Vẽ khiên bảo hộ phía sau nếu có
    if (this.shieldFxLeft) { try { this.shieldFxLeft.draw(this.frame, 'back'); } catch (_) {} }
    if (this.shieldFxRight) { try { this.shieldFxRight.draw(this.frame, 'back'); } catch (_) {} }

    // 2. Vẽ nhân vật đứng thủ (bên không tấn công) — dùng đúng 3D skeleton của pixelfx
    if (!leftAttacking && this.idleLeftAct) {
      try { this.idleLeftAct.draw(this.frame, { target: false }); } catch (_) {}
    }
    if (!rightAttacking && this.idleRightAct) {
      try {
        // Nếu là Boss Raid và không có chiêu đang chạy, vẫn vẽ đối thủ / bù nhìn
        this.idleRightAct.draw(this.frame, { target: false });
      } catch (_) {}
    }

    // 3. Vẽ chiêu thức & nhân vật đang tấn công (Act thật của pixelfx!)
    let shake = [0, 0];
    if (active) {
      if (active.act) {
        try {
          active.act.draw(this.frame, { target: false });
          if (Array.isArray(active.act.shake)) shake = active.act.shake;
        } catch (_) {}
      } else if (active.fx) {
        try {
          active.fx.draw(this.frame, 'back');
          active.fx.draw(this.frame, 'front');
        } catch (_) {}
      }
    }

    // 4. Vẽ lớp khiên phía trước
    if (this.shieldFxLeft) { try { this.shieldFxLeft.draw(this.frame, 'front'); } catch (_) {} }
    if (this.shieldFxRight) { try { this.shieldFxRight.draw(this.frame, 'front'); } catch (_) {} }

    // 5. Composite 2 lớp buffer (color + additive light glow) ra ImageData
    callComposite(this.frame, this.img.data);
    this.offCtx.putImageData(this.img, 0, 0);

    // 6. Vẽ nền gạch pixel kiểu gallery pixelfx + đưa frame đã composite lên canvas chính
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#12111d';
    ctx.fillRect(0, 0, this.W, this.H);

    // Sàn gạch pixel cổ điển giống ảnh mẫu pixelfx
    const sx = Math.round(shake[0] || 0);
    const sy = Math.round(shake[1] || 0);

    if (BRIDGE.bgFormat === 'transparent') {
      this.drawBrickFloor(ctx, sx, sy);
      ctx.drawImage(this.offCanvas, sx, sy);
    } else {
      ctx.drawImage(this.offCanvas, sx, sy);
      this.drawBrickFloor(ctx, sx, sy, true);
    }

    // Vẽ số sát thương / BLOCKED nổi trên đầu nhân vật
    ctx.font = 'bold 12px "Be Vietnam Pro", monospace';
    ctx.textAlign = 'center';
    this.floatTexts.forEach(ft => {
      const tx = Math.round(ft.x + sx);
      const ty = Math.round(ft.y + sy);
      ctx.fillStyle = '#09090f';
      ctx.fillText(ft.text, tx + 1, ty + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, tx, ty);
    });

    ctx.restore();
  }

  drawBrickFloor(ctx, sx, sy, overlayOnly = false) {
    const fy = this.groundY + sy;
    if (!overlayOnly) {
      ctx.fillStyle = '#1c192e';
      ctx.fillRect(0, fy, this.W, this.H - fy);
    }
    ctx.fillStyle = 'rgba(139, 92, 246, 0.55)';
    ctx.fillRect(0, fy, this.W, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = fy + 2; y < this.H; y += 10) {
      ctx.fillRect(0, y, this.W, 1);
      const offset = ((y - fy) / 10) % 2 === 0 ? 0 : 12;
      for (let x = offset + sx; x < this.W; x += 24) {
        ctx.fillRect(x, y, 1, 10);
      }
    }
  }
}

async function bootRealPixelFx() {
  for (const base of BASE_CANDIDATES) {
    // 1. Thử đọc package.json nếu có
    const pkgEntry = await readPackageEntry(base);
    if (pkgEntry) {
      const m = await tryImport(pkgEntry);
      mergeCoreExports(m);
    }

    // 2. Nạp các file lõi trong <base>/core/
    const coreFiles = [
      `${base}/core/index.js`,
      `${base}/index.js`,
      `${base}/core/pixelfx.js`,
      `${base}/core/api.js`,
      `${base}/core/frame.js`,
      `${base}/core/act.js`,
      `${base}/core/fx.js`,
      `${base}/core/composite.js`,
      `${base}/core/render.js`,
      `${base}/core/sim.js`
    ];
    for (const f of coreFiles) {
      if (hasMinimumCore()) break;
      const m = await tryImport(f);
      mergeCoreExports(m);
    }

    if (hasMinimumCore()) {
      BRIDGE.base = base;
      break;
    }
  }

  if (!hasMinimumCore()) {
    BRIDGE.error = 'Chưa tìm thấy thư mục src/core của pixelfx trên kho GitHub.';
    window.dispatchEvent(new CustomEvent('pixelfx-status', { detail: { ready: false, count: 0 } }));
    return;
  }

  BRIDGE.bgFormat = detectCompositeBgFormat();

  // 3. Nạp song song các chiêu thức trong <base>/fx/
  await Promise.all(FX_PATHS.map(async (fxPath) => {
    const mod = await tryImport(`${BRIDGE.base}/fx/${fxPath}.js`);
    if (mod) {
      BRIDGE.fx[fxPath] = mod;
      BRIDGE.loadedCount++;
    }
  }));

  if (BRIDGE.loadedCount > 0) {
    BRIDGE.ready = true;
    console.info(`⚡ PixelFX Real Engine đã kích hoạt từ ${BRIDGE.base} (${BRIDGE.loadedCount} hiệu ứng, bg=${BRIDGE.bgFormat})`);
    window.dispatchEvent(new CustomEvent('pixelfx-ready', { detail: { count: BRIDGE.loadedCount, base: BRIDGE.base } }));
  } else {
    BRIDGE.error = 'Đã thấy src/core nhưng chưa thấy file chiêu thức nào trong src/fx/.';
    window.dispatchEvent(new CustomEvent('pixelfx-status', { detail: { ready: false, count: 0 } }));
  }
}

bootRealPixelFx();

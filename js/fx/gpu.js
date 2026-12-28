'use strict';
/* ============================================================================
 * Gfx: единственный холст игры. Всё, что движется, рисуется здесь; DOM остаётся неподвижным интерфейсом.
 *
 * Как устроен кадр:
 *   — спрайты лежат в атласах 2048×2048, большие фоны — в своих текстурах;
 *   — все прямоугольники кадра пишутся в один заранее выделенный буфер и уходят на видеочип одной загрузкой;
 *   — режим смешивания не переключается вообще: свет отличается от краски числом k у каждого спрайта
 *     (k = 0 обычная краска, k = 1 чистое сложение света, между ними мягкий «screen»).
 * Без WebGL 2 (или при открытии index.html с диска, где браузер не отдаёт картинки видеочипу)
 * те же вызовы рисует обычный 2D-холст.
 * ==========================================================================*/
const Gfx = {
  MAX: 6000, PAGE: 2048, PAD: 8, SPRITE: 320,
  back: [.96, .86, .77],                  // цвет под сценой, 0…1
  canvas: null, gl: null, ctx: null,
  tint: 0xffffff,                         // 0xBBGGRR: умножается на цвет спрайта (ночь)
  s: 1, ox: 0, oy: 0, vc: 1, vs: 0,       // вид: масштаб, сдвиг, поворот
  n: 0, batches: 0, quads: 0, draws: 0, lost: false,
  pics: [], pages: [],

  init(canvas) {
    this.canvas = canvas;
    this.data = new ArrayBuffer(this.MAX * 4 * 24);
    this.f = new Float32Array(this.data); this.u = new Uint32Array(this.data);
    this.bTex = new Array(256).fill(null); this.bEnd = new Int32Array(256);
    if (location.protocol !== 'file:') {
      this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    }
    if (!this.gl) { this.ctx = canvas.getContext('2d', { alpha: false }); return; }
    this.setup();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {            // вернулись из фона: заливаем текстуры заново
      this.pages.length = 0;
      this.setup();
      for (const p of this.pics) this.store(p);
      this.lost = false;
    });
  },
  get mode() { return this.gl ? 'GL' : '2D'; },
  setup() {
    const { gl } = this, shader = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\n' + text); gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, `uniform vec2 size; in vec2 at; in vec2 uv; in float k; in vec4 color; out vec2 vuv; out vec4 vc; out float vk;
      void main() { gl_Position = vec4(at.x / size.x * 2. - 1., 1. - at.y / size.y * 2., 0., 1.); vuv = uv; vc = color; vk = k; }`));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, `precision mediump float; uniform sampler2D t; in highp vec2 vuv; in vec4 vc; in float vk; out vec4 o;
      void main() { vec4 c = texture(t, vuv, -.6); o = vec4(c.rgb * vc.rgb, c.a * (1. - vk)) * vc.a; }`));
    ['at', 'uv', 'k', 'color'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p); gl.useProgram(p);
    this.size = gl.getUniformLocation(p, 'size');
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[2, gl.FLOAT, false, 0], [2, gl.FLOAT, false, 8], [1, gl.FLOAT, false, 16], [4, gl.UNSIGNED_BYTE, true, 20]].forEach(([n, type, norm, at], i) => {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 24, at);
    });
    const index = new Uint16Array(this.MAX * 6);
    for (let i = 0, v = 0; i < index.length; i += 6, v += 4) { index[i] = v; index[i + 1] = v + 1; index[i + 2] = v + 2; index[i + 3] = v + 2; index[i + 4] = v + 1; index[i + 5] = v + 3; }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);   // один раз на всю игру
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  },
  resize(w, h, res) {
    this.res = res;
    this.canvas.width = Math.round(w * res); this.canvas.height = Math.round(h * res);
  },

  /* ---------- Текстуры ---------- */
  texture(w, h, mips) {
    const { gl } = this, id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? 4 : 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { id, w, h, mips, dirty: false, x: 0, y: 0, row: 0 };
  },
  /* Картинка или холст → спрайт. solo — отдельная текстура (фоны, рамка поля) */
  add(src, solo = false) {
    const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
    const pic = { src, w, h, solo: solo || w > 700 || h > 700, page: null, u0: 0, v0: 0, u1: 1, v1: 1, tinted: null };
    if (this.gl) { this.pics.push(pic); this.store(pic); }
    return pic;
  },
  store(pic) {
    const { gl, PAGE, PAD } = this, { src, w, h } = pic;
    if (pic.solo) {
      pic.page = this.texture(w, h, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return;
    }
    let page = this.pages[this.pages.length - 1];
    if (page && page.x + w + PAD > PAGE) { page.x = PAD; page.y += page.row + PAD; page.row = 0; }
    if (!page || page.y + h + PAD > PAGE) { page = this.texture(PAGE, PAGE, true); page.x = page.y = PAD; this.pages.push(page); }
    gl.bindTexture(gl.TEXTURE_2D, page.id);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, page.x, page.y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, src);
    page.dirty = true;
    pic.page = page;
    pic.u0 = page.x / PAGE; pic.v0 = page.y / PAGE; pic.u1 = (page.x + w) / PAGE; pic.v1 = (page.y + h) / PAGE;
    page.x += w + PAD; page.row = Math.max(page.row, h);
  },
  /* Освободить большую текстуру: фон перерисован под новый размер экрана */
  drop(pic) {
    if (!pic || !this.gl) return;
    this.pics.splice(this.pics.indexOf(pic), 1);
    if (pic.solo) this.gl.deleteTexture(pic.page.id);
  },
  /* Процедурная текстура из Tex: спрайт хранится прямо на её холсте */
  tex(canvas) { return canvas.pic || (canvas.pic = this.add(canvas)); },
  /* Картинка из ASSETS. Пока не загрузилась — null */
  art(ref) {
    if (typeof ref === 'string' && ref.startsWith('tex:')) return this.tex(ref === 'tex:puff' ? Tex.puff() : Tex.flour(+ref.slice(-1)));
    const e = Loader.entry(ref);
    if (e.pic) return e.pic;
    if (e.state === 'new') Loader.load(ref);
    if (e.state === 'failed') return ref.fallback ? this.art(ref.fallback) : null;
    if (e.state !== 'ok') return null;
    // Спрайт на экране не крупнее 320 точек. Вектор рисуем заранее, большие портреты уменьшаем: меньше видеопамяти и ровнее края
    const { image } = e, w = image.naturalWidth || 100, h = image.naturalHeight || 100, svg = typeof ref === 'string';
    let src = image;
    if (svg || Math.max(w, h) > this.SPRITE) {
      const k = this.SPRITE / Math.max(w, h);
      src = Tex.canvas(w * k, h * k);
      const x = src.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(image, 0, 0, src.width, src.height);
    }
    return e.pic = this.add(src);
  },

  /* ---------- Кадр ---------- */
  begin() {
    this.n = this.batches = 0;
    this.tint = 0xffffff;
    this.last = null;
    if (this.ctx) { this.alpha2 = 1; this.mode2 = 'source-over'; this.ctx.globalAlpha = 1; this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.fillStyle = `rgb(${this.back.map(v => v * 255 | 0)})`; this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
  },
  /* Дальше координаты спрайтов: x·s + ox (в CSS-пикселях), с поворотом rot вокруг начала */
  view(s, ox, oy, rot = 0) {
    const r = this.res;
    this.s = s * r; this.ox = ox * r; this.oy = oy * r; this.vc = Math.cos(rot); this.vs = Math.sin(rot);
  },
  /* Спрайт с центром (x, y). fx — сжатие по X (псевдо-3D), k — доля света */
  put(pic, x, y, w, h, rot, fx, alpha, k) {
    if (!pic || !(alpha > .003)) return;
    const cos = rot ? Math.cos(rot) : 1, sin = rot ? Math.sin(rot) : 0, hw = w * .5 * fx, hh = h * .5;
    this.quad(pic, cos * hw, sin * hw, -sin * hh, cos * hh, x, y, alpha, k);
  },
  /* Полуоси (ax, ay) и (bx, by) вокруг центра: любой наклон и поворот */
  quad(pic, ax, ay, bx, by, x, y, alpha, k) {
    const { s, vc, vs } = this;
    const X = this.ox + (x * vc - y * vs) * s, Y = this.oy + (x * vs + y * vc) * s;
    const AX = (ax * vc - ay * vs) * s, AY = (ax * vs + ay * vc) * s, BX = (bx * vc - by * vs) * s, BY = (bx * vs + by * vc) * s;
    if (this.ctx) return this.quad2d(pic, AX, AY, BX, BY, X, Y, alpha, k);
    const rx = Math.abs(AX) + Math.abs(BX), ry = Math.abs(AY) + Math.abs(BY);
    if (X + rx < 0 || Y + ry < 0 || X - rx > this.canvas.width || Y - ry > this.canvas.height) return;   // за краем экрана
    const i = this.slot(pic.page);
    if (i < 0) return;
    const c = ((alpha >= 1 ? 255 : alpha * 255 | 0) << 24 | this.tint) >>> 0, { f, u } = this, { u0, v0, u1, v1 } = pic;
    f[i] = X - AX - BX; f[i + 1] = Y - AY - BY; f[i + 2] = u0; f[i + 3] = v0; f[i + 4] = k; u[i + 5] = c;
    f[i + 6] = X + AX - BX; f[i + 7] = Y + AY - BY; f[i + 8] = u1; f[i + 9] = v0; f[i + 10] = k; u[i + 11] = c;
    f[i + 12] = X - AX + BX; f[i + 13] = Y - AY + BY; f[i + 14] = u0; f[i + 15] = v1; f[i + 16] = k; u[i + 17] = c;
    f[i + 18] = X + AX + BX; f[i + 19] = Y + AY + BY; f[i + 20] = u1; f[i + 21] = v1; f[i + 22] = k; u[i + 23] = c;
  },
  /* Место под прямоугольник; новая пачка, только если сменилась текстура */
  slot(page) {
    if (this.n >= this.MAX) return -1;
    if (page !== this.last) {
      if (this.batches >= 256) return -1;
      this.bTex[this.batches++] = page;
      this.last = page;
    }
    this.bEnd[this.batches - 1] = ++this.n;
    return (this.n - 1) * 24;
  },
  /* Отрезок с мягкой кромкой: молнии */
  line(pic, x0, y0, x1, y1, width, alpha, k) {
    const dx = (x1 - x0) / 2, dy = (y1 - y0) / 2, d = Math.hypot(dx, dy) || 1, e = 1 + width * .22 / d, nx = -dy / d * width / 2, ny = dx / d * width / 2;
    this.quad(pic, dx * e, dy * e, nx, ny, x0 + dx, y0 + dy, alpha, k);
  },
  /* Наклонная полоса спрайта с плавной прозрачностью: блик, который виден только на лаке.
   * Спрайт лежит в квадрате (x, y, w); m — середина полосы и half — её полуширина в долях ширины */
  sheen(pic, x, y, w, m, half, slope, alpha) {
    if (this.ctx || !pic) return;
    const { f, u, s, vc, vs } = this;
    for (let side = -1; side < 2; side += 2) {
      const i = this.slot(pic.page);
      if (i < 0) return;
      for (let v = 0; v < 4; v++) {
        const ty = v >> 1, tx = m + slope * (.5 - ty) + (v & 1 ? side * half : 0), X = x + tx * w, Y = y + ty * w, j = i + v * 6;
        f[j] = this.ox + (X * vc - Y * vs) * s; f[j + 1] = this.oy + (X * vs + Y * vc) * s; f[j + 2] = tx; f[j + 3] = ty; f[j + 4] = 1;
        u[j + 5] = ((v & 1 ? 0 : alpha * 255 | 0) << 24 | 0xe1faff) >>> 0;
      }
    }
  },
  end() {
    this.quads = this.n; this.draws = this.batches;
    if (this.ctx || this.lost) return;
    const { gl } = this;
    for (let i = 0; i < this.pages.length; i++) if (this.pages[i].dirty) {
      gl.bindTexture(gl.TEXTURE_2D, this.pages[i].id); gl.generateMipmap(gl.TEXTURE_2D); this.pages[i].dirty = false;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.size, this.canvas.width, this.canvas.height);
    gl.clearColor(this.back[0], this.back[1], this.back[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.n) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f, 0, this.n * 24);
    for (let i = 0, from = 0; i < this.batches; i++) {
      gl.bindTexture(gl.TEXTURE_2D, this.bTex[i].id);
      gl.drawElements(gl.TRIANGLES, (this.bEnd[i] - from) * 6, gl.UNSIGNED_SHORT, from * 12);
      from = this.bEnd[i];
    }
  },

  /* ---------- Запасной путь: 2D-холст ---------- */
  quad2d(pic, AX, AY, BX, BY, X, Y, alpha, k) {
    const { ctx } = this, mode = k > .6 ? 'lighter' : 'source-over', a = alpha > 1 ? 1 : alpha;
    if (mode !== this.mode2) ctx.globalCompositeOperation = this.mode2 = mode;
    if (a !== this.alpha2) ctx.globalAlpha = this.alpha2 = a;
    ctx.setTransform(AX, AY, BX, BY, X, Y);
    ctx.drawImage(this.tint === 0xffffff ? pic.src : this.dyed(pic), -1, -1, 2, 2);
    this.n++;
  },
  dyed(pic) {
    if (pic.tinted?.tint === this.tint) return pic.tinted;
    const c = Tex.canvas(pic.w, pic.h), x = c.getContext('2d'), t = this.tint;
    x.drawImage(pic.src, 0, 0, pic.w, pic.h);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${t & 255},${t >> 8 & 255},${t >> 16})`; x.fillRect(0, 0, pic.w, pic.h);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(pic.src, 0, 0, pic.w, pic.h);
    c.tint = t;
    return pic.tinted = c;
  },
};

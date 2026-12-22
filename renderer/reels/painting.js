/* Animates a painted scene: a 2.5D camera move (near things travel more than far things),
   plus drifting air (dust, rain, snow, embers, light rays, mist). Same time in, same frame out. */
(() => {
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;varying vec2 v;uniform sampler2D s;uniform vec2 f,pan,fit;uniform float z,t;
  void main(){
    vec2 r=(v-f)*vec2(1.,1.35);
    float near=clamp(.55*smoothstep(.25,1.,v.y)+.75*exp(-dot(r,r)*7.),0.,1.);
    vec2 u=f+(v-f)/(z*(1.+.05*near*(z-1.)*10.));
    u-=pan*(near-.35);
    u.x+=.0022*sin(v.y*21.+t*1.7)*smoothstep(.55,1.,v.y);
    u.y+=.0018*sin(v.x*17.+t*1.4)*smoothstep(.5,1.,v.y);
    u=(u-.5)*fit+.5;
    gl_FragColor=texture2D(s,clamp(u,.001,.999));
  }`;
  let cv = null, gl = null, loc = null, dead = false;
  const pics = new Map(); // file -> Promise<ImageBitmap>
  const tex = new Map();

  function init() {
    if (gl || dead) return !!gl;
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) { dead = true; return false; }
    cv.addEventListener('webglcontextlost', () => { gl = null; dead = true; tex.clear(); });
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; dead = true; return false; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    loc = {};
    for (const n of ['f', 'pan', 'fit', 'z', 't']) loc[n] = gl.getUniformLocation(pr, n);
    return true;
  }
  /** loads a picture from disk (kept in memory); rejects if the file is gone */
  function load(file, url) {
    if (!pics.has(file)) {
      const p = fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b));
      p.catch(() => pics.delete(file));
      pics.set(file, p);
    }
    return pics.get(file);
  }
  function textureOf(file, img) {
    let t = tex.get(file);
    if (t) return t;
    if (tex.size > 12) { const k = tex.keys().next().value; gl.deleteTexture(tex.get(k)); tex.delete(k); }
    t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    tex.set(file, t);
    return t;
  }

  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const mod = (a, b) => ((a % b) + b) % b;

  function air(ctx, W, H, t, fx, seed) {
    const u = Math.min(W, H) / 1080, A = ctx.globalAlpha;
    ctx.save();
    if (fx === 'rays') {
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 5; i++) {
        const a = 0.35 + i * 0.2 + Math.sin(t * 0.35 + i * 1.7) * 0.05, L = Math.hypot(W, H);
        ctx.globalAlpha = A * (0.1 + 0.07 * Math.sin(t * 0.9 + i * 2.1));
        ctx.save();
        ctx.translate(-W * 0.08, -H * 0.05);
        ctx.rotate(a);
        const g = ctx.createLinearGradient(0, 0, L, 0);
        g.addColorStop(0, 'rgba(255,240,205,1)');
        g.addColorStop(1, 'rgba(255,240,205,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, -L * 0.05); ctx.lineTo(L, L * 0.05); ctx.fill();
        ctx.restore();
      }
      fx = 'dust';
    }
    if (fx === 'mist') {
      for (let i = 0; i < 6; i++) {
        const r = W * (0.35 + rnd(seed + i) * 0.3), x = mod(rnd(seed + i * 3) * W * 1.8 + t * u * (26 + i * 9), W * 1.8) - W * 0.4, y = H * (0.45 + rnd(seed + i * 7) * 0.5);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    } else if (fx === 'rain') {
      ctx.strokeStyle = 'rgba(225,238,255,.5)';
      ctx.lineCap = 'round';
      for (let i = 0; i < 130; i++) {
        const d = 0.4 + rnd(seed + i) * 0.6, y = mod(rnd(seed + i * 2.3) * H * 1.2 + t * 1900 * u * d, H * 1.2) - H * 0.1;
        const x = mod(rnd(seed + i * 5.1) * W * 1.2 - y * 0.16, W * 1.2) - W * 0.1;
        ctx.globalAlpha = A * d * 0.75; ctx.lineWidth = 2.2 * u * d;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 9 * u * d, y + 56 * u * d); ctx.stroke();
      }
    } else if (fx !== 'none') {
      const snow = fx === 'snow', ember = fx === 'embers', spark = fx === 'sparkle';
      const n = snow ? 110 : ember ? 60 : spark ? 46 : 55;
      if (!snow) ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < n; i++) {
        const d = 0.3 + rnd(seed + i) * 0.7, v = (snow ? 120 : ember ? -150 : spark ? -14 : -24) * u * d;
        const y = mod(rnd(seed + i * 2.7) * H * 1.1 + t * v, H * 1.1) - H * 0.05;
        const x = mod(rnd(seed + i * 4.9) * W + Math.sin(t * (0.5 + d) + i) * 34 * u + t * 14 * u * d, W);
        const tw = spark ? Math.pow(Math.max(0, Math.sin(t * 2.4 + i * 2.3)), 3) : 0.65 + 0.35 * Math.sin(t * 2 + i);
        const r = (snow ? 6 : ember ? 5 : spark ? 7 : 5) * u * d;
        const c = snow ? '255,255,255' : ember ? '255,150,60' : '255,238,200';
        ctx.globalAlpha = A * tw * (snow ? 0.85 : 0.8);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
        g.addColorStop(0, `rgba(${c},1)`); g.addColorStop(0.35, `rgba(${c},.6)`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
      }
    }
    ctx.restore();
  }

  /** draws the painting for local time lt; `art` = { file, camera, fx, focus } */
  function draw(ctx, W, H, img, art, lt, dur, seed) {
    const p = Math.max(0, Math.min(1, lt / Math.max(0.5, dur)));
    const e = 0.75 * p + 0.25 * p * p * (3 - 2 * p); // moves from the first frame to the last
    const c = art.camera, f = art.focus || [0.5, 0.42];
    const z = c === 'in' ? 1.06 + 0.34 * e : c === 'out' ? 1.4 - 0.34 * e : 1.2 + 0.1 * e;
    const k = (e - 0.5) * 0.2;
    const pan = c === 'left' ? [-k, 0] : c === 'right' ? [k, 0] : c === 'up' ? [k * 0.25, -k] : c === 'down' ? [-k * 0.25, k] : [k * 0.6, -k * 0.15];
    // cover the frame whatever shape the picture came in
    const ra = W / H, ri = img.width / img.height;
    const fit = ri > ra ? [ra / ri, 1] : [1, ri / ra];
    if (init()) {
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      gl.viewport(0, 0, W, H);
      gl.bindTexture(gl.TEXTURE_2D, textureOf(art.file, img));
      gl.uniform2f(loc.f, f[0], f[1]); gl.uniform2f(loc.pan, pan[0], pan[1]); gl.uniform2f(loc.fit, fit[0], fit[1]);
      gl.uniform1f(loc.z, z); gl.uniform1f(loc.t, lt);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.drawImage(cv, 0, 0);
    } else {
      const sw = img.width * fit[0] / z, sh = img.height * fit[1] / z;
      const sx = Math.max(0, Math.min(img.width - sw, img.width * (0.5 - pan[0]) - sw / 2)), sy = Math.max(0, Math.min(img.height - sh, img.height * (0.5 - pan[1]) - sh / 2));
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    }
    air(ctx, W, H, lt, art.fx || 'dust', seed);
  }
  window.ReelPainting = { load, draw };
})();

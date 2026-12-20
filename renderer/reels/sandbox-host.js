/* App side of the scene sandbox. Loads AI-written scenes into renderer/reels/sandbox.html and asks for frames. */
(function () {
  class SceneSandbox {
    constructor(iframe) {
      this.frame = iframe;
      this.pending = new Map();
      this.req = 0;
      this.loaded = new Map(); // id -> {code,W,H,dur} so scenes survive a worker reset
      this.readyP = new Promise((res) => (this._ready = res));
      // the frame may have said "ready" before this listener existed: keep asking until it answers
      let isReady = false;
      this.readyP.then(() => { isReady = true; });
      const ping = () => { if (isReady) return; try { this.frame.contentWindow.postMessage({ type: 'ping' }, '*'); } catch { /* not loaded yet */ } setTimeout(ping, 150); };
      setTimeout(ping, 0);
      window.addEventListener('message', (e) => {
        if (e.source !== this.frame.contentWindow) return;
        const m = e.data || {};
        if (m.type === 'ready') return this._ready();
        if (m.type === 'reset-done') return this._resetDone && this._resetDone();
        const key = m.type === 'frame' || (m.type === 'error' && m.phase === 'frame') ? 'f' + m.req : 'l' + m.id;
        const p = this.pending.get(key);
        if (!p) { if (m.bitmap) m.bitmap.close(); return; }
        this.pending.delete(key);
        clearTimeout(p.timer);
        if (m.type === 'error') p.reject(new Error(m.message));
        else p.resolve(m);
      });
    }
    _wait(key, ms, send) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(async () => {
          this.pending.delete(key);
          reject(new Error('E_SCENE_TIMEOUT'));
        }, ms);
        this.pending.set(key, { resolve, reject, timer });
        send();
      });
    }
    async reset(except) {
      await this.readyP;
      const done = new Promise((r) => (this._resetDone = r));
      this.frame.contentWindow.postMessage({ type: 'reset' }, '*');
      await done;
      for (const [id, s] of this.loaded) {
        if (id === except) continue;
        try { await this._load(id, s); } catch { this.loaded.delete(id); }
      }
    }
    _load(id, s) {
      return this._wait('l' + id, 12000, () => this.frame.contentWindow.postMessage({ type: 'load', id, ...s }, '*'));
    }
    /** compiles + test-renders a scene; resolves {setupMs, frameMs} or rejects with the sandbox error */
    async load(id, code, W, H, dur) {
      await this.readyP;
      const s = { code, W, H, dur };
      try {
        const r = await this._load(id, s);
        this.loaded.set(id, s);
        return r;
      } catch (e) {
        if (e.message === 'E_SCENE_TIMEOUT') { await this.reset(id); throw new Error('the scene took too long (infinite loop or very heavy drawing)'); }
        throw e;
      }
    }
    async frameAt(id, t) {
      await this.readyP;
      const req = ++this.req;
      try {
        const m = await this._wait('f' + req, 4000, () => this.frame.contentWindow.postMessage({ type: 'frame', id, t, req }, '*'));
        return m.bitmap;
      } catch (e) {
        if (e.message === 'E_SCENE_TIMEOUT') { this.loaded.delete(id); await this.reset(id); }
        throw e;
      }
    }
    unload(id) {
      this.loaded.delete(id);
      this.frame.contentWindow.postMessage({ type: 'unload', id }, '*');
    }
  }
  window.SceneSandbox = SceneSandbox;
})();

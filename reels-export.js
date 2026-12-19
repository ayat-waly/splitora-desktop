/* Splitora Reels — export: the renderer sends JPEG frames, FFmpeg muxes them with the original audio. */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = function setupReelsExport({ app, ipcMain, getWindow, FFMPEG, license, unpacked }) {
  let job = null;

  ipcMain.handle('reels-export-begin', async (_e, o) => {
    if (job) throw new Error('E_BUSY');
    const st = await license.getStatus();
    if (st.mode === 'locked') throw new Error('E_LICENSE_LOCKED');
    const W = Math.round(o.W), H = Math.round(o.H), fps = Math.round(o.fps || 30);
    if (!(W > 0 && H > 0 && W <= 3840 && H <= 3840)) throw new Error('bad size');
    const dir = path.join(app.getPath('videos') || app.getPath('downloads'), 'Splitora Reels');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const out = path.join(dir, `reel_${stamp}.mp4`);

    const args = ['-hide_banner', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0'];
    let idx = 1, audioIdx = -1, wmIdx = -1;
    if (o.audioPath && fs.existsSync(o.audioPath)) {
      args.push('-ss', String(Math.max(0, o.audioStart || 0)), '-t', String(o.duration), '-i', o.audioPath);
      audioIdx = idx++;
    }
    const wmPath = st.watermark ? unpacked(path.join(__dirname, 'build', 'icon.png')) : null;
    if (wmPath && fs.existsSync(wmPath)) { args.push('-i', wmPath); wmIdx = idx++; }
    if (wmIdx >= 0) {
      args.push('-filter_complex', `[${wmIdx}:v]scale=iw*0.16:-1[wm];[0:v][wm]overlay=W-w-16:H-h-16:format=auto[v]`, '-map', '[v]');
    } else args.push('-map', '0:v');
    if (audioIdx >= 0) args.push('-map', `${audioIdx}:a?`, '-c:a', 'aac', '-b:a', '192k');
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-t', String(o.duration), '-movflags', '+faststart', out);

    const p = spawn(FFMPEG, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d; if (err.length > 6000) err = err.slice(-3000); });
    const closed = new Promise((resolve) => p.on('close', (code) => resolve(code)));
    p.stdin.on('error', () => { /* reported on close */ });
    job = { p, out, closed, err: () => err };
    return { out };
  });

  ipcMain.handle('reels-export-frame', async (_e, buf) => {
    if (!job) throw new Error('E_NO_JOB');
    const ok = job.p.stdin.write(Buffer.from(buf));
    if (!ok) await new Promise((r) => job.p.stdin.once('drain', r));
    return true;
  });

  ipcMain.handle('reels-export-end', async () => {
    if (!job) throw new Error('E_NO_JOB');
    const j = job;
    j.p.stdin.end();
    const code = await j.closed;
    job = null;
    if (code !== 0) throw new Error('ffmpeg: ' + j.err().split('\n').filter((l) => /error|invalid|fail/i.test(l)).slice(-3).join(' — ').slice(0, 400));
    return { path: j.out, size: fs.statSync(j.out).size };
  });

  ipcMain.handle('reels-export-cancel', async () => {
    if (!job) return false;
    try { job.p.kill('SIGKILL'); } catch { /* gone */ }
    const out = job.out;
    job = null;
    try { fs.unlinkSync(out); } catch { /* not written */ }
    return true;
  });

  void getWindow;
};

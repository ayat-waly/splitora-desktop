/* Splitora Desktop — main process */
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const license = require('./license');

/* ffmpeg/ffprobe binaries bundled via ffmpeg-static & ffprobe-static.
   Inside a packaged app they live in app.asar.unpacked (see asarUnpack in package.json). */
function unpacked(p) {
  return p ? p.replace('app.asar', 'app.asar.unpacked') : p;
}
const FFMPEG = unpacked(require('ffmpeg-static'));
const FFPROBE = unpacked(require('ffprobe-static').path);

let win = null;
let currentJob = null; // active ffmpeg child process

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 680,
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  license.init(app.getPath('userData'));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

/* ---------- helpers ---------- */
/* يدوّر على أقرب سطر فيه كلمة خطأ فعلية بدل ما ياخد آخر جزء عشوائي من اللوج
   (اللي غالباً بيكون بس معلومات الفيديو العادية) */
function extractFfmpegError(stderrText) {
  const lines = String(stderrText || '').split('\n').map(l => l.trim()).filter(Boolean);
  const errLines = lines.filter(l => /error|invalid|failed|no such|unable|unrecognized|cannot|could not/i.test(l));
  if (errLines.length) return errLines.slice(-3).join(' — ').slice(0, 500);
  return lines.slice(-5).join(' — ').slice(-500);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', d => out += d);
    p.stderr.on('data', d => err += d);
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error(err.slice(-800) || ('exit ' + code))));
  });
}

function runBuffer(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    const chunks = [];
    let err = '';
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => { err += d; if (err.length > 4000) err = err.slice(-2000); });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(err.slice(-500) || ('exit ' + code))));
  });
}

function hms(sec) {
  sec = Math.max(0, sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = (sec % 60).toFixed(2);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(5, '0')}`;
}

/* ---------- captions (SRT) ---------- */
const captionFonts = require('./font-library')(app, dialog, ipcMain, () => win);
ipcMain.handle('read-captions', async (_e, file) => {
  if (typeof file !== 'string' || path.extname(file).toLowerCase() !== '.srt') throw new Error('Expected an SRT file');
  const stat = await fs.promises.stat(file);
  if (!stat.isFile() || stat.size > 5 * 1024 * 1024) throw new Error('Subtitle file is too large');
  return parseSrt(await fs.promises.readFile(file, 'utf8'));
});
function srtTimeToSec(t) {
  const m = t.match(/(\d+):(\d{2}):(\d{2})[,.](\d{3})/);
  if (!m) return 0;
  return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000;
}
function secToSrtTime(s) {
  s = Math.round(Math.max(0, s) * 1000) / 1000;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  const ms = Math.round(s * 1000) % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}
function parseSrt(text) {
  const blocks = text.replace(/\r/g, '').trim().split(/\n\n+/);
  const cues = [];
  for (const b of blocks) {
    const lines = b.split('\n').filter(Boolean);
    const timeLine = lines.find(l => l.includes('-->'));
    if (!timeLine) continue;
    const [a, c] = timeLine.split('-->').map(x => x.trim());
    const start = srtTimeToSec(a), end = srtTimeToSec(c);
    const textLines = lines.slice(lines.indexOf(timeLine) + 1);
    if (textLines.length) cues.push({ start, end, text: textLines.join('\n') });
  }
  // Preserve source timings; never invent new cue boundaries from text length.
  return cues.filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.start >= 0 && c.end > c.start)
    .map(c => ({...c, text: c.text.replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, '').trim()}))
    .filter(c => c.text).sort((a,b) => a.start-b.start);
}
// Old Whisper files may contain an entire paragraph in one cue. Paginate before
// clipping so preview, manual cuts and automatic cuts all share the same timing.
// SRT has no word timestamps: page boundaries are proportional estimates.
function readableCaptionCues(cues) {
  const result=[];
  for(const cue of cues){
    if(!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.end<=cue.start)continue;
    const words=cue.text.replace(/<[^>]*>/g,'').replace(/\{[^}]*\}/g,'').trim().split(/\s+/).filter(Boolean);
    const lines=[];let line='';
    for(const word of words){
      if(line && (line+' '+word).length>36){lines.push(line);line=word;}
      else line+=(line?' ':'')+word;
    }
    if(line)lines.push(line);
    const pages=[];
    for(let i=0;i<lines.length;i+=2)pages.push(lines.slice(i,i+2).join('\n'));
    const total=pages.reduce((n,p)=>n+p.length,0);let used=0;
    for(const text of pages){
      const start=cue.start+(cue.end-cue.start)*used/total;used+=text.length;
      result.push({start,end:cue.start+(cue.end-cue.start)*used/total,text});
    }
  }
  return result;
}
function writeSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${secToSrtTime(c.start)} --> ${secToSrtTime(c.end)}\n${c.text}\n`).join('\n');
}
ipcMain.handle('save-captions',async(_e,cues)=>{
  const validated=require('./renderer/caption-model').validate(cues);
  const result=await dialog.showSaveDialog(win,{title:'Save subtitles / حفظ الترجمة',defaultPath:'Splitora-captions.srt',filters:[{name:'SubRip subtitles',extensions:['srt']}]});
  if(result.canceled||!result.filePath)return null;
  await fs.promises.writeFile(result.filePath,writeSrt(validated),'utf8');
  return result.filePath;
});
/** يرجع مسار ملف SRT جديد بتوقيتات منزاحة لمقطع معين (لوضع المقاطع المخصصة) */
function shiftSrtForClip(srtPath, clipStart, clipLen, tmpDir) {
  const cues = parseSrt(fs.readFileSync(srtPath, 'utf8'));
  const shifted = [];
  for (const c of cues) {
    const s = c.start - clipStart, e = c.end - clipStart;
    if (e <= 0 || s >= clipLen) continue; // خارج المقطع تماماً
    shifted.push({ start: Math.max(0, s), end: Math.min(clipLen, e), text: c.text });
  }
  const out = path.join(tmpDir, 'cap_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.srt');
  fs.writeFileSync(out, writeSrt(shifted), 'utf8');
  return out;
}
/** يجهز مسار ملف للاستخدام جوه فلتر ffmpeg (تهريب \ و : و ') */
function ffFilterPath(p) {
  let s = String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "'\\''");
  return `'${s}'`;
}
const CAPTION_STYLES = {
  bold: 'FontName=Arial,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=1.6,Shadow=0,Bold=1,Alignment=2',
  bar: 'FontName=Arial,PrimaryColour=&H00FFFFFF,BackColour=&H90000000,BorderStyle=3,Outline=0,Shadow=0,Bold=1,Alignment=2',
  pill: 'FontName=Arial,PrimaryColour=&H00FFFFFF,BackColour=&H00F67C2F,BorderStyle=3,Outline=0,Shadow=0,Bold=1,Alignment=2',
};
function captionForceStyle(styleKey, aspectRatio=16/9) {
  const base = CAPTION_STYLES[styleKey] || CAPTION_STYLES.bold;
  // مهم: مينفعش نحسب FontSize كنسبة من outH الحقيقي بالبيكسل.
  // FFmpeg بيحوّل SRT لـ ASS داخلياً بدون PlayResY، فبيفترض قيمة افتراضية 288،
  // وlibass بعدين بيكبّر تلقائياً بنسبة outH/288 عشان يوصل لدقة الفيديو الحقيقية.
  // يعني لازم نكتب القيمة "كإنها" على قماشة 288، ونسيب libass يكبّرها هو —
  // مش نكبّرها احنا الاول ويحصل تكبير مضاعف (ده كان سبب الترجمة العملاقة المتراكبة).
  // 11 على قماشة ASS الافتراضية (288px) ≈ 41px في 1080p: واضح بدون تغطية المشهد.
  // WrapStyle=0 يلف السطور الطويلة بذكاء، وMarginL/R يمنعان وصول النص لحواف الفيديو العمودي.
  const fontSize=(11*Math.min(1,Math.max(0.25,aspectRatio))).toFixed(2);
  return `${base},FontSize=${fontSize},MarginV=18,MarginL=28,MarginR=28,WrapStyle=0,ScaledBorderAndShadow=1`;
}

/* ---------- Reels studio (AI scenes + export) ---------- */
require('./reels-ai')({ app, ipcMain, safeStorage });
require('./reels-export')({ app, ipcMain, getWindow: () => win, FFMPEG, license, unpacked });
ipcMain.handle('reels-style-index', () => JSON.parse(fs.readFileSync(path.join(__dirname, 'renderer', 'reels', 'styles', 'index.json'), 'utf8')));
// only the provider pages that explain where to get an API key
const REELS_LINKS = ['https://aistudio.google.com/apikey', 'https://platform.openai.com/api-keys', 'https://console.anthropic.com/settings/keys', 'https://openrouter.ai/keys', 'https://console.mistral.ai/api-keys', 'https://console.groq.com/keys', 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai'];
ipcMain.handle('open-external', (_e, url) => { if (REELS_LINKS.includes(url)) shell.openExternal(url); return REELS_LINKS.includes(url); });
ipcMain.handle('reels-show-file', (_e, f) => { if (typeof f === 'string' && f.includes('Splitora Reels')) shell.showItemInFolder(f); });

/* ---------- license ---------- */
ipcMain.handle('license-status', () => license.getStatus());
ipcMain.handle('license-activate', (_e, key) => license.activate(key));

/* ---------- IPC ---------- */
ipcMain.handle('pick-video', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'اختر فيديو أو ملف صوتي',
    properties: ['openFile'],
    filters: [{ name: 'Video & Audio', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'avi', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});

ipcMain.handle('probe', async (_e, file) => {
  const out = await run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(out);
  const v = (j.streams || []).find(s => s.codec_type === 'video' && !s.disposition?.attached_pic) || {};
  const duration = parseFloat(j.format?.duration || v.duration || 0);
  const size = parseInt(j.format?.size || 0, 10) || fs.statSync(file).size;
  let fps = 30;
  const rate = v.avg_frame_rate || v.r_frame_rate || '';
  if (rate && rate.includes('/')) {
    const [num, den] = rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = num / den;
  } else if (rate && !isNaN(+rate) && +rate > 0) {
    fps = +rate;
  }
  return { duration, size, width: v.width || 0, height: v.height || 0, name: path.basename(file), fps };
});

ipcMain.handle('gen-thumbstrip', async (_e, opts) => {
  const { input, duration, count } = opts;
  if (!fs.existsSync(input) || !duration || duration <= 0) return [];
  const n = Math.max(4, Math.min(24, count || 14));
  const tmpDir = path.join(os.tmpdir(), 'splitora-thumbstrip-' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });
  const results = [];
  try {
    for (let i = 0; i < n; i++) {
      const t = Math.min(duration - 0.05, Math.max(0, (duration * (i + 0.5)) / n));
      const out = path.join(tmpDir, `f${i}.jpg`);
      try {
        await run(FFMPEG, ['-hide_banner', '-y', '-ss', String(t), '-i', input,
          '-frames:v', '1', '-vf', 'scale=160:-1', '-q:v', '4', out]);
        if (fs.existsSync(out)) {
          const b64 = fs.readFileSync(out).toString('base64');
          results.push('data:image/jpeg;base64,' + b64);
        }
      } catch (_e2) { /* skip failed frame, keep the rest */ }
    }
  } finally {
    fs.rm(tmpDir, { recursive: true, force: true }, () => {});
  }
  return results;
});

ipcMain.handle('gen-waveform', async (_e, opts) => {
  const { input, points } = opts;
  if (!fs.existsSync(input)) return [];
  const n = Math.max(20, Math.min(600, points || 200));
  try {
    // صوت خام أحادي بمعدل عينات منخفض — كفاية لرسم شكل الموجة، وسريع جداً
    const buf = await runBuffer(FFMPEG, ['-hide_banner', '-v', 'error', '-i', input,
      '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1']);
    const sampleCount = Math.floor(buf.length / 2); // 16-bit = 2 bytes/sample
    if (sampleCount < 1) return [];
    const perBucket = Math.max(1, Math.floor(sampleCount / n));
    const peaks = [];
    for (let i = 0; i < n; i++) {
      const start = i * perBucket;
      const end = Math.min(sampleCount, start + perBucket);
      if (start >= sampleCount) { peaks.push(0); continue; }
      let maxAbs = 0;
      for (let j = start; j < end; j += 4) { // نأخذ عينة كل 4 لسرعة الحساب
        const v = Math.abs(buf.readInt16LE(j * 2));
        if (v > maxAbs) maxAbs = v;
      }
      peaks.push(maxAbs / 32768);
    }
    return peaks;
  } catch (_e2) {
    return []; // الفيديو من غير صوت أو فشل الاستخراج — نتجاهل ونسيب الفيلم سترip يشتغل لوحده
  }
});

ipcMain.handle('pick-srt', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'اختاري ملف الترجمة',
    filters: [{ name: 'SubRip Subtitle', extensions: ['srt'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});

ipcMain.handle('pick-outdir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'اختر مجلد الحفظ', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});

ipcMain.handle('default-outdir', () => app.getPath('videos') || app.getPath('downloads'));

ipcMain.handle('split', async (_e, opts) => {
  const { input, outDir, clipSec, quality, reels, duration,
          mode, ranges, fps, thumbnail,
          captionsPath, captionsStyle, videoW, videoH } = opts;
  if (!fs.existsSync(input)) throw new Error('input not found');
  const media = JSON.parse(await run(FFPROBE, ['-v','error','-show_streams','-of','json',input]));
  const audioOnly = !media.streams.some(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);
  if(audioOnly&&!media.streams.some(s=>s.codec_type==='audio'))throw Error('No playable audio or video stream');
  const extension = audioOnly ? 'm4a' : 'mp4';

  const licStatus = await license.getStatus();
  if (licStatus.mode === 'locked') throw new Error('E_LICENSE_LOCKED');
  const watermarkPath = licStatus.watermark ? unpacked(path.join(__dirname, 'build', 'icon.png')) : null;
  const hasWatermark = !audioOnly && !!(watermarkPath && fs.existsSync(watermarkPath));
  const captionModel=require('./renderer/caption-model');
  for(const font of captionFonts.list())captionModel.registerFont(font.family);
  const editedCues=opts.captionCues==null?null:captionModel.validate(opts.captionCues);
  const hasCaptions = !audioOnly && (editedCues!==null?editedCues.length>0:!!(captionsPath && fs.existsSync(captionsPath)));
  const exportCues=hasCaptions?(editedCues||parseSrt(fs.readFileSync(captionsPath,'utf8'))):[];

  const capsTmpDir = hasCaptions ? path.join(os.tmpdir(), 'splitora-caps-' + Date.now()) : null;
  if (capsTmpDir) fs.mkdirSync(capsTmpDir, { recursive: true });

  // دالة بتاخد مسار SRT للمقطع الحالي (بدون إزاحة للأوتوماتيك، بإزاحة للمقاطع المخصصة)
  function captionsFilterFor(start=0,length=Infinity) {
    const readablePath=path.join(capsTmpDir,'styled_'+Math.random().toString(36).slice(2)+'.ass');
    const settings=opts.captionSettings||{preset:captionsStyle};
    fs.writeFileSync(readablePath,captionModel.ass(captionModel.clip(exportCues,start,length),settings,reels?9/16:(videoW&&videoH?videoW/videoH:16/9)),'utf8');
    return `ass=filename=${ffFilterPath(readablePath)}:fontsdir=${ffFilterPath(captionFonts.directory())}`;
  }

  // dedicated subfolder per job: <video name>_parts, deduped
  const base = path.basename(input).replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 60) || 'video';
  let jobDir = path.join(outDir, base + '_parts');
  let k = 2;
  while (fs.existsSync(jobDir)) jobDir = path.join(outDir, `${base}_parts_${k++}`);
  fs.mkdirSync(jobDir, { recursive: true });

  const useFps = fps && fps > 0;
  const needsEncode = audioOnly || reels || quality !== 'copy' || useFps || hasWatermark || hasCaptions;

  // مدخل العلامة المائية خلال الفترة التجريبية.
  function overlayInputs() {
    const list = [];
    if (hasWatermark) list.push(watermarkPath);
    return list;
  }

  // scale/pad/fps/captions chain، مع العلامة المائية التجريبية عند الحاجة.
  function filterArgs(capFilterStr) {
    if(audioOnly)return [];
    const vf = [];
    if (reels) {
      const w = quality === '720' ? 720 : 1080, h = quality === '720' ? 1280 : 1920;
      vf.push(`scale=${w}:${h}:force_original_aspect_ratio=decrease`, `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`);
    } else if (quality === '1080') vf.push('scale=-2:min(1080\\,ih)');
    else if (quality === '720') vf.push('scale=-2:min(720\\,ih)');
    if (useFps) vf.push('fps=' + fps);
    if (capFilterStr) vf.push(capFilterStr);

    if (!hasWatermark) return vf.length ? ['-vf', vf.join(',')] : [];

    const filters = [];
    let cur = '[0:v]';
    if (vf.length) { filters.push(`${cur}${vf.join(',')}[vbase]`); cur = '[vbase]'; }

    const steps = [];
    let inputIdx = 1;
    if (hasWatermark) steps.push({ input: inputIdx++, scale: 'iw*0.16:-1', pos: 'W-w-16:H-h-16' });

    steps.forEach((s, i) => {
      const isLast = i === steps.length - 1;
      const outLabel = isLast ? '[vout]' : `[vtmp${i}]`;
      if (s.scale) {
        filters.push(`[${s.input}:v]scale=${s.scale}[ov${i}]`);
        filters.push(`${cur}[ov${i}]overlay=${s.pos}:format=auto${outLabel}`);
      } else {
        filters.push(`${cur}[${s.input}:v]overlay=${s.pos}:format=auto${outLabel}`);
      }
      cur = outLabel;
    });
    return ['-filter_complex', filters.join(';')];
  }
  function mapArgs() {
    if(audioOnly)return ['-map','0:a:0','-vn'];
    return hasWatermark ? ['-map', '[vout]', '-map', '0:a?'] : ['-map', '0:v:0', '-map', '0:a?'];
  }
  const codecArgs = audioOnly ? ['-c:a','aac','-b:a','192k'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];

  function runFfmpeg(args, progressBase, progressSpan, totalSec) {
    return new Promise((resolve, reject) => {
      const p = spawn(FFMPEG, args, { windowsHide: true });
      currentJob = p;
      let err = '';
      p.stderr.on('data', d => {
        const s = d.toString();
        err += s; if (err.length > 6000) err = err.slice(-3000);
        const m = s.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && totalSec > 0 && win && !win.isDestroyed()) {
          const t = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
          const ratio = progressBase + Math.min(1, t / totalSec) * progressSpan;
          win.webContents.send('split-progress', Math.min(0.999, ratio));
        }
      });
      p.on('error', e => { currentJob = null; reject(e); });
      p.on('close', code => {
        currentJob = null;
        if (code === null) return reject(new Error('cancelled'));
        if (code !== 0) return reject(new Error(extractFfmpegError(err) || ('ffmpeg exit ' + code)));
        resolve();
      });
    });
  }

  if (mode === 'ranges' && Array.isArray(ranges) && ranges.length) {
    // ===== custom from→to clips =====
    for (let i = 0; i < ranges.length; i++) {
      const r = ranges[i];
      const len = Math.max(0.1, r.end - r.start);
      const out = path.join(jobDir, `Splitora_Part_${String(i + 1).padStart(3, '0')}.${extension}`);
      const args = ['-hide_banner', '-y', '-ss', String(r.start), '-i', input];
      for (const ov of overlayInputs()) args.push('-i', ov);
      args.push('-t', String(len));
      let capFilterStr = null;
      if (hasCaptions) {
        capFilterStr = captionsFilterFor(r.start,len);
      }
      if (needsEncode) { args.push(...filterArgs(capFilterStr), ...codecArgs); }
      else { args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero'); }
      args.push(...mapArgs(), out);
      await runFfmpeg(args, i / ranges.length, 1 / ranges.length, len);
    }
  } else {
    // ===== automatic equal splitting (segment muxer, single pass) =====
    const outPat = path.join(jobDir, 'Splitora_Part_%03d.'+extension);
    const args = ['-hide_banner', '-y', '-i', input];
    for (const ov of overlayInputs()) args.push('-i', ov);
    const capFilterStr = hasCaptions ? captionsFilterFor() : null;
    if (needsEncode) {
      args.push(...filterArgs(capFilterStr), ...codecArgs);
      if(!audioOnly)args.push('-force_key_frames', `expr:gte(t,n_forced*${clipSec})`);
    } else {
      args.push('-c', 'copy');
    }
    args.push(...mapArgs(), '-f', 'segment', '-segment_time', String(clipSec));
    if (needsEncode) args.push('-segment_time_delta', '0.05'); // second-accurate cuts with forced keyframes
    args.push('-reset_timestamps', '1', '-segment_start_number', '1', outPat);
    await runFfmpeg(args, 0, 1, duration || 0);
  }
  if (capsTmpDir) fs.rm(capsTmpDir, { recursive: true, force: true }, () => {});

  // ===== collect parts =====
  let files = fs.readdirSync(jobDir)
    .filter(f => /^Splitora_Part_\d+\.(mp4|m4a)$/.test(f)).sort()
    .map(f => ({ name: f, path: path.join(jobDir, f) }));
  if (!files.length) throw new Error('no output produced');

  // ===== embed thumbnail as cover art (attached_pic) =====
  if (!audioOnly && thumbnail && fs.existsSync(thumbnail)) {
    for (const f of files) {
      const tmp = f.path + '.cover.mp4';
      try {
        await run(FFMPEG, ['-hide_banner', '-y', '-i', f.path, '-i', thumbnail,
          '-map', '0', '-map', '1', '-c', 'copy', '-c:v:1', 'mjpeg', '-disposition:v:1', 'attached_pic', tmp]);
        fs.renameSync(tmp, f.path);
      } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (_) {} }
    }
  }

  files = files.map(f => ({ name: f.name, path: f.path, size: fs.statSync(f.path).size }));
  return { dir: jobDir, files };
});

/* ---------- overlay / thumbnail helpers ---------- */
ipcMain.handle('save-temp-png', (_e, dataUrl) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('bad png data');
  const dir = path.join(app.getPath('userData'), 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, 'overlay_' + Date.now() + '.png');
  fs.writeFileSync(p, Buffer.from(m[1], 'base64'));
  return p;
});

ipcMain.handle('pick-image', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'اختر صورة الثامنيل',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return r.filePaths[0];
});

/* ---------- yt-dlp: download videos from URLs (YouTube, TikTok, 1800+ sites) ---------- */
const YTDLP_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : (process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp');
function bundledYtdlp() {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', YTDLP_NAME), // packaged app
    path.join(__dirname, 'bin', YTDLP_NAME)                    // dev mode
  ];
  return candidates.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } }) || null;
}
function ytdlpPath() {
  // writable copy in userData so self-update (-U) works even when the app dir is read-only
  try {
    const dir = path.join(app.getPath('userData'), 'bin');
    const target = path.join(dir, YTDLP_NAME);
    if (!fs.existsSync(target)) {
      const src = bundledYtdlp();
      if (!src) return null;
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(src, target);
    }
    if (process.platform !== 'win32') { try { fs.chmodSync(target, 0o755); } catch (_) {} }
    return target;
  } catch (_) { return bundledYtdlp(); }
}
let YTDLP = null;
app.whenReady().then(() => {
  YTDLP = ytdlpPath();
  // silent self-update in the background (YouTube changes often; yt-dlp patches fast)
  if (YTDLP) { try { spawn(YTDLP, ['-U'], { windowsHide: true }).on('error', () => {}); } catch (_) {} }
});

function mapYtdlpError(err) {
  if (/Private video|This video is private/i.test(err)) return 'E_PRIVATE';
  if (/confirm your age|age-restricted/i.test(err)) return 'E_AGE';
  if (/Unsupported URL|is not a valid URL/i.test(err)) return 'E_UNSUPPORTED';
  if (/not a bot|Sign in to confirm/i.test(err)) return 'E_BOTCHECK';
  if (/Video unavailable|has been removed/i.test(err)) return 'E_UNAVAILABLE';
  if (/getaddrinfo|timed out|Network|Temporary failure|unable to download/i.test(err)) return 'E_NETWORK';
  return (err || '').trim().slice(-400) || 'E_UNKNOWN';
}

let currentDl = null;

ipcMain.handle('url-info', async (_e, url) => {
  if (!YTDLP) throw new Error('E_NO_YTDLP');
  try {
    const out = await run(YTDLP, ['-J', '--no-playlist', '--no-warnings', url]);
    const j = JSON.parse(out);
    const info = j.entries ? j.entries[0] : j;
    return {
      title: info.title || 'video',
      duration: info.duration || 0,
      uploader: info.uploader || info.channel || '',
      thumbnail: info.thumbnail || ''
    };
  } catch (e) { throw new Error(mapYtdlpError(String(e.message || e))); }
});

ipcMain.handle('url-download-directory', () => path.join(app.getPath('downloads'), 'Splitora'));
ipcMain.handle('open-downloads', () => {
  const dir = path.join(app.getPath('downloads'), 'Splitora');
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
ipcMain.handle('url-download', async (_e, url) => {
  if (!YTDLP) throw new Error('E_NO_YTDLP');
  const dir = path.join(app.getPath('downloads'), 'Splitora');
  fs.mkdirSync(dir, { recursive: true });
  const args = ['--no-playlist', '--newline', '--no-warnings', '--no-quiet', '--restrict-filenames',
    '-f', 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
    '--merge-output-format', 'mp4',
    '--ffmpeg-location', path.dirname(FFMPEG),
    '-o', path.join(dir, '%(title).80B [%(id)s].%(ext)s'),
    '--print', 'after_move:filepath',
    url];
  return await new Promise((resolve, reject) => {
    const p = spawn(YTDLP, args, { windowsHide: true });
    currentDl = p;
    let err = '', fileOut = '';
    p.stdout.on('data', d => {
      for (const line of d.toString().split(/\r?\n/)) {
        const m = line.match(/\[download\]\s+([\d.]+)%/);
        if (m && win && !win.isDestroyed()) win.webContents.send('url-progress', Math.min(0.999, parseFloat(m[1]) / 100));
        const t2 = line.trim();
        if (t2 && (t2.startsWith('/') || /^[A-Za-z]:\\/.test(t2))) fileOut = t2; // printed final filepath
      }
    });
    p.stderr.on('data', d => { err += d; if (err.length > 6000) err = err.slice(-3000); });
    p.on('error', e => { currentDl = null; reject(e); });
    p.on('close', code => {
      currentDl = null;
      if (code === null) return reject(new Error('cancelled'));
      if (code !== 0) return reject(new Error(mapYtdlpError(err)));
      if (fileOut && fs.existsSync(fileOut)) return resolve(fileOut);
      // fallback: newest video file in the downloads dir
      try {
        const c = fs.readdirSync(dir).map(f => path.join(dir, f))
          .filter(f => /\.(mp4|mkv|webm|mov)$/i.test(f))
          .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
        if (c) return resolve(c);
      } catch (_) {}
      reject(new Error(mapYtdlpError(err)));
    });
  });
});

ipcMain.handle('cancel-download', () => {
  if (currentDl) { try { currentDl.kill('SIGKILL'); } catch (_) {} currentDl = null; return true; }
  return false;
});

ipcMain.handle('cancel-split', () => {
  if (currentJob) { try { currentJob.kill('SIGKILL'); } catch (_) {} currentJob = null; return true; }
  return false;
});

/* ---------- Whisper: توليد ترجمة تلقائي محلياً بالكامل (offline, مجاني) ---------- */
/* نفس منطق تجهيز yt-dlp بالظبط: باينري whisper.cpp بيتحمّل وقت البناء (bin/)،
   وموديل الصوت (ggml) بيتحمّل مرة واحدة عند أول استخدام لملف المستخدم (userData) — عشان منكبرش حجم المثبّت. */
const WHISPER_NAME = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
function bundledWhisper() {
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', WHISPER_NAME), // packaged app
    path.join(__dirname, 'bin', WHISPER_NAME)                    // dev mode
  ];
  return candidates.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } }) || null;
}
function whisperBinPath() {
  // على عكس yt-dlp، الأداة دي مالهاش تحديث ذاتي، فمفيش داعي لنسخة في userData
  // (ده كان هو سبب رجوع نفس الخطأ بعد كل تحديث: نسخة قديمة معطوبة كانت متخزنة
  // هناك من إصدار فاشل قبل كده وبتتستخدم بدل الملف الجديد المُصلَّح داخل الإصدار).
  const p = bundledWhisper();
  if (p && process.platform !== 'win32') { try { fs.chmodSync(p, 0o755); } catch (_) {} }
  return p;
}
let WHISPER = null;
app.whenReady().then(() => {
  WHISPER = whisperBinPath();
  // تنضيف أي نسخة قديمة معطوبة كانت اتخزنت في userData من إصدارات سابقة
  try {
    const stale = path.join(app.getPath('userData'), 'bin', WHISPER_NAME);
    if (fs.existsSync(stale)) fs.unlinkSync(stale);
  } catch (_) {}
});

// موديلات ggml الرسمية من مستودع whisper.cpp — متعددة اللغات (تدعم العربي والإنجليزي وغيرهم)
const WHISPER_MODELS = {
  tiny:  { file: 'ggml-tiny.bin',  sizeMB: 75,  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin' },
  base:  { file: 'ggml-base.bin',  sizeMB: 142, url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin' },
  small: { file: 'ggml-small.bin', sizeMB: 466, url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin' },
};
function whisperModelsDir() {
  const dir = path.join(app.getPath('userData'), 'whisper-models');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function whisperModelPath(size) {
  const m = WHISPER_MODELS[size];
  return m ? path.join(whisperModelsDir(), m.file) : null;
}

ipcMain.handle('whisper-status', () => {
  const models = {};
  for (const key of Object.keys(WHISPER_MODELS)) {
    const p = whisperModelPath(key);
    models[key] = { sizeMB: WHISPER_MODELS[key].sizeMB, downloaded: fs.existsSync(p) };
  }
  return { available: !!WHISPER, models };
});

let currentModelDl = null;
function downloadWithRedirects(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const req = https.get(url, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        file.close(); fs.unlink(dest, () => {});
        resolve(downloadWithRedirects(res.headers.location, dest, onProgress));
        return;
      }
      if (res.statusCode !== 200) {
        file.close(); fs.unlink(dest, () => {});
        return reject(new Error('HTTP ' + res.statusCode));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10);
      let loaded = 0;
      res.on('data', chunk => { loaded += chunk.length; if (total && onProgress) onProgress(loaded / total); });
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve()));
      file.on('error', reject);
    });
    currentModelDl = req;
    req.on('error', e => { file.close(); fs.unlink(dest, () => {}); reject(e); });
  });
}
ipcMain.handle('whisper-download-model', async (_e, size) => {
  const m = WHISPER_MODELS[size];
  if (!m) throw new Error('E_BAD_MODEL');
  const dest = whisperModelPath(size);
  const tmp = dest + '.part';
  try {
    await downloadWithRedirects(m.url, tmp, ratio => {
      if (win && !win.isDestroyed()) win.webContents.send('whisper-model-progress', ratio);
    });
    fs.renameSync(tmp, dest);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw new Error(/cancel/i.test(String(e.message)) ? 'cancelled' : 'E_DOWNLOAD_FAILED');
  } finally {
    currentModelDl = null;
  }
});
ipcMain.handle('cancel-whisper-model-download', () => {
  if (currentModelDl) { try { currentModelDl.destroy(); } catch (_) {} currentModelDl = null; return true; }
  return false;
});

let currentWhisperJob = null;
ipcMain.handle('whisper-transcribe', async (_e, opts) => {
  const { input, model, language } = opts; // language: 'auto' | 'ar' | 'en' | ...
  if (!WHISPER) throw new Error('E_NO_WHISPER');
  const modelPath = whisperModelPath(model || 'small');
  if (!modelPath || !fs.existsSync(modelPath)) throw new Error('E_NO_MODEL');
  if (!fs.existsSync(input)) throw new Error('input not found');

  const tmpDir = path.join(os.tmpdir(), 'splitora-whisper-' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });
  const wavPath = path.join(tmpDir, 'audio.wav');
  const outBase = path.join(tmpDir, 'out'); // whisper-cli بيضيف .srt لوحده

  try {
    // whisper.cpp محتاج WAV أحادي 16kHz بالظبط
    await run(FFMPEG, ['-hide_banner', '-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', wavPath]);

    await new Promise((resolve, reject) => {
      // Multilingual transcription, NOT translation. Keep timestamp decoding
      // enabled: -nt disables it in whisper.cpp (not just console output).
      const args = ['-m', modelPath, '-f', wavPath, '-osrt', '-of', outBase, '-l', language || 'auto', '-ml', '42', '-sow', '-bs', '5'];
      const p = spawn(WHISPER, args, { windowsHide: true });
      currentWhisperJob = p;
      let err = '';
      p.stderr.on('data', d => {
        const s = d.toString();
        err += s; if (err.length > 6000) err = err.slice(-3000);
        if (win && !win.isDestroyed()) win.webContents.send('whisper-transcribe-log', s);
      });
      p.on('error', e => { currentWhisperJob = null; reject(e); });
      p.on('close', code => {
        currentWhisperJob = null;
        if (code === null) return reject(new Error('cancelled'));
        if (code !== 0) return reject(new Error((extractFfmpegError(err) || 'whisper') + ' (exit ' + code + ')'));
        resolve();
      });
    });

    const srtOut = outBase + '.srt';
    if (!fs.existsSync(srtOut)) throw new Error('E_NO_OUTPUT');
    if (!parseSrt(fs.readFileSync(srtOut, 'utf8')).length) throw new Error('E_NO_OUTPUT');
    // ننقلها لملف دائم بره الـ tmp عشان تفضل موجودة وقابلة للتعديل بعد ما نمسح المجلد المؤقت
    const finalDir = path.join(app.getPath('userData'), 'whisper-out');
    fs.mkdirSync(finalDir, { recursive: true });
    const finalSrt = path.join(finalDir, 'auto_' + Date.now() + '.srt');
    fs.copyFileSync(srtOut, finalSrt);
    return finalSrt;
  } finally {
    fs.rm(tmpDir, { recursive: true, force: true }, () => {});
  }
});
ipcMain.handle('cancel-whisper', () => {
  if (currentWhisperJob) { try { currentWhisperJob.kill('SIGKILL'); } catch (_) {} currentWhisperJob = null; return true; }
  return false;
});

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));
ipcMain.handle('open-file', (_e, f) => shell.openPath(f));

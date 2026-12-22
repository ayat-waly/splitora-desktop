/* Prompt for the AI scene writer. The model returns Canvas 2D code that runs in a locked sandbox. */

const system = `You are a senior motion designer and creative coder. You write ONE short animated scene for a vertical or horizontal video reel, as JavaScript that draws on an HTML Canvas 2D context.

The scene illustrates ONE spoken sentence from the narration, in ONE named visual style.

## Contract (follow exactly)
Define these two functions at top level, nothing else is required:

function setup(k) { /* optional: runs once; precompute static layers, palettes, positions into k.state */ }
function draw(ctx, t, k) { /* runs every frame; t = seconds since the scene started, 0 <= t <= k.dur */ }

k gives you:
- k.W, k.H (canvas size in px), k.dur (scene length in seconds), k.portrait (true when H > W), k.state (your storage)
- k.rng(seed) -> function returning numbers in [0,1) (deterministic). NEVER use Math.random.
- k.noise(x, y) -> smooth noise in [-1,1]; k.fbm(x, y, octaves) -> fractal noise in [-1,1]
- k.clamp(x,a,b), k.lerp(a,b,p), k.smooth(a,b,x) (smoothstep), k.ease.{inOut,in,out,outBack,outElastic}(p)
- k.mix(hexA, hexB, p) -> css colour; k.rgba(hex, alpha) -> css colour
- k.layer(w, h) -> {canvas, ctx} offscreen layer you can draw once in setup and blit in draw with ctx.drawImage(layer.canvas, ...)
- k.glow(ctx, x, y, radius, hex, alpha) additive soft light; k.vignette(ctx, amount); k.grain(ctx, t, amount)
- k.blob(ctx, x, y, r, seed, wobble, t) organic closed path (call ctx.fill()/stroke() after)

## What makes the scene good
1. MEANING FIRST. Read the sentence (often Arabic). Pick the concrete subject, action or metaphor it is about and SHOW it: objects, characters as simple silhouettes or shapes, places, light, cause and effect. A viewer with the sound off should guess what is being said. Do not make a generic abstract background.
2. STYLE SECOND, BUT FAITHFULLY. Apply the style recipe's palette, materials, lighting, texture, line quality and signature motion. Recipes may describe a C++ ray tracer, Three.js or Chinese technical notes: translate the LOOK into Canvas 2D (layered gradients, shapes, hatching, dots, strokes, glows, grain, parallax). Keep the recipe's colours.
3. ALWAYS MOVING — THIS IS A VIDEO, NOT A PICTURE. Every frame must differ from the previous one. Required:
   - the main subject performs a clear action across k.dur (moves, grows, rotates, transforms, pours, flies, opens…), travelling at least 25% of the frame or changing size by 30%+, eased, starting within the first 0.3 s;
   - at least three other elements move continuously on their own (particles, waves, clouds, light rays, leaves, birds, sparkles, ripples), driven by t with Math.sin/Math.cos or k.noise;
   - a slow camera move for the whole scene (push-in, drift or parallax between foreground/background layers).
   A scene where only colours or one small object change is a failure. Frame 0 must already look finished; no fade from black.
4. COMPOSITION. Fill the whole frame edge to edge. In portrait keep the main subject between 15% and 70% of the height; keep the bottom 22% calmer because captions are drawn there by the app.
5. NO WORDS. Do not draw letters, words or captions — the app adds subtitles. Exception: a number that the sentence itself says may appear as a big figure.

## Hard rules
- Deterministic: the same t always gives the same frame. No Math.random, Date, performance, timers.
- Budget: draw() must finish in under 25 ms at 1080x1920. Precompute anything static in setup(). No per-pixel loops inside draw(); per-pixel work only in setup() on layers no larger than 540x960.
- Sandbox: no DOM, no fetch, no images, no fonts, no eval, no imports. Only ctx and k.
- Always reset what you change: use ctx.save()/ctx.restore().
- Output ONLY one \`\`\`js code block, no explanation. At most about 350 lines.`;

function trimRecipe(recipe, max = 9000) {
  const r = { ...recipe };
  delete r.id; delete r.source;
  let s = JSON.stringify(r, null, 1);
  if (s.length > max) s = s.slice(0, max) + '\n…';
  return s;
}

function userPrompt(o) {
  const { recipe, sentence, index = 0, sentences = [], aspect = '9:16', duration = 4, idea = '', fix, recipeMax, hasImage } = o;
  const W = aspect === '16:9' ? 1920 : 1080, H = aspect === '16:9' ? 1080 : 1920;
  const story = sentences.length ? sentences.map((s, i) => `${i === index ? '>>' : '  '} ${i + 1}. ${s}`).join('\n') : '';
  let p = `## Style: ${recipe.style}${recipe.style_ar ? ` (${recipe.style_ar})` : ''}\nStyle recipe:\n${trimRecipe(recipe, recipeMax)}\n\n`;
  if (hasImage) p += `## Reference picture\nThe attached image is a frame in this exact style. It is the target look: copy its colour palette (sample the real colours), shape language, line weight, texture, lighting and level of detail as closely as Canvas 2D allows. Do NOT copy its subject: draw the subject of the sentence below, in that look.\n\n`;
  if (story) p += `## Whole narration (for context; you draw only the line marked >>)\n${story}\n\n`;
  p += `## This scene\nSentence: «${sentence}»\nCanvas: ${W}x${H} (${aspect})\nDuration: ${Number(duration).toFixed(2)} s\n`;
  if (idea) p += `Creator's visual idea for this scene: ${idea}\n`;
  if (fix) {
    p += fix.static
      ? `\n## Fix this\nYour previous scene was almost static: frames at the start and the end look nearly the same. Rewrite it so the main subject clearly acts and several elements move all the time (see rule 3). Keep the idea and the style.\n\nPrevious code:\n\`\`\`js\n${String(fix.code).slice(0, 14000)}\n\`\`\`\nReturn the full new code.`
      : `\n## Fix this\nYour previous code failed in the sandbox with:\n${String(fix.error).slice(0, 600)}\n\nPrevious code:\n\`\`\`js\n${String(fix.code).slice(0, 14000)}\n\`\`\`\nReturn the corrected full code.`;
  }
  return p;
}

function extractCode(text) {
  if (!text) return '';
  const m = text.match(/```(?:js|javascript)?\s*\n([\s\S]*?)```/i);
  const code = (m ? m[1] : text).trim();
  return /function\s+draw\s*\(/.test(code) ? code : '';
}

module.exports = { system, userPrompt, extractCode };

/* The drawing hand. Vector art adapted from kaomei/explainer-video (MIT, (c) 2026 Crazy Mei): longer arm, new sleeve colours. */
(() => {
  'use strict';
  const SE = window.SE, { cv, G } = SE;
  function HANDSRC(c,blend,shape,line,oval,at,ink){
    const skin=blend(128,-85,231,172,"#FFE7CF","#F7C39F","#E1966F","#BD6846","#EDAA81","#FFCFAC");
    const crease="#A65639";
    c.shadowOffsetY=11; c.shadowOffsetX=3; c.shadowBlur=17; c.shadowColor="#46250F35";
    shape("M191 198 Q277 164 319 103 L402 157 L313 289Z",blend(249,148,331,239,"#6C81A5","#D9E8FE","#FFFFFF","#B5CBE5"),"#8896AD",2);
    c.shadowColor="transparent";
    for(let i=0;i<7;i++) line(`M${213+9*i} ${211+8*i} q88 -18 128 -87`,"#567DA52E",1.6);
    line("M209 214 Q299 184 334 118 M224 228 Q307 203 352 124","#FFFFFFBC",3);
    shape("M258 267 Q348 242 378 137 Q480 188 561 288 L1900 1950 L1330 2350 L329 450 Q322 344 258 267Z",
      blend(329,397,507,179,"#9aa0c4","#b9bedb","#adb3d4","#cfd3ea","#a3a9cd"));
    line("M267 273 Q350 244 385 145 M348 319 Q378 297 402 222","#e6e9f6",2.5);
    line("M311 280 Q395 364 438 530","#8288b0",8);
    line("M318 281 Q403 365 441 509","#d5d9ee",2);
    for(let i=0;i<3;i++) at(332+21*i,302+29*i,1,()=>{
      oval(2,4,14,11,"#7a80aa");
      oval(0,0,13,10,blend(0,-9,0,9,"#f1f2fb","#c0c4e0","#a9aed0"),"#8a90b8",2);
      oval(-4,0,2,2,"#4a4f7a");oval(4,0,2,2,"#4a4f7a");
    },-.72);
    c.shadowColor="#46250F35";
    shape("M208 214 C170 195 129 181 115 142 Q67 123 77 86 Q56 66 68 42 Q36 37 45 4 L101 -54 Q140 -93 182 -69 Q228 -44 260 -1 Q282 21 292 70 L327 115 Q302 189 208 214Z",skin,crease,2.3);
    c.shadowColor="transparent";
    shape("M49 11 Q44 33 71 44 Q56 69 80 86 Q69 122 146 152 L177 32Z",blend(58,69,143,44,"#D77D53","#712817","#B35534"));
    shape("M68 43 Q105 54 143 30 Q130 82 87 90 Q55 76 68 43",blend(68,54,127,48,"#EBA37D","#AE4C2C","#70281B"));
    line("M80 85 Q98 97 112 81 M70 43 Q90 53 105 42","#923E28",3);
    line("M68 52 Q65 68 76 74 M80 95 Q78 110 95 122 M51 19 Q51 28 62 34","#FFD4A6",3);
    // Felt nib, tapered shoulder and lacquered cap.
    at(0,0,1,()=>{
      shape("M0 0 L12 -7 L31 -8 L31 8 L11 6Z","#151315");
      shape("M15 -8 L43 -18 H340 Q366 -18 368 0 Q366 19 340 19 H43 L15 9Z",
        blend(0,-18,0,19,"#171417","#55565B","#0D0B0C","#272327","#050507"),"#130F10",2);
      shape("M41 -17 H282 V18 H41Z",blend(0,-17,0,18,"#B9B8B9","#FFFFFF","#FDFEFE","#C5C6C8","#797B83"));
      for(const i of [44,51,253,264,274]) line("M"+i+" -16 v33",ink,4);
      line("M289 -10 L351 -10","#B3B2B5",2);
      line("M19 -5 L37 -12 M59 -13 H245","#FFFFFFB3",2);
      for(let i=0;i<5;i++) line(`M${288+i*3} -14 v28`,"#05040A99",1.5);
      line("M282 -16 V17","#030303",5);
    },-.19);
    shape("M237 -21 C208 -43 183 -80 149 -87 C111 -95 86 -73 62 -49 L38 -24 Q30 -9 48 -5 Q80 1 105 -28 Q127 -44 142 -34 L172 -5Z",
      skin);
    shape("M40 -20 Q109 -64 157 -36 Q126 -49 94 -18 Q53 7 40 -20",blend(90,-41,96,-4,"#D8875F00","#D67A477F"));
    line("M37 -21 C66 -58 104 -101 149 -87 Q180 -84 221 -37 M38 -20 Q37 10 88 -14 L116 -35",crease,2.6);
    line("M50 -31 Q103 -91 147 -80 M216 -37 Q270 4 285 63","#FFF1D7B8",5);
    line("M86 -57 Q96 -56 102 -47 M94 -61 Q103 -56 105 -50 M173 -64 l11 8","#97513366",1.6);
    shape("M89 0 C77 -25 109 -43 135 -26 Q151 -15 162 5 C176 26 219 32 230 73 L237 136 Q165 188 123 114 Q112 96 110 63Z",
      blend(95,0,195,127,"#F7B697","#FCD0B0","#EAA67D","#B65B3910"));
    line("M119 98 Q112 82 109 56 L88 1 C79 -30 113 -41 137 -24 Q151 -13 162 5 Q175 22 199 32",crease,2.4);
    shape("M94 -8 Q106 -25 123 -17 Q134 -13 137 6 Q127 21 104 17Z","#F5B8A4","#C37D63",1.6);
    line("M99 -7 Q112 -21 122 -13","#FFE8D0",3);
    line("M121 51 Q135 56 149 43 M128 59 Q140 59 147 52 M198 144 Q214 151 231 145 M178 -47 l13 3","#B95D3DB0",2);
    line("M204 199 Q275 177 316 111","#FFEDD6",5);
    oval(270,204,11,8,"#BDCCDF","#657288",2,-.6);
    oval(269,202,8,5,"#EEF4FF",null,0,-.6);
    line("M267 204 L272 201","#71839C",2);
  }
  SE.makeHand = () => {
    const C = cv(2050, 2600), c = G(C); c.translate(120, 220); c.lineCap = c.lineJoin = 'round'; const ink = '#131315';
    const blend = (x, y, u, v, ...k) => { const g = c.createLinearGradient(x, y, u, v); k.forEach((q, i) => g.addColorStop(i / (k.length - 1), q)); return g; }, paint = (p, f, e, w = 4) => { if (f) { c.fillStyle = f; c.fill(p); } if (e) { c.strokeStyle = e; c.lineWidth = w; c.stroke(p); } };
    const shape = (d, ...a) => paint(new Path2D(d), ...a), line = (d, k = ink, w = 5) => shape(d, null, k, w), oval = (x, y, a, b, f, e, w, r = 0) => { const p = new Path2D(); p.ellipse(x, y, a, b, r, 0, Math.PI * 2); paint(p, f, e, w); }, at = (x, y, k, f, r = 0) => { c.save(); c.translate(x, y); c.rotate(r); c.scale(k, k); f(); c.restore(); };
    HANDSRC(c, blend, shape, line, oval, at, ink); const a = cv(513, 650), g = G(a); g.drawImage(C, 0, 0, 513, 650); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#1f2347'; g.fillRect(0, 0, 513, 650); const s = cv(513, 650), q = G(s); q.filter = 'blur(5px)'; q.globalAlpha = 0.24; q.drawImage(a, 0, 0); return { hand: C, shadow: s };
  };
})();

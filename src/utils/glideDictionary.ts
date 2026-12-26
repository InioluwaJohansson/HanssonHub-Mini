// QWERTY layout coordinates in key-width units for spatial glide-typing matching
export const QWERTY_KEY_COORDS: Record<string, { x: number; y: number }> = {
  q: { x: 0.5, y: 0.5 }, w: { x: 1.5, y: 0.5 }, e: { x: 2.5, y: 0.5 }, r: { x: 3.5, y: 0.5 }, t: { x: 4.5, y: 0.5 },
  y: { x: 5.5, y: 0.5 }, u: { x: 6.5, y: 0.5 }, i: { x: 7.5, y: 0.5 }, o: { x: 8.5, y: 0.5 }, p: { x: 9.5, y: 0.5 },
  a: { x: 1.0, y: 1.5 }, s: { x: 2.0, y: 1.5 }, d: { x: 3.0, y: 1.5 }, f: { x: 4.0, y: 1.5 }, g: { x: 5.0, y: 1.5 },
  h: { x: 6.0, y: 1.5 }, j: { x: 7.0, y: 1.5 }, k: { x: 8.0, y: 1.5 }, l: { x: 9.0, y: 1.5 },
  z: { x: 2.0, y: 2.5 }, x: { x: 3.0, y: 2.5 }, c: { x: 4.0, y: 2.5 }, v: { x: 5.0, y: 2.5 },
  b: { x: 6.0, y: 2.5 }, n: { x: 7.0, y: 2.5 }, m: { x: 8.0, y: 2.5 },
};

const GLIDE_WORDS: string[] = [
  'the','be','to','of','and','in','that','have','it','for','not','on','with','he','as','you','do','at',
  'this','but','his','by','from','they','we','say','her','she','or','an','will','my','one','all','would',
  'there','their','what','so','up','out','if','about','who','get','which','go','me','when','make','can',
  'like','time','no','just','him','know','take','people','into','year','your','good','some','could','them',
  'see','other','than','then','now','look','only','come','its','over','think','also','back','after','use',
  'two','how','our','work','first','well','way','even','new','want','because','any','these','give','day',
  'most','us','is','are','was','were','been','being','has','had','did','does','doing','am','im','ive',
  'hello','hey','hi','morning','afternoon','evening','night','today','tomorrow','yesterday','tonight',
  'please','thank','thanks','sorry','welcome','okay','ok','yes','yeah','yep','nope','sure','fine','great',
  'awesome','nice','cool','amazing','perfect','done','ready','busy','free','wait','hold','soon','later',
  'home','house','door','doors','front','back','gate','garage','window','windows','room','kitchen','living',
  'bedroom','bathroom','hallway','upstairs','downstairs','outside','inside','driveway','porch','yard',
  'lock','locked','unlock','unlocked','open','opened','close','closed','shut','key','keys','code','pin',
  'alarm','alert','alerts','camera','cameras','video','photo','picture','image','audio','voice','sound',
  'call','calling','called','ring','ringing','answer','missed','message','messages','chat','chats','group',
  'send','sent','sending','reply','read','unread','typing','online','offline','status','battery','power',
  'light','lights','lamp','fan','switch','heater','cooling','water','gas','power','sensor','motion',
  'detected','person','someone','anyone','everyone','nobody','visitor','guest','package','delivery','mail',
  'courier','driver','arrived','arrive','arriving','coming','leave','leaving','left','going','went','gone',
  'stay','staying','safe','safety','secure','security','protect','warning','danger','emergency','help',
  'need','needs','needed','check','checked','checking','watch','watching','look','looking','heard','hear',
  'tell','told','ask','asked','send','share','shared','save','saved','delete','deleted','edit','edited',
  'remove','removed','add','added','create','created','update','updated','change','changed','reset',
  'settings','theme','themes','wallpaper','appearance','keyboard','clipboard','emoji','emojis','border',
  'borders','glide','sound','sounds','haptic','haptics','vibration','account','password','login','logout',
  'sign','device','devices','phone','mobile','tablet','laptop','computer','screen','app','network','wifi',
  'internet','connected','connecting','disconnected','failed','retry','refresh','sync','backup','data',
  'car','cars','truck','bike','walk','walking','drive','driving','work','office','school','store','shop',
  'market','dinner','lunch','breakfast','coffee','tea','food','eat','eating','drink','drinking','sleep',
  'sleeping','awake','wake','early','late','fast','quick','quickly','slow','slowly','loud','quiet',
  'bright','dark','light','white','black','red','blue','green','yellow','orange','purple','pink','gray',
  'big','small','large','tiny','short','long','high','low','near','far','left','right','top','bottom',
  'start','started','stop','stopped','keep','kept','put','bring','brought','find','found','lost','miss',
  'love','loved','hate','care','hope','wish','feel','felt','happy','sad','glad','mad','angry','tired',
  'sick','better','best','worse','worst','true','false','real','fake','wrong','right','maybe','always',
  'never','sometimes','often','usually','already','still','yet','again','once','twice','very','really',
  'quite','too','much','many','more','less','least','few','several','every','each','both','either',
  'neither','nothing','something','anything','everything','somewhere','anywhere','everywhere','nowhere',
  'brother','sister','mom','mother','dad','father','parents','family','friend','friends','team','user',
  'users','admin','owner','member','members','contact','contacts','name','number','email','link','links',
  'file','files','folder','document','report','log','logs','history','schedule','timer','minute','minutes',
  'hour','hours','second','seconds','week','weeks','month','months','always','forever','please','kindly',
  'test','testing','preview','confirm','cancel','approve','deny','accept','revoke','trust','trusted',
];

const UNIQUE_WORDS = Array.from(new Set(GLIDE_WORDS));

export interface GlidePoint {
  x: number; // in normalized QWERTY units (0..10, 0..3)
  y: number;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function resampleTrace(points: GlidePoint[], count = 24): GlidePoint[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: count }, () => points[0]);

  const segLens: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += dist(points[i - 1], points[i]);
    segLens.push(totalLen);
  }
  if (totalLen < 0.01) {
    return Array.from({ length: count }, () => points[0]);
  }

  const out: GlidePoint[] = [points[0]];
  let segIdx = 1;
  for (let k = 1; k < count - 1; k++) {
    const target = (k / (count - 1)) * totalLen;
    while (segIdx < segLens.length - 1 && segLens[segIdx] < target) {
      segIdx++;
    }
    const prevLen = segLens[segIdx - 1];
    const nextLen = segLens[segIdx];
    const span = Math.max(0.0001, nextLen - prevLen);
    const t = Math.max(0, Math.min(1, (target - prevLen) / span));
    const p0 = points[segIdx - 1];
    const p1 = points[segIdx];
    out.push({
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    });
  }
  out.push(points[points.length - 1]);
  return out;
}

function getWordCoords(word: string): GlidePoint[] {
  const coords: GlidePoint[] = [];
  for (const ch of word) {
    const c = QWERTY_KEY_COORDS[ch];
    if (c) coords.push(c);
  }
  return coords;
}

// Monotonic spatial alignment cost from trace samples to word letter coordinates
function scoreWordAgainstTrace(
  word: string,
  trace: GlidePoint[],
  hitSequence: string[]
): number {
  const wCoords = getWordCoords(word);
  if (wCoords.length < 2 || trace.length < 2) return Infinity;

  const startDist = dist(trace[0], wCoords[0]);
  const endDist = dist(trace[trace.length - 1], wCoords[wCoords.length - 1]);
  if (startDist > 1.35 || endDist > 1.35) return Infinity;

  // Monotonic alignment from each resampled trace point onto word letters (1..wCoords.length)
  // Plus ensuring each letter of word matches near its expected progressive trace index
  const T = trace.length;
  const W = wCoords.length;

  // DP: dp[i][j] = min cost aligning trace[0..i] to word[0..j]
  const dp: number[][] = Array.from({ length: T }, () => new Array(W).fill(Infinity));
  dp[0][0] = dist(trace[0], wCoords[0]);

  for (let i = 1; i < T; i++) {
    for (let j = 0; j < W; j++) {
      const d = dist(trace[i], wCoords[j]);
      let bestPrev = dp[i - 1][j];
      if (j > 0 && dp[i - 1][j - 1] < bestPrev) {
        bestPrev = dp[i - 1][j - 1];
      }
      dp[i][j] = bestPrev + d;
    }
  }

  const alignAvg = dp[T - 1][W - 1] / T;
  if (!Number.isFinite(alignAvg)) return Infinity;

  // Bonus if hitSequence shares letters in monotonic order
  let hitIdx = 0;
  let matchedLetters = 0;
  for (const ch of word) {
    while (hitIdx < hitSequence.length && hitSequence[hitIdx] !== ch) {
      hitIdx++;
    }
    if (hitIdx < hitSequence.length) {
      matchedLetters++;
      hitIdx++;
    }
  }
  const hitCoverage = matchedLetters / word.length;

  // Slight length tie-breaker against stray micro-words on long paths
  return alignAvg * 1.4 + startDist * 0.65 + endDist * 0.65 - hitCoverage * 0.35;
}

export function matchGlideWord(
  rawPoints: GlidePoint[],
  hitLetters: string[]
): string[] {
  if (rawPoints.length < 2) return [];
  const resampled = resampleTrace(rawPoints, 22);

  // Deduplicate consecutive hits
  const hitSeq: string[] = [];
  for (const ch of hitLetters) {
    if (hitSeq[hitSeq.length - 1] !== ch) {
      hitSeq.push(ch);
    }
  }

  const scored: { word: string; score: number }[] = [];
  for (const word of UNIQUE_WORDS) {
    const score = scoreWordAgainstTrace(word, resampled, hitSeq);
    if (Number.isFinite(score) && score < 2.2) {
      scored.push({ word, score });
    }
  }

  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, 3).map((s) => s.word);
}

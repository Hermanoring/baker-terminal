/* 剧情 2.0 美术包静态验收（v19.15）
 * 用法: node test/story2art.js   (exit 0 = ALL OK)
 * 覆盖: 15 张 webp 存在/尺寸/magic/体积、53 场景↔slots↔ART.files 双向完整、
 *       自由模式代码不引用 /assets/story2/、sw.js PRECACHE 含 15 张 CG。
 * 只读：不修改任何产品文件。
 */
'use strict';

var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var WEB = path.join(ROOT, 'web');
var ART_DIR = path.join(WEB, 'assets', 'story2', 'cg');
var OUT_DIR = path.join(ROOT, 'shot-ef', 'v1915');

var checks = 0, fails = 0;
var evidence = { generatedAt: new Date().toISOString(), items: [] };

function ok(name, cond, extra) {
  checks++;
  if (cond) {
    console.log('ok   ' + name + (extra ? '  [' + extra + ']' : ''));
  } else {
    fails++;
    console.log('FAIL ' + name + (extra ? '  [' + extra + ']' : ''));
  }
  evidence.items.push({ check: name, ok: !!cond, extra: extra == null ? '' : String(extra) });
}
function section(title) { console.log('\n--- ' + title + ' ---'); }
function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function readText(p) { return fs.readFileSync(p, 'utf8'); }
function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }

/* WebP 尺寸解析（VP8X / VP8 lossy / VP8L 三种都支持） */
function webpSize(buf) {
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  if (buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  var pos = 12;
  while (pos + 8 <= buf.length) {
    var fourcc = buf.toString('ascii', pos, pos + 4);
    var size = buf.readUInt32LE(pos + 4);
    if (fourcc === 'VP8X' && pos + 30 <= buf.length) {
      return { w: 1 + buf.readUIntLE(pos + 12, 3), h: 1 + buf.readUIntLE(pos + 15, 3), kind: 'VP8X' };
    }
    if (fourcc === 'VP8 ' && pos + 30 <= buf.length) {
      if (buf[pos + 11] === 0x9d && buf[pos + 12] === 0x01 && buf[pos + 13] === 0x2a) {
        return { w: buf.readUInt16LE(pos + 14) & 0x3fff, h: buf.readUInt16LE(pos + 16) & 0x3fff, kind: 'VP8' };
      }
    }
    if (fourcc === 'VP8L' && pos + 25 <= buf.length) {
      var b = buf.readUInt32LE(pos + 9);
      return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, kind: 'VP8L' };
    }
    pos += 8 + size + (size & 1);
  }
  return null;
}

/* ── 载入数据（与浏览器同一份文件，window 桩） ── */
global.window = global;
require(path.join(WEB, 'data-story2-art.js'));
require(path.join(WEB, 'data-story2.js'));
var ART = global.BakerStory2Art;
var DATA = global.BAKER_STORY2;

var files = ART && ART.files ? ART.files : {};
var slots = ART && ART.slots ? ART.slots : {};
var fileKeys = Object.keys(files);
var slotKeys = Object.keys(slots);

/* ═══ 1. 资源文件本体 ═══ */
section('1. 资源文件（web/assets/story2/cg）');
ok('ART.files 恰好 15 条', fileKeys.length === 15, 'n=' + fileKeys.length);
ok('15 个 key 与 act{1..5}-{open,turn,close} 完全一致',
  ['open', 'turn', 'close'].every(function (k) {
    return [1, 2, 3, 4, 5].every(function (a) { return fileKeys.indexOf('act' + a + '-' + k) >= 0; });
  }));
ok('manifest.json 存在且可解析', fs.existsSync(path.join(ART_DIR, 'manifest.json')));
var manifest = readJson(path.join(ART_DIR, 'manifest.json'));
ok('manifest 是 15 条数组', Array.isArray(manifest) && manifest.length === 15, 'n=' + (manifest && manifest.length));

var totalBytes = 0, maxOne = 0, dimsOk = 0, magicOk = 0, existsOk = 0;
var fileRows = [];
fileKeys.sort().forEach(function (key) {
  var rel = files[key];
  var p = path.join(WEB, rel);
  var exists = fs.existsSync(p);
  existsOk += exists ? 1 : 0;
  var bytes = exists ? fs.statSync(p).size : 0;
  totalBytes += bytes;
  if (bytes > maxOne) maxOne = bytes;
  var dim = null;
  if (exists) {
    var buf = fs.readFileSync(p);
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') magicOk++;
    dim = webpSize(buf);
    if (dim && dim.w === 1600 && dim.h === 900) dimsOk++;
  }
  fileRows.push({ art: key, path: rel, bytes: bytes, w: dim ? dim.w : 0, h: dim ? dim.h : 0, codec: dim ? dim.kind : '' });
  ok('文件在盘 · ' + key, exists, rel + ' ' + bytes + ' B');
});
ok('15 个文件路径全部以 assets/story2/cg/ 开头且 .webp 结尾',
  fileKeys.every(function (k) { return /^assets\/story2\/cg\/[a-z0-9-]+\.webp$/.test(files[k]); }));
ok('磁盘实际 15 个 .webp 文件（目录内无多余/缺失）',
  fs.readdirSync(ART_DIR).filter(function (n) { return /\.webp$/i.test(n); }).length === 15,
  'webp=' + fs.readdirSync(ART_DIR).filter(function (n) { return /\.webp$/i.test(n); }).length);
ok('文件存在 15/15', existsOk === 15, existsOk + '/15');
ok('RIFF+WEBP magic 15/15', magicOk === 15, magicOk + '/15');
ok('尺寸 1600x900 15/15', dimsOk === 15, dimsOk + '/15');
ok('单张 ≤ 220 KB', maxOne <= 220 * 1024, 'max=' + maxOne + ' B (' + (maxOne / 1024).toFixed(1) + ' KB)');
ok('合计 ≤ 3072 KB', totalBytes <= 3072 * 1024, 'total=' + totalBytes + ' B (' + (totalBytes / 1024).toFixed(1) + ' KB)');
ok('manifest 每条 art/file/w/h 与 ART.files 一致',
  manifest.every(function (m) {
    return files[m.art] === 'assets/story2/cg/' + m.file && m.w === 1600 && m.h === 900;
  }));
ok('manifest file 集合 == ART.files 文件名集合',
  manifest.map(function (m) { return m.file; }).sort().join(',') === fileKeys.map(function (k) { return k + '.webp'; }).sort().join(','));
ok('manifest 15 个 art 唯一', new Set(manifest.map(function (m) { return m.art; })).size === 15);

/* ═══ 2. 场景 ↔ 槽位 ↔ 文件 双向完整 ═══ */
section('2. 53 场景 ↔ slots ↔ files');
var scenes = DATA && DATA.scenes ? DATA.scenes : [];
var sceneIds = scenes.map(function (s) { return s.id; });
ok('剧情数据 scenes == 53', scenes.length === 53, 'n=' + scenes.length);
ok('slots == 53 条', slotKeys.length === 53, 'n=' + slotKeys.length);
var missingSlot = sceneIds.filter(function (id) { return !slots[id]; });
var orphanSlot = slotKeys.filter(function (id) { return sceneIds.indexOf(id) < 0; });
ok('每个场景都有 slot', missingSlot.length === 0, missingSlot.join(',') || 'missing=0');
ok('没有孤儿 slot（slot 键都在 scenes）', orphanSlot.length === 0, orphanSlot.join(',') || 'orphan=0');
var badArt = slotKeys.filter(function (id) { return !files[slots[id].art]; });
ok('每个 slot.art 都命中 ART.files', badArt.length === 0, badArt.map(function (id) { return id + '→' + slots[id].art; }).join(',') || 'bad=0');
var usedArts = new Set(slotKeys.map(function (id) { return slots[id].art; }));
ok('15 张 CG 全部被场景引用', usedArts.size === 15, 'used=' + usedArts.size);
ok('每个 slot 有 subject/shot/motion 文本', slotKeys.every(function (id) {
  var s = slots[id];
  return typeof s.subject === 'string' && s.subject.length > 0 &&
    typeof s.shot === 'string' && s.shot.length > 0 &&
    typeof s.motion === 'string' && s.motion.length > 0;
}));
ok('场景 id 格式 aN-NN（53/53）', sceneIds.every(function (id) { return /^a[1-5]-\d\d$/.test(id); }));
var acts = {};
slotKeys.forEach(function (id) { acts[id.slice(0, 2)] = (acts[id.slice(0, 2)] || 0) + 1; });
ok('槽位覆盖 5 幕', Object.keys(acts).length === 5, JSON.stringify(acts));

/* ═══ 3. 自由/无限模式隔离（静态） ═══ */
section('3. 自由模式代码不引用美术资源');
var STORY_FILES = ['engine-story2.js', 'data-story2.js', 'data-story2-art.js', 'ui-story2.js', 'story2-bridge.js', 'sw.js'];
var webJs = fs.readdirSync(WEB).filter(function (n) { return /\.js$/.test(n); });
var freeJs = webJs.filter(function (n) { return STORY_FILES.indexOf(n) < 0; });
var offenders = [];
freeJs.concat(fs.readdirSync(WEB).filter(function (n) { return /\.html$/.test(n); })).forEach(function (n) {
  var t = readText(path.join(WEB, n));
  if (t.indexOf('assets/story2') >= 0) offenders.push(n);
});
ok('自由模式 JS/HTML 不引用 assets/story2/（' + (freeJs.length + fs.readdirSync(WEB).filter(function (n) { return /\.html$/.test(n); }).length) + ' 个文件扫描）',
  offenders.length === 0, offenders.join(',') || 'clean');
ok('ui-story2.js 仅在 ?story2=1 时启动（早退守卫）',
  /QS\.get\('story2'\)\s*!==\s*'1'\)\s*return/.test(readText(path.join(WEB, 'ui-story2.js'))));
ok('自由模式入口 app.html 不含 story2 美术 <img>/url()',
  !/assets\/story2/.test(readText(path.join(WEB, 'app.html'))));
/* v19.18 复验：unlock.js 是「剧情专用」脚本（app.html 仅在 ?story2=1 时动态注入，见 web/app.html:283-292，
   自身 :62 也有 ?story2=1 守卫），它按设计要读 window.BakerStory2 才能拿到解锁列表 —— 放行，但另立断言
   证明它不会被自由模式加载。 */
var STORY_ONLY_FREE = ['unlock.js'];
var storyLeak = freeJs.filter(function (n) { return STORY_ONLY_FREE.indexOf(n) < 0; })
  .filter(function (n) { return /BAKER_STORY2|BakerStory2Art/.test(readText(path.join(WEB, n))); });
ok('story2 数据/UI 不在自由模式专属脚本里（unlock.js 例外：剧情专用，按设计读 BakerStory2）',
  storyLeak.length === 0, storyLeak.join(',') || 'clean');
var appHtmlSrc = readText(path.join(WEB, 'app.html'));
var idxHtmlSrc = readText(path.join(WEB, 'index.html'));
var stHtmlSrc = readText(path.join(WEB, 'story.html'));
ok('unlock.js 只在剧情会话动态注入（app.html 条件加载；index/story 不引用；自身有 story2 守卫）',
  /unlock\.js/.test(appHtmlSrc) && /get\('story2'\)\s*===\s*'1'/.test(appHtmlSrc) &&
  !/unlock\.js/.test(idxHtmlSrc) && !/unlock\.js/.test(stHtmlSrc) &&
  /get\('story2'\)\s*===\s*'1'/.test(readText(path.join(WEB, 'unlock.js'))));

/* ═══ 4. Service Worker PRECACHE ═══ */
section('4. sw.js PRECACHE 15 张 CG');
var sw = readText(path.join(WEB, 'sw.js'));
var pre = (sw.match(/(?:var|let|const)\s+PRECACHE\s*=\s*\[([\s\S]*?)\];/) || [])[1] || '';
var preList = (pre.match(/'[^']+'/g) || []).map(function (s) { return s.slice(1, -1); });
ok('PRECACHE 数组存在', !!pre);
ok('PRECACHE 含 15 条 CG', preList.filter(function (p) { return p.indexOf('./assets/story2/cg/') === 0; }).length === 15,
  'n=' + preList.filter(function (p) { return p.indexOf('./assets/story2/cg/') === 0; }).length);
ok('PRECACHE 15 条与 ART.files 一一对应', fileKeys.every(function (k) {
  return preList.indexOf('./' + files[k]) >= 0;
}));
ok('PRECACHE 无重复项', new Set(preList).size === preList.length);
ok('/assets/story2/ 运行时缓存分支存在', /indexOf\('\/assets\/story2\/'\)/.test(sw));

/* ═══ 汇总 ═══ */
section('汇总');
console.log('资源总字节: ' + totalBytes + ' B = ' + (totalBytes / 1024).toFixed(1) + ' KB (单张 max ' + maxOne + ' B)');
console.log('文件:');
fileRows.forEach(function (r) {
  console.log('  ' + pad(r.bytes, 7) + ' B  ' + r.w + 'x' + r.h + ' ' + r.codec + '  ' + r.art);
});
evidence.totalBytes = totalBytes;
evidence.totalKB = +(totalBytes / 1024).toFixed(1);
evidence.files = fileRows;
evidence.scenes = scenes.length;
evidence.checks = checks;
evidence.fails = fails;

try {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'art-static-report.json'), JSON.stringify(evidence, null, 2), 'utf8');
  console.log('证据: shot-ef/v1915/art-static-report.json');
} catch (e) {
  console.log('WARN 证据写入失败: ' + e.message);
}

console.log(fails === 0 ? '\nALL OK (' + checks + ' checks)' : '\nFAILED (' + fails + '/' + checks + ')');
process.exit(fails === 0 ? 0 : 1);

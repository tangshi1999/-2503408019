/* Week 15 实测：对 05-实施成果/ 里的修改版源码跑真函数。
   不连云端、不写线上仓库；结果写入 preview/verify-w15-result.js 供演示页展示。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const IMPL = path.join(ROOT, '05-实施成果');
const OUT = path.join(ROOT, 'preview', 'verify-w15-result.js');
const result = { checks: [], details: {}, timestamp: new Date().toLocaleString('zh-CN') };

function check(name, ok, detail) {
  result.checks.push({ name: name, ok: !!ok, detail: String(detail == null ? '' : detail) });
}
function eq(actual, expected) { return JSON.stringify(actual) === JSON.stringify(expected); }

/* ---- 1. 语法检查 ---- */
['classflow.js', 'classflow-cloud.js'].forEach(function (f) {
  const r = spawnSync(process.execPath, ['--check', path.join(IMPL, f)], { encoding: 'utf8' });
  check('node --check 05-实施成果/' + f, r.status === 0,
    (r.stderr || r.stdout || '').trim() || 'exit 0');
});

/* ---- 2. DOM stub ---- */
function loadSandbox(file) {
  const store = {};
  const noop = function () {};
  function el() {
    return {
      style: {}, classList: { add: noop, remove: noop, toggle: noop },
      setAttribute: noop, addEventListener: noop, appendChild: noop, removeChild: noop,
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      innerHTML: '', textContent: '', hidden: true, value: '', click: noop
    };
  }
  const doc = {
    addEventListener: noop, createElement: el, getElementById: function () { return null; },
    querySelector: function () { return null; }, querySelectorAll: function () { return []; },
    body: el(), head: el(), documentElement: el(), activeElement: null
  };
  const sandbox = {
    window: { location: { pathname: '/index.html' }, addEventListener: noop,
      TextEncoder: TextEncoder, btoa: btoa, atob: atob,
      setTimeout: setTimeout, clearTimeout: clearTimeout,
      setInterval: setInterval, clearInterval: clearInterval },
    document: doc, console: console,
    localStorage: { getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval,
    Date: Date, Math: Math, JSON: JSON, Promise: Promise, Error: Error,
    String: String, Number: Number, Array: Array, Object: Object,
    RegExp: RegExp, parseInt: parseInt, parseFloat: parseFloat, isNaN: isNaN,
    Blob: function () {}, URL: { createObjectURL: () => '', revokeObjectURL: noop }
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = doc;
  vm.runInNewContext(fs.readFileSync(path.join(IMPL, file), 'utf8'), sandbox, { filename: file });
  return sandbox;
}

let CF, CC;
try { CF = loadSandbox('classflow.js').window.ClassFlow; }
catch (e) { check('加载修改版 classflow.js', false, e.message); }
try { CC = loadSandbox('classflow-cloud.js').window.ClassFlowCloud; }
catch (e) { check('加载修改版 classflow-cloud.js', false, e.message); }

/* ---- 3. A1 名单校验 ---- */
if (CF) {
  const sample = [
    '序号,学号,姓名,专业',
    '1,2503408019,夏薇,信息资源管理',
    '2,2503408019,夏薇,信息资源管理',
    '3,abc123,测试,图书情报',
    '4,2503408020,张三,',
    '5,12345678,李四,图书馆学'
  ].join('\n');
  const parsed = CF.parseText(sample);
  const check1 = CF.validateRosterRows(parsed, CF.guessMapping(parsed));
  result.details.A1 = { parsedHeader: parsed.header, summary: check1.summary,
    invalid: check1.invalid.map(r => ({ line: r.line, reason: r.problems.join('；') })),
    majorFilledRows: check1.checked.filter(r => r.major === '未填写').map(r => r.line) };
  check('A1 汇总 成功3/跳过2（重复1、格式非法1）',
    eq([check1.summary.total, check1.summary.success, check1.summary.skipped,
        check1.summary.duplicate, check1.summary.formatBad], [5, 3, 2, 1, 1]),
    JSON.stringify(check1.summary));
  check('A1 行号提示：重复在第2行、非法在第3行',
    eq(check1.invalid.map(r => r.line), [2, 3]),
    check1.invalid.map(r => r.line + ':' + r.problems.join('；')).join(' | '));
  check('A1 专业缺省填「未填写」', check1.summary.majorFilled === 1 &&
    check1.checked.some(r => r.line === 4 && r.major === '未填写'), 'majorFilled=' + check1.summary.majorFilled);

  const overridden = CF.applyOverrides(check1, { 2: true }); // 第3行 index=2 手动放行
  check('A1 手动放行后 成功4/跳过1',
    eq([overridden.summary.success, overridden.summary.skipped, overridden.summary.override], [4, 1, 1]),
    JSON.stringify(overridden.summary));

  // 正常数据不误判
  const clean = CF.parseText('学号,姓名,专业\n12345678,甲,图书馆学\n87654321,乙,档案学');
  const cleanCheck = CF.validateRosterRows(clean, CF.guessMapping(clean));
  check('A1 正常数据不误判', cleanCheck.summary.skipped === 0, JSON.stringify(cleanCheck.summary));
}

/* ---- 4. A4 统计增强 ---- */
if (CF) {
  const answers = [{ choice: 0 }, { choice: 1 }, { choice: 1 }, { choice: 2 }, { choice: 9 }];
  const agg = CF.aggregateAnswers(answers);
  const csv = CF.statsCsvText('Q7', agg, 1);
  result.details.A4 = { counts: agg.counts, ratios: agg.ratios, total: agg.total,
    other: agg.other, correctRate: agg.counts[1] / agg.total, csvHead: csv.slice(0, 120) };
  check('A4 数字 choice 聚合 A1/B2/C1 + 无效1',
    eq(agg.counts, [1, 2, 1, 0]) && agg.total === 5 && agg.other === 1,
    JSON.stringify(agg));
  check('A4 正确率 = 2/5 = 40.0%',
    (agg.counts[1] / agg.total * 100).toFixed(1) === '40.0', String(agg.counts[1] / agg.total));
  check('A4 CSV 含 BOM + 五列 + 正确率',
    csv.charCodeAt(0) === 0xFEFF && csv.indexOf('题号,选项,人数,占比,正确率') > -1 &&
    csv.indexOf('40.0%') > -1, JSON.stringify(csv.split('\r\n')[2]));
  const empty = CF.aggregateAnswers([]);
  const emptyCsv = CF.statsCsvText('Q8', empty, -1);
  check('A4 空状态不报错、CSV 只有表头',
    empty.total === 0 && eq(empty.counts, [0, 0, 0, 0]) &&
    emptyCsv.split('\r\n').length === 1, JSON.stringify(empty));
  const letters = CF.aggregateAnswers([{ option: 'A' }, { option: 'C' }]);
  check('A4 兼容字母选项', eq(letters.counts, [1, 0, 1, 0]), JSON.stringify(letters.counts));
}

/* ---- 5. v1.0 回归 ---- */
if (CF) {
  const cases = [
    ['粘贴CSV', '学号,姓名,专业\n12345678,甲,图书馆学'],
    ['制表符', '学号\t姓名\t专业\n12345678\t甲\t图书馆学'],
    ['中文逗号', '学号，姓名，专业\n12345678，甲，图书馆学'],
    ['JSON', JSON.stringify([{ 学号: '12345678', 姓名: '甲', 专业: '图书馆学' }])]
  ];
  const okAll = cases.every(function (c) {
    try { const p = CF.parseText(c[1]); return p.rows.length === 1 && CF.guessMapping(p).学号 !== undefined; }
    catch (e) { return false; }
  });
  check('回归：四种导入格式仍可解析', okAll, cases.map(c => c[0]).join('/'));
  const rj = JSON.parse(CF.rosterJson());
  check('回归：选课名单.json 结构不变',
    rj.课程 === '信息系统分析与设计' && Array.isArray(rj.学生), Object.keys(rj).join('/'));
}

/* ---- 4. 云端接口 ---- */
if (CC) {
  const methods = ['sendDanmaku','fetchDanmaku','hideDanmaku','publishQuestion','fetchQuestions',
    'withdrawQuestion','submitAnswer','fetchAnswers'];
  check('云端 8 方法仍全部导出', methods.every(k => typeof CC[k] === 'function'),
    methods.filter(k => typeof CC[k] === 'function').length + '/8');
  const src = fs.readFileSync(path.join(IMPL, 'classflow-cloud.js'), 'utf8');
  check('fetchQuestions 补选 answer_index',
    /select\("id, room, stem, options, answer_index, published, created_at"\)/.test(src),
    '教师端可据此算正确率');
  const fq = src.slice(src.indexOf('function fetchQuestions'), src.indexOf('function withdrawQuestion'));
  check('云端其余查询条件未改动',
    fq.indexOf('.eq("published", true)') > -1 && fq.indexOf('.gt("id", n)') > -1,
    'published / id 游标条件保留');
}

result.passed = result.checks.filter(c => c.ok).length;
result.total = result.checks.length;
fs.writeFileSync(OUT,
  '/* generated by verify/verify-w15.js — do not edit by hand */\n' +
  'window.VERIFY_W15 = ' + JSON.stringify(result, null, 2) + ';\n', 'utf8');
console.log(result.checks.map(c => (c.ok ? 'PASS  ' : 'FAIL  ') + c.name + ' — ' + c.detail).join('\n'));
console.log('\n' + result.passed + '/' + result.total + ' checks passed');
console.log('wrote ' + OUT);
if (result.passed !== result.total) process.exitCode = 1;

/* 对教师发放的两个源文件做真实验证，结果写入 preview/verify-result.js。
   1) node --check 语法检查
   2) 用轻量 DOM stub 加载 classflow.js，调用真实 parseText 观察当前行为
   3) 加载 classflow-cloud.js，调用真实 checkTeacherCode 取证明文口令
   本次验证不连接云端，不写线上生产数据。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'preview', 'source');
const OUT = path.join(ROOT, 'preview', 'verify-result.js');
const result = { checks: [], evidence: {}, timestamp: new Date().toLocaleString('zh-CN') };

function addCheck(name, ok, detail) {
  result.checks.push({ name, ok: !!ok, detail: String(detail || '') });
}

/* ---- 1. syntax ---- */
['classflow.js', 'classflow-cloud.js'].forEach(f => {
  const r = spawnSync(process.execPath, ['--check', path.join(SRC, f)], { encoding: 'utf8' });
  addCheck('node --check ' + f, r.status === 0, (r.stderr || r.stdout || '').trim() || 'exit 0');
});

/* ---- shared stub ---- */
function makeSandbox() {
  const store = {};
  const noop = function () {};
  const el = function () {
    return {
      style: {}, classList: { add: noop, remove: noop, toggle: noop },
      setAttribute: noop, addEventListener: noop, appendChild: noop,
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      innerHTML: '', textContent: '', hidden: true, value: ''
    };
  };
  const doc = {
    addEventListener: noop, createElement: el, getElementById: function () { return null; },
    querySelector: function () { return null; }, querySelectorAll: function () { return []; },
    body: el(), head: el(), documentElement: el()
  };
  const win = {
    location: { pathname: '/index.html' },
    TextEncoder: TextEncoder, btoa: btoa, atob: atob,
    addEventListener: noop, setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval
  };
  const sandbox = {
    window: win, document: doc, console: console,
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    sessionStorage: {
      getItem: () => null, setItem: noop, removeItem: noop
    },
    setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval,
    Date: Date, Math: Math, JSON: JSON, Promise: Promise,
    Error: Error, String: String, Number: Number, Array: Array, Object: Object,
    RegExp: RegExp, parseInt: parseInt, parseFloat: parseFloat, isNaN: isNaN,
    Blob: function () {}, URL: { createObjectURL: () => '', revokeObjectURL: noop }
  };
  sandbox.window = Object.assign(win, { window: win, document: doc });
  sandbox.globalThis = sandbox;
  return sandbox;
}

function load(file) {
  const sandbox = makeSandbox();
  const code = fs.readFileSync(path.join(SRC, file), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: file });
  return sandbox;
}

/* ---- 2. roster parsing evidence (P1) ---- */
try {
  const s = load('classflow.js');
  if (!s.window.ClassFlow || typeof s.window.ClassFlow.parseText !== 'function') {
    throw new Error('window.ClassFlow.parseText 未导出');
  }
  const sample = [
    '序号,学号,姓名,专业',
    '1,2503408019,夏薇,信息资源管理',
    '2,2503408019,夏薇,信息资源管理',
    '3,abc123,测试,图书情报',
    '4,2503408020,张三,'
  ].join('\n');
  const parsed = s.window.ClassFlow.parseText(sample);
  result.evidence.parseText = {
    header: parsed.header,
    rowCount: parsed.rows.length,
    rows: parsed.rows
  };
  const dupCount = parsed.rows.filter(r => r[1] === '2503408019').length;
  addCheck('parseText 读出含重复学号的 4 行（原样、无校验）',
    parsed.rows.length === 4 && dupCount === 2,
    'rows=' + parsed.rows.length + ', 重复学号出现=' + dupCount + ' 次');

  const json = JSON.parse(s.window.ClassFlow.rosterJson());
  addCheck('rosterJson 导出 选课名单.json 结构', Array.isArray(json.学生), '顶层字段: ' + Object.keys(json).join('/'));
} catch (e) {
  addCheck('classflow.js 加载/调用', false, e.message);
}

/* ---- 3. teacher code evidence (P3) ---- */
try {
  const s = load('classflow-cloud.js');
  const api = s.window.ClassFlowCloud;
  if (!api || typeof api.checkTeacherCode !== 'function') throw new Error('checkTeacherCode 未导出');
  const hit = api.checkTeacherCode('isad-teacher-2026');
  const miss = api.checkTeacherCode('wrong-code');
  result.evidence.teacherCode = {
    codeInSource: /teacherCode\s*:\s*"isad-teacher-2026"/.test(fs.readFileSync(path.join(SRC, 'classflow-cloud.js'), 'utf8')),
    acceptsPlaintext: hit, rejectsWrong: !miss,
    methodsExported: Object.keys(api).sort()
  };
  addCheck('checkTeacherCode 明文比对行为取证', hit === true && miss === false,
    '正确明文 -> ' + hit + '；错误口令 -> ' + miss);
  addCheck('8 个云端方法均已导出',
    ['sendDanmaku','fetchDanmaku','hideDanmaku','publishQuestion','fetchQuestions',
     'withdrawQuestion','submitAnswer','fetchAnswers'].every(k => typeof api[k] === 'function'),
    Object.keys(api).length + ' 个导出成员');
} catch (e) {
  addCheck('classflow-cloud.js 加载/调用', false, e.message);
}

result.passed = result.checks.filter(c => c.ok).length;
result.total = result.checks.length;
fs.writeFileSync(OUT,
  '/* generated by verify/verify.js — do not edit by hand */\n' +
  'window.VERIFY_RESULT = ' + JSON.stringify(result, null, 2) + ';\n', 'utf8');
console.log(result.checks.map(c => (c.ok ? 'PASS  ' : 'FAIL  ') + c.name + ' — ' + c.detail).join('\n'));
console.log('\n' + result.passed + '/' + result.total + ' checks passed');
console.log('wrote ' + OUT);
if (result.passed !== result.total) process.exitCode = 1;

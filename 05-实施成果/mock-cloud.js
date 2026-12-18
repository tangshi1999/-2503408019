/* ===========================================================
   ClassFlow Cloud · 本地 mock（仅演示）
   用途：让修改后的 classflow.js 在离线环境跑通 A1/A4 流程。
   边界：数据只存在当前页面内存，不连云端、不写线上生产数据。
        身份校验用哈希占位，不是真实鉴权；真实鉴权方案见 04-详细设计 4.5.2。
   =========================================================== */
(function () {
  'use strict';

  var CFG = { defaultRoom: 'ISAD', pollMs: 2000, config: { defaultRoom: 'ISAD' } };
  var state = {
    identity: null,
    danmaku: [], questions: [], answers: [],
    seq: { d: 1, q: 1, a: 1 }
  };
  var DEMO_TEACHER_HASH = 'w5x8';  // 只是占位，不对应任何真实口令

  function hash(s) {
    var h = 5381, str = String(s || '');
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) & 0x7fffffff;
    return h.toString(36).slice(0, 4);
  }
  function trim(v) { return String(v == null ? '' : v).trim(); }
  function roomOf() { return (state.identity && state.identity.room) || CFG.defaultRoom; }
  function teacher() { return state.identity && state.identity.role === 'teacher'; }
  function reject(msg) { return Promise.reject(new Error(msg)); }
  function ok(rows) { return Promise.resolve(rows); }
  function now() { return new Date().toISOString(); }

  function setIdentity(role, room, nickname) {
    state.identity = { role: role, room: trim(room) || CFG.defaultRoom, nickname: trim(nickname) || '同学' };
    return state.identity;
  }
  function clearIdentity() { state.identity = null; }

  function sendDanmaku(text) {
    if (!state.identity) return reject('请先进入课堂');
    var content = trim(text).slice(0, 200);
    if (!content) return reject('弹幕内容不能为空');
    var row = { id: state.seq.d++, room: roomOf(), content: content,
      nickname: state.identity.nickname, visible: true, created_at: now() };
    state.danmaku.push(row);
    return ok([row]);
  }
  function fetchDanmaku(sinceId, limit) {
    var n = parseInt(sinceId, 10) || 0;
    var cap = Math.min(parseInt(limit, 10) || 50, 100);
    return ok(state.danmaku.filter(function (r) {
      return r.room === roomOf() && r.id > n;
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, cap));
  }
  function hideDanmaku(id) {
    if (!teacher()) return reject('仅教师可隐藏弹幕');
    var row = state.danmaku.filter(function (r) { return String(r.id) === String(id); })[0];
    if (row) row.visible = false;
    return ok(row ? [{ id: row.id, visible: row.visible }] : []);
  }

  function publishQuestion(q) {
    if (!teacher()) return reject('仅教师可发布题目');
    var stem = trim(q.stem).slice(0, 500);
    if (!stem) return reject('题干不能为空');
    var row = {
      id: state.seq.q++, room: roomOf(), stem: stem,
      options: JSON.stringify((q.options || []).map(function (o) { return trim(o).slice(0, 120); }).filter(Boolean)),
      answer_index: parseInt(q.answer_index, 10) >= 0 ? parseInt(q.answer_index, 10) : 0,
      explanation: trim(q.explanation || '').slice(0, 500),
      published: true, updated_at: now(), created_at: now()
    };
    state.questions.push(row);
    return ok([row]);
  }
  function fetchQuestions(sinceId) {
    var n = parseInt(sinceId, 10) || 0;
    return ok(state.questions.filter(function (r) {
      return r.room === roomOf() && r.published && r.id > n;
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, 100));
  }
  function withdrawQuestion(id) {
    if (!teacher()) return reject('仅教师可撤回题目');
    var row = state.questions.filter(function (r) { return String(r.id) === String(id); })[0];
    if (row) { row.published = false; row.updated_at = now(); }
    return ok(row ? [{ id: row.id, published: row.published }] : []);
  }

  function submitAnswer(questionId, choice) {
    if (!state.identity) return reject('请先进入课堂');
    var qid = parseInt(questionId, 10), idx = parseInt(choice, 10);
    if (!qid || idx < 0) return reject('作答无效');
    var row = { id: state.seq.a++, question_id: qid, room: roomOf(),
      display_name: state.identity.nickname, choice: idx, created_at: now() };
    state.answers.push(row);
    return ok([row]);
  }
  function fetchAnswers(questionId) {
    return ok(state.answers.filter(function (r) {
      return r.room === roomOf() && String(r.question_id) === String(questionId);
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, 500));
  }

  function checkTeacherCode(code) { return hash(code) === DEMO_TEACHER_HASH; }
  function poll(task, ms) {
    var stopped = false;
    var timer = setInterval(function () { Promise.resolve().then(task).catch(function () {}); }, ms || CFG.pollMs);
    return function () { stopped = true; clearInterval(timer); };
  }

  window.ClassFlowCloud = {
    config: CFG,
    ready: function () { return Promise.resolve(true); },
    getIdentity: function () { return state.identity; },
    setIdentity: setIdentity,
    clearIdentity: clearIdentity,
    checkTeacherCode: checkTeacherCode,
    sendDanmaku: sendDanmaku,
    fetchDanmaku: fetchDanmaku,
    hideDanmaku: hideDanmaku,
    publishQuestion: publishQuestion,
    fetchQuestions: fetchQuestions,
    withdrawQuestion: withdrawQuestion,
    submitAnswer: submitAnswer,
    fetchAnswers: fetchAnswers,
    poll: poll,
    /* 演示辅助：查看 mock 内部状态 */
    debugState: function () { return state; }
  };
})();

/* 从教师发放的原始源码生成 Week 15 实施版。
   做法：保留原文件全部逻辑，只在标注的接线点插入 A1/A4 代码。
   任何替换失败会直接报错，避免静默产出半成品。 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'preview', 'source');
const OUT = path.join(ROOT, '05-实施成果');
fs.mkdirSync(OUT, { recursive: true });

function patch(name, source, pairs) {
  let text = source;
  pairs.forEach(function (p, i) {
    const hits = text.split(p[0]).length - 1;
    if (hits !== 1) throw new Error(name + ' 替换#' + (i + 1) + ' 命中 ' + hits + ' 次，应为 1 次');
    text = text.replace(p[0], p[1]);
  });
  return text;
}

/* ===================== classflow.js ===================== */
let cf = fs.readFileSync(path.join(SRC, 'classflow.js'), 'utf8');

cf = patch('classflow.js', cf, [
  // 1. state 增加缓存字段
  [
`    live: {dmStop:null, qStop:null, lastDm:0, lastQ:0, currentQ:0, dmList:[]}
  };`,
`    live: {dmStop:null, qStop:null, lastDm:0, lastQ:0, currentQ:0, dmList:[], qAnswers:{}},
    rosterCheck: null,          /* Week15 A1：预览阶段的校验结果 */
    statsCsv: ""                /* Week15 A4：最近一次生成的统计 CSV */
  };`
  ],

  // 2. 接入点 A：A1 校验层（放在解析函数之后，不改四种输入分支）
  [
`  /* ---------------- 存取与 JSON ---------------- */`,
`  /* ============ Week 15 · A1 名单校验层 ============
     只挂在解析之后，parseRosterText() 的五种输入路径原样保留。
     规则对应 FR-01~FR-06，见 04-详细设计.md 4.2 */
  var ID_RE = /^[0-9]{8,12}$/;
  function validateRosterRows(parsed, mapping){
    var seen = {}, out = [];
    var summary = {total:0, success:0, skipped:0, formatBad:0, duplicate:0, majorFilled:0, override:0};
    var rows = (parsed && parsed.rows) || [];
    var g = mapping || guessMapping(parsed || {header:[], rows:[]});
    summary.total = rows.length;
    rows.forEach(function(row, i){
      var sid   = g.学号 !== undefined ? trim(row[g.学号]) : "";
      var name  = g.姓名 !== undefined ? trim(row[g.姓名]) : "";
      var major = g.专业 !== undefined ? trim(row[g.专业]) : "";
      var problems = [];
      if(sid && !ID_RE.test(sid)) problems.push("学号格式非法（需 8–12 位数字）");
      if(sid && seen[sid]) problems.push("学号重复");
      if(sid) seen[sid] = true;
      if(!major){ major = "未填写"; summary.majorFilled++; }
      if(problems.length){
        summary.skipped++;
        if(problems[0].indexOf("格式") > -1) summary.formatBad++; else summary.duplicate++;
      }else summary.success++;
      out.push({
        rowIndex: i, line: i + 1, row: row,
        id: sid, name: name || "（未填）", major: major, problems: problems
      });
    });
    return {
      checked: out,
      valid: out.filter(function(r){ return !r.problems.length; }),
      invalid: out.filter(function(r){ return r.problems.length; }),
      summary: summary
    };
  }
  function applyOverrides(check, overrides){
    overrides = overrides || {};
    var valid = [], invalid = [];
    check.checked.forEach(function(r){
      if(r.problems.length && overrides[r.rowIndex]){
        r.overridden = true;
        valid.push(r);
      }else if(r.problems.length) invalid.push(r);
      else valid.push(r);
    });
    var s = check.summary;
    return {
      checked: check.checked, valid: valid, invalid: invalid,
      summary: {
        total: s.total, success: valid.length, skipped: invalid.length,
        formatBad: s.formatBad, duplicate: s.duplicate,
        majorFilled: s.majorFilled, override: valid.length - s.success
      }
    };
  }
  function maskId(id){
    var s = String(id || "");
    return s.length > 4 ? "****" + s.slice(-4) : s;
  }

  /* ---------------- 存取与 JSON ---------------- */`
  ],

  // 3. 通用文本下载（CSV 导出用），放在 downloadJson 之前
  [
`  function downloadJson(text){`,
`  function downloadText(filename, text, mime){
    try {
      var blob = new Blob([text], {type: (mime || "text/plain") + ";charset=utf-8"});
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch(e){ toast("导出失败：" + e.message, "warn"); return false; }
  }
  function downloadJson(text){`
  ],

  // 4. renderPreview：加校验汇总、高亮、手动放行按钮
  [
`  function renderPreview(parsed){
    var box = byId("cfPreview");
    if(!box) return;
    var guess = guessMapping(parsed);
    var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
    var selects = parsed.header.map(function(h, i){
      return '<select data-col="' + i + '" aria-label="第' + (i + 1) + '列映射">' +
        '<option value="">不使用</option>' +
        keys.map(function(k){ return '<option value="' + k + '"' + (guess[k] === i ? " selected" : "") + '>' + k + "</option>"; }).join("") +
        "</select>";
    }).join("");
    var head = "<tr>" + selects + "</tr><tr>" + parsed.header.map(function(h){ return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>";
    var body = parsed.rows.slice(0, 8).map(function(row){
      return "<tr>" + row.map(function(c){ return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
    }).join("");
    box.innerHTML =
      '<div class="cf-preview-head">识别到 ' + parsed.rows.length + " 行 · 请在第一行下拉框确认列对应关系（下方预览前 8 行）</div>" +
      '<div class="cf-table-scroll"><table class="cf-table cf-preview-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      '<button type="button" class="cf-btn" id="cfConfirm">确认导入</button>';
    box.hidden = false;
    byId("cfConfirm").addEventListener("click", function(){ confirmImport(parsed); });
    box.scrollIntoView({behavior:"smooth", block:"nearest"});
  }`,
`  function renderPreview(parsed){
    var box = byId("cfPreview");
    if(!box) return;
    var guess = guessMapping(parsed);
    var prev = (state.rosterCheck && state.rosterCheck.parsed === parsed) ? state.rosterCheck.overrides : {};
    var check = applyOverrides(validateRosterRows(parsed, guess), prev);
    state.rosterCheck = {parsed: parsed, mapping: guess, check: check, overrides: prev};
    var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
    var selects = parsed.header.map(function(h, i){
      return '<select data-col="' + i + '" aria-label="第' + (i + 1) + '列映射">' +
        '<option value="">不使用</option>' +
        keys.map(function(k){ return '<option value="' + k + '"' + (guess[k] === i ? " selected" : "") + '>' + k + "</option>"; }).join("") +
        "</select>";
    }).join("");
    var head = "<tr>" + selects + "</tr><tr>" + parsed.header.map(function(h){ return "<th>" + esc(h) + "</th>"; }).join("") + "<th>校验结果</th></tr>";
    var byRow = {};
    check.checked.forEach(function(r){ byRow[r.rowIndex] = r; });
    var body = parsed.rows.slice(0, 8).map(function(row, i){
      var info = byRow[i];
      var bad = info && info.problems.length && !info.overridden;
      var tds = row.map(function(c){ return "<td>" + esc(c) + "</td>"; }).join("");
      var note = !info ? "<td></td>" :
        bad ? '<td class="cf-bad-reason">' + esc(info.problems.join("；")) +
              ' <button type="button" class="cf-override" data-override="' + i + '">仍要导入</button></td>' :
        info.overridden ? '<td class="cf-ok-reason">已手动放行</td>' : "<td></td>";
      return "<tr" + (bad ? ' class="cf-bad"' : "") + ">" + tds + note + "</tr>";
    }).join("");
    var s = check.summary;
    var summaryHtml = '<div class="cf-check-summary">校验结果：成功 <b>' + s.success + '</b> 行 · 跳过 <b>' +
      s.skipped + '</b> 行（重复 ' + s.duplicate + ' · 格式非法 ' + s.formatBad +
      ' · 专业缺省已填「未填写」' + s.majorFilled +
      (s.override ? ' · 手动放行 ' + s.override : "") + '）</div>';
    box.innerHTML =
      '<div class="cf-preview-head">识别到 ' + parsed.rows.length + " 行 · 请在第一行下拉框确认列对应关系（下方预览前 8 行）</div>" +
      summaryHtml +
      '<div class="cf-table-scroll"><table class="cf-table cf-preview-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      '<button type="button" class="cf-btn" id="cfConfirm">确认导入</button>';
    box.hidden = false;
    byId("cfConfirm").addEventListener("click", function(){ confirmImport(parsed); });
    Array.prototype.forEach.call(box.querySelectorAll("[data-override]"), function(b){
      b.addEventListener("click", function(){
        state.rosterCheck.overrides[parseInt(b.getAttribute("data-override"), 10)] = true;
        renderPreview(parsed);
      });
    });
    box.scrollIntoView({behavior:"smooth", block:"nearest"});
  }`
  ],

  // 5. confirmImport：按校验结果过滤 + 汇总
  [
`    var list = mode === "append" ? state.roster.学生.slice() : [];
    var seen = {};
    list.forEach(function(s){ if(s.学号) seen[String(s.学号)] = true; });
    var added = 0;
    parsed.rows.forEach(function(row){
      var sid = mapping.学号 !== undefined ? trim(row[mapping.学号]) : "";
      var name = mapping.姓名 !== undefined ? trim(row[mapping.姓名]) : "";
      if(!sid && !name) return;
      if(sid && seen[sid]) return;
      var rawStatus = mapping.状态 !== undefined ? trim(row[mapping.状态]) : "";
      var major = mapping.专业 !== undefined ? trim(row[mapping.专业]) : "";
      var remark = mapping.备注 !== undefined ? trim(row[mapping.备注]) : "";
      var no = mapping.序号 !== undefined ? trim(row[mapping.序号]) : "";
      list.push({
        序号: no || (list.length + 1),
        学号: sid || ("—" + (list.length + 1)),
        姓名: name || "（未填）",
        专业: major,
        状态: STATUS.indexOf(rawStatus) > -1 ? rawStatus : "正常",
        备注: remark
      });
      if(sid) seen[sid] = true;
      added++;
    });
    if(!added){ toast("没有可导入的有效行，请检查列映射", "warn"); return; }
    list.forEach(function(s, i){ s.序号 = i + 1; });
    state.roster.学生 = list;
    state.roster.更新时间 = new Date().toLocaleString("zh-CN");
    saveLocal();
    var json = rosterJson();
    downloadJson(json);
    showImportSuccess(added, json);`,
`    var overrides = (state.rosterCheck && state.rosterCheck.parsed === parsed) ? state.rosterCheck.overrides : {};
    var check = applyOverrides(validateRosterRows(parsed, mapping), overrides);
    var list = mode === "append" ? state.roster.学生.slice() : [];
    var seen = {};
    list.forEach(function(s){ if(s.学号) seen[String(s.学号)] = true; });
    var added = 0;
    check.valid.forEach(function(r){
      var row = r.row, sid = r.id, name = r.name, major = r.major;
      if(!sid && name === "（未填）") return;
      if(sid && seen[sid]) return;
      var rawStatus = mapping.状态 !== undefined ? trim(row[mapping.状态]) : "";
      var remark = mapping.备注 !== undefined ? trim(row[mapping.备注]) : "";
      var no = mapping.序号 !== undefined ? trim(row[mapping.序号]) : "";
      list.push({
        序号: no || (list.length + 1),
        学号: sid || ("—" + (list.length + 1)),
        姓名: name,
        专业: major,
        状态: STATUS.indexOf(rawStatus) > -1 ? rawStatus : "正常",
        备注: remark
      });
      if(sid) seen[sid] = true;
      added++;
    });
    if(!added){ toast("没有可导入的有效行，请检查列映射或手动放行", "warn"); return; }
    list.forEach(function(s, i){ s.序号 = i + 1; });
    state.roster.学生 = list;
    state.roster.更新时间 = new Date().toLocaleString("zh-CN");
    saveLocal();
    var json = rosterJson();
    downloadJson(json);
    showImportSuccess(added, json, check.summary);`
  ],

  // 6. 成功弹窗加汇总
  [
`  function showImportSuccess(added, json){`,
`  function showImportSuccess(added, json, checkSummary){`
  ],
  [
`      '<div class="cf-ok"><b>✓ 已导入 ' + added + " 条记录</b>" +
      "<p>已生成 <code>选课名单.json</code>，包含序号、学号、姓名、专业（另含状态、备注），并自动下载了一份。</p>" +`,
`      '<div class="cf-ok"><b>✓ 已导入 ' + added + " 条记录</b>" +
      (checkSummary ? '<p class="cf-sub">校验汇总：成功 ' + checkSummary.success + ' 行 / 跳过 ' + checkSummary.skipped +
        ' 行（重复 ' + checkSummary.duplicate + ' · 格式非法 ' + checkSummary.formatBad + '）</p>' : "") +
      "<p>已生成 <code>选课名单.json</code>，包含序号、学号、姓名、专业（另含状态、备注），并自动下载了一份。</p>" +`
  ],

  // 7. 发布题目时缓存正确索引
  [
`        cloud().publishQuestion({stem:stem.value, options:list, answer_index:ans.value}).then(function(){
          toast("题目已发布给学生端"); stem.value = ""; opts.value = ""; refreshTeacherList();`,
`        cloud().publishQuestion({stem:stem.value, options:list, answer_index:ans.value}).then(function(created){
          var qid = created && created[0] && created[0].id;
          if(qid !== undefined) state.live.qAnswers[String(qid)] = parseInt(ans.value, 10);
          toast("题目已发布给学生端"); stem.value = ""; opts.value = ""; refreshTeacherList();`
  ],

  // 8. 教师端拉取题目时补缓存（覆盖刷新页面的情况）
  [
`      cloud().fetchQuestions(0).then(function(rows){
        qbox.innerHTML = rows.length ? rows.slice().reverse().map(function(r){`,
`      cloud().fetchQuestions(0).then(function(rows){
        rows.forEach(function(r){
          if(r.answer_index !== undefined && r.answer_index !== null){
            state.live.qAnswers[String(r.id)] = parseInt(r.answer_index, 10);
          }
        });
        qbox.innerHTML = rows.length ? rows.slice().reverse().map(function(r){`
  ],

  // 9. A4 聚合与导出工具，放在 showStats 之前
  [
`  function showStats(qid){`,
`  /* ============ Week 15 · A4 统计增强 ============
     兼容真云端数字 choice 与字母两种格式；只聚合 fetchAnswers 已返回的数据，
     不新增任何数据库读取路径，列级 REVOKE 保持不变。 */
  function aggregateAnswers(rows){
    var counts = [0, 0, 0, 0], other = 0, total = 0;
    (rows || []).forEach(function(r){
      total++;
      var c = r && (r.choice !== undefined ? r.choice : r.option);
      if(typeof c === "string" && /^[A-Da-d]$/.test(c.trim())){
        c = c.trim().toUpperCase().charCodeAt(0) - 65;
      }
      if(typeof c === "number" && c >= 0 && c < 4) counts[c]++;
      else other++;
    });
    return {
      counts: counts,
      ratios: counts.map(function(n){ return total ? n / total : 0; }),
      total: total, other: other
    };
  }
  function statsCsvText(qid, agg, correctIndex){
    var lines = ["题号,选项,人数,占比,正确率"];
    if(!agg.total) return "\\ufeff" + lines.join("\\r\\n");   /* 空统计只有表头，FR-11 */
    ["A", "B", "C", "D"].forEach(function(k, i){
      lines.push([qid, k, agg.counts[i], (agg.ratios[i] * 100).toFixed(1) + "%",
        (i === correctIndex && agg.total ? (agg.counts[i] / agg.total * 100).toFixed(1) + "%" : "")].join(","));
    });
    if(agg.other) lines.push([qid, "其他/无效", agg.other, (agg.other / agg.total * 100).toFixed(1) + "%", ""].join(","));
    return "\\ufeff" + lines.join("\\r\\n");
  }
  function showStats(qid){`
  ],

  // 10. showStats 全体替换
  [
`  function showStats(qid){
    cloud().fetchAnswers(qid).then(function(rows){
      var counts = [0, 0, 0, 0];
      rows.forEach(function(r){ if(r.choice >= 0 && r.choice < 4) counts[r.choice]++; });
      var total = rows.length;
      var body = '<p class="cf-sub">题目 #' + esc(qid) + " · 共 " + total + " 份作答</p><div class=\\"cf-stats\\">" +
        ["A", "B", "C", "D"].map(function(k, i){
          return '<span class="cf-stat">' + k + " <b>" + counts[i] + "</b> 人" + (total ? "（" + Math.round(counts[i] * 100 / total) + "%）" : "") + "</span>";
        }).join("") + "</div>" +
        '<div class="cf-live-list">' + rows.slice(-20).map(function(r){
          return '<div class="cf-dm-row"><span class="cf-dm-nick">' + esc(r.display_name) + "</span><span class=\\"cf-dm-text\\">" + "ABCD"[r.choice] + "</span></div>";
        }).join("") + "</div>";
      openModal("答题统计", body, '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>');
    }).catch(function(err){ toast(err.message, "warn"); });
  }`,
`  function showStats(qid){
    Promise.all([
      cloud().fetchAnswers(qid),
      cloud().fetchQuestions(0).catch(function(){ return []; })
    ]).then(function(res){
      var rows = res[0] || [];
      var agg = aggregateAnswers(rows);
      var q = (res[1] || []).filter(function(x){ return String(x.id) === String(qid); })[0];
      var stored = state.live.qAnswers[String(qid)];
      if((stored === undefined || stored === null) && q && q.answer_index !== undefined){
        stored = parseInt(q.answer_index, 10);
        state.live.qAnswers[String(qid)] = stored;
      }
      var correctIndex = (typeof stored === "number" && stored >= 0 && stored < 4) ? stored : -1;
      var body = '<p class="cf-sub">题目 #' + esc(qid) + " · 共 " + agg.total + " 份作答" +
        (correctIndex < 0 ? " · 未记录正确答案，暂不计算正确率" : "") + "</p>";
      if(!agg.total){
        body += '<div class="cf-empty">暂无作答数据</div>';
      }else{
        body += '<div class="cf-stats-grid">' + ["A", "B", "C", "D"].map(function(k, i){
          var pct = (agg.ratios[i] * 100).toFixed(1);
          return '<div class="cf-stat-row' + (i === correctIndex ? " cf-correct" : "") + '">' +
            "<span>" + k + (i === correctIndex ? "（正确）" : "") + "</span>" +
            "<span>" + agg.counts[i] + " 人 · " + pct + "%</span>" +
            '<span class="cf-bar"><i style="width:' + pct + '%"></i></span></div>';
        }).join("") + "</div>";
        if(correctIndex >= 0){
          body += '<p class="cf-rate">正确率 <b>' + (agg.counts[correctIndex] / agg.total * 100).toFixed(1) +
            '%</b>（' + agg.counts[correctIndex] + "/" + agg.total + "）</p>";
        }
        if(agg.other) body += '<p class="cf-sub">另有 ' + agg.other + " 份无效选项，不计入四选项统计。</p>";
        body += '<div class="cf-live-list">' + rows.slice(-20).map(function(r){
          var c = r && r.choice;
          var letter = (typeof c === "number" && c >= 0 && c < 4) ? "ABCD"[c] : String(c);
          return '<div class="cf-dm-row"><span class="cf-dm-nick">' + esc(r.display_name) +
            '</span><span class="cf-dm-text">' + esc(letter) + "</span></div>";
        }).join("") + "</div>";
      }
      state.statsCsv = statsCsvText(qid, agg, correctIndex);
      openModal("答题统计", body,
        '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>' +
        (agg.total ? '<button type="button" class="cf-btn" id="cfExportStats">导出 CSV</button>' : ""));
      var ex = byId("cfExportStats");
      if(ex) ex.addEventListener("click", function(){
        downloadText("stats-Q" + qid + ".csv", state.statsCsv, "text/csv");
      });
    }).catch(function(err){ toast(err.message, "warn"); });
  }`
  ],

  // 11. 暴露给自动化验证的入口
  [
`    rosterJson: rosterJson,
    getRoster: function(){ return state.roster; }
  };`,
`    rosterJson: rosterJson,
    getRoster: function(){ return state.roster; },
    /* Week 15 新增：供自动化验证调用，UI 仍走上面的真实入口 */
    validateRosterRows: validateRosterRows,
    applyOverrides: applyOverrides,
    aggregateAnswers: aggregateAnswers,
    statsCsvText: statsCsvText,
    showStats: showStats,
    openImport: openImport,
    getCheck: function(){ return state.rosterCheck; },
    getStatsCsv: function(){ return state.statsCsv; }
  };`
  ]
]);

/* ===================== classflow-cloud.js ===================== */
let cfc = fs.readFileSync(path.join(SRC, 'classflow-cloud.js'), 'utf8');
cfc = patch('classflow-cloud.js', cfc, [
  [
`        .select("id, room, stem, options, published, created_at")`,
`        .select("id, room, stem, options, answer_index, published, created_at")`
  ],
  [
`  身份：课堂号 + 昵称；教师需口令，仅用于 UI 角色区分。`,
`  身份：课堂号 + 昵称；教师需口令，仅用于 UI 角色区分。
  Week 15 改动：fetchQuestions 补选 answer_index，教师端据此计算正确率；其余接口签名不变。`
  ]
]);

fs.writeFileSync(path.join(OUT, 'classflow.js'), cf, 'utf8');
fs.writeFileSync(path.join(OUT, 'classflow-cloud.js'), cfc, 'utf8');
console.log('wrote ' + path.join(OUT, 'classflow.js') + ' (' + cf.split('\n').length + ' lines)');
console.log('wrote ' + path.join(OUT, 'classflow-cloud.js') + ' (' + cfc.split('\n').length + ' lines)');

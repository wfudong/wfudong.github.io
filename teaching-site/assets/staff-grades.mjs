import {decryptStaffRecord, parseStaffCode, staffRecordId} from './grades-crypto.mjs?v=3';
import {assessments, assessmentSeries, distribution, gradeFor, summarize} from './grade-statistics.mjs?v=2';

const messages = {
    en: {
        course: 'Calculus I', studentView: 'Student view', eyebrow: 'CALCULUS I / TEACHING TEAM', title: 'The Class at a Glance',
        intro: 'An encrypted workspace for teachers and TAs: individual results, participation, and class-wide patterns.', seal: 'STAFF ACCESS ONLY',
        unlockHeading: 'Open the teaching dashboard', codeHelp: 'Use the master code beginning with C1T-. It grants access to all class grades. Share it only with authorized teaching staff.',
        masterCode: 'Teacher / TA master code', unlock: 'Unlock dashboard', overview: 'Class Overview', lock: 'Lock and clear', group: 'Group', assessment: 'Assessment',
        npNote: 'NP = not presented, not zero. Numeric statistics include zero and exclude NP, letter marks and unrecorded results. No weighted totals are inferred.',
        distribution: 'Score distribution', marks: 'Participation', numeric: 'Numeric scores', range: 'Range', median: 'Median',
        score: 'Score', mark: 'Mark', count: 'Students',
        trend: 'Quiz trends', trendNote: 'Select a quiz to see its distribution. Scores use the original scale of each quiz.',
        participation: 'Quiz and homework participation', participationNote: 'Select a row to inspect that assessment in the gradebook.',
        quizzes: 'Quizzes', homework: 'Homework', rate: 'Participation rate', average: 'Mean', sample: 'n = numeric scores',
        roster: 'Student Gradebook', search: 'Find by name or student ID', npOnly: 'Only NP in the selected assessment',
        tableNote: 'Charts follow the group filter. Search and the NP checkbox filter the table only. Entirely unrecorded assessments are omitted.',
        privacyHeading: 'Protect the whole class', privacy: 'The master code is used only in this browser and is not saved by this page. The dashboard locks when you switch tabs or after five minutes of inactivity. Anyone holding the code can view the full class record.',
        footer: 'Confidential teaching records', allGroups: 'All groups', ungrouped: 'Ungrouped', student: 'Student ID', name: 'Name',
        students: 'Students in group', recorded: 'Recorded results', notPresented: 'NP / Not presented', mean: 'Mean numeric score',
        noData: 'No numeric results to chart.', unrecorded: 'Not yet recorded',
        loading: 'Decrypting the class record...', failure: 'Unable to open the dashboard. Check the full master code, connection, and publication status.',
        locked: 'Dashboard locked and cleared.', unavailable: 'Open this page directly over HTTPS in a current browser, outside embedded frames.',
        updated: 'Last published', rows: 'students shown', noAssessment: 'No recorded assessments', noRows: 'No students match these filters.'
    },
    zh: {
        course: '高等数学（一）', studentView: '学生查询', eyebrow: '高等数学（一） / 教学团队', title: '全班成绩概览',
        intro: '供教师与助教使用的加密工作区：查看个人成绩、参与情况及全班成绩分布。', seal: '仅供教学团队使用',
        unlockHeading: '打开教学仪表盘', codeHelp: '请输入以 C1T- 开头的主查询码。持有此码可以查看全班成绩，请仅与获授权的教师和助教分享。',
        masterCode: '教师 / 助教主查询码', unlock: '解锁仪表盘', overview: '班级概览', lock: '锁定并清除', group: '分组', assessment: '考核项目',
        npNote: 'NP 表示未参加或未提交，不等于 0 分。分数统计包含实际 0 分，排除 NP、字母成绩和尚未记录的项目。本页不推算加权总评。',
        distribution: '成绩分布', marks: '参与情况', numeric: '数字成绩人数', range: '分数范围', median: '中位数',
        score: '分数', mark: '记录', count: '人数',
        trend: '测验成绩趋势', trendNote: '点击测验查看分数分布。各次测验显示原始分数，评分尺度可能不同。',
        participation: '测验与作业参与情况', participationNote: '点击任意一行，在成绩册中查看该项成绩。',
        quizzes: '测验', homework: '作业', rate: '参与率', average: '平均分', sample: 'n = 数字成绩人数',
        roster: '学生成绩册', search: '按姓名或学号查找', npOnly: '仅显示所选考核项目为 NP 的学生',
        tableNote: '图表按分组筛选。搜索及 NP 选项仅筛选下方成绩表。完全未记录的考核项目不显示。',
        privacyHeading: '保护全班学生的信息', privacy: '主查询码仅在当前浏览器中使用，本页不会保存。切换标签页或五分钟无操作后自动锁定。持有此码的人可以查看全班成绩。',
        footer: '保密教学记录', allGroups: '全部分组', ungrouped: '未分组', student: '学号', name: '姓名',
        students: '当前分组学生数', recorded: '已记录成绩', notPresented: 'NP / 未参加或未提交', mean: '数字成绩平均分',
        noData: '暂无可绘制的数字成绩。', unrecorded: '尚未记录',
        loading: '正在解密全班成绩……', failure: '无法打开仪表盘。请检查完整主查询码、网络连接及发布状态。',
        locked: '仪表盘已锁定并清除。', unavailable: '请通过 HTTPS 在较新的浏览器中直接打开本页，不要在嵌入框架中打开。',
        updated: '最近发布', rows: '名学生显示', noAssessment: '暂无考核记录', noRows: '没有符合筛选条件的学生。'
    }
};

let language = new URLSearchParams(location.search).get('lang') === 'zh' ? 'zh' : 'en';
let record = null;
let groups = new Map();
let available = [];
let generation = 0;
let request;
let timer;
let statusKey = '';
const $ = selector => document.querySelector(selector);
const canDecrypt = globalThis.isSecureContext && Boolean(globalThis.crypto?.subtle) && window.top === window.self;
const format = value => value === null ? '\u2014' : Number(value.toFixed(2)).toString();

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function svgNode(tag, attributes = {}, text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
}

function setStatus(key, error = false) {
    statusKey = key;
    $('#status').textContent = key ? messages[language][key] : '';
    $('#status').classList.toggle('error', error);
}

function filteredStudents() {
    const selection = $('#group-filter').value;
    return selection === '' ? record.students : record.students.filter(s => groups.get(s.student_id) === JSON.parse(selection));
}

function selectedAssessment() { return available.find(a => a.key === $('#assessment-filter').value); }

function populateFilters() {
    const previousGroup = $('#group-filter').value;
    const previousAssessment = $('#assessment-filter').value;
    const groupSelect = $('#group-filter');
    groupSelect.replaceChildren();
    const all = node('option', messages[language].allGroups);
    all.value = '';
    groupSelect.append(all);
    for (const group of new Set(record.roster.map(entry => entry.group))) {
        const option = node('option', group || messages[language].ungrouped);
        option.value = JSON.stringify(group);
        groupSelect.append(option);
    }
    groupSelect.value = previousGroup;
    if (groupSelect.selectedIndex < 0) groupSelect.selectedIndex = 0;
    const assessmentSelect = $('#assessment-filter');
    assessmentSelect.replaceChildren();
    for (const assessment of available) {
        const option = node('option', assessment.label);
        option.value = assessment.key;
        assessmentSelect.append(option);
    }
    if (!available.length) assessmentSelect.append(node('option', messages[language].noAssessment));
    const current = available.find(a => a.key === previousAssessment) ?? available.findLast(a => a.category === 'quiz');
    if (current) assessmentSelect.value = current.key;
}

function assessmentButton(assessment, className) {
    const button = node('button', undefined, className);
    button.type = 'button';
    button.dataset.assessment = assessment.key;
    return button;
}

function quizTrend(quizzes) {
    const target = $('#quiz-chart');
    const text = messages[language];
    target.replaceChildren();
    if (!quizzes.some(q => q.numericCount)) {
        target.append(node('p', text.noData, 'muted'));
        return;
    }

    const legend = node('div', undefined, 'chart-legend');
    legend.append(node('span', text.average, 'legend-item'), node('span', text.median, 'legend-item legend-median'), node('span', text.sample));
    const scroll = node('div', undefined, 'trend-scroll');
    const plot = node('div', undefined, 'trend-plot');
    const height = 164;
    const svg = svgNode('svg', {height: height + 24, width: '100%', 'aria-hidden': 'true'});
    const max = Math.max(1, Math.ceil(Math.max(...quizzes.map(q => Math.max(q.mean ?? 0, q.median ?? 0)))));
    const x = index => `${(index + .5) * 100 / quizzes.length}%`;
    const y = value => 12 + height * (1 - value / max);
    const axis = node('div', undefined, 'trend-axis');
    const scale = svgNode('svg', {height: height + 24, width: '100%', 'aria-hidden': 'true'});
    for (let tick = 0; tick <= 4; tick++) {
        const value = max * tick / 4;
        svg.append(svgNode('line', {x1: 0, x2: '100%', y1: y(value), y2: y(value), class: 'grid-line'}));
        scale.append(svgNode('text', {x: '90%', y: y(value) + 4, 'text-anchor': 'end'}, format(value)));
    }
    axis.append(scale);
    // Percent positions keep the points centered on the corresponding HTML buttons.
    for (const key of ['median', 'mean']) {
        quizzes.forEach((q, i) => {
            if (q[key] === null) return;
            const previous = quizzes[i - 1];
            if (previous && previous[key] !== null) {
                svg.append(svgNode('line', {x1: x(i - 1), x2: x(i), y1: y(previous[key]), y2: y(q[key]), class: key}));
            }
            svg.append(svgNode('circle', {cx: x(i), cy: y(q[key]), r: key === 'mean' ? 4 : 5, class: key}));
        });
    }
    plot.append(svg);
    for (const q of quizzes) {
        const button = assessmentButton(q.assessment, 'trend-point');
        const label = q.assessment.label.replace(/^Quiz\s+(\d+)$/i, 'Q$1');
        const detail = `${q.assessment.label}: ${text.average} ${format(q.mean)}, ${text.median} ${format(q.median)}, n=${q.numericCount}`;
        button.title = detail;
        button.setAttribute('aria-label', detail);
        button.append(node('span', label), node('strong', format(q.mean)), node('span', `n=${q.numericCount}`));
        plot.append(button);
    }
    scroll.append(plot);
    const layout = node('div', undefined, 'trend-layout');
    layout.append(axis, scroll);
    target.append(legend, layout);
}

function participationChart(quizzes, homework) {
    const target = $('#participation-chart');
    const text = messages[language];
    target.replaceChildren();
    target.closest('figure').hidden = !quizzes.length && !homework.length;
    const keys = [['recorded', text.recorded], ['np', 'NP'], ['unrecorded', text.unrecorded]];
    const legend = node('div', undefined, 'chart-legend');
    for (const [key, label] of keys) legend.append(node('span', label, `legend-item legend-${key}`));
    const columns = node('div', undefined, 'participation-columns');
    for (const [title, series] of [[text.quizzes, quizzes], [text.homework, homework]]) {
        if (!series.length) continue;
        const column = node('div');
        column.append(node('h4', title));
        for (const row of series) {
            const button = assessmentButton(row.assessment, 'participation-row');
            const svg = svgNode('svg', {height: 10, width: '100%', 'aria-hidden': 'true'});
            let offset = 0;
            for (const [key] of keys) {
                const width = row.total ? 100 * row[key] / row.total : 0;
                svg.append(svgNode('rect', {x: `${offset}%`, width: `${width}%`, height: 10, class: `${key}-bar`}));
                offset += width;
            }
            const detail = keys.map(([key, label]) => `${label}: ${row[key]}`).join(', ');
            button.setAttribute('aria-label', `${row.assessment.label}, ${detail}`);
            button.title = detail;
            button.append(node('span', row.assessment.label), svg, node('span', `${row.recorded}/${row.total}`),
                node('span', `${row.np} NP`, row.np ? 'np-mark' : ''));
            if (row.unrecorded) button.append(node('small', `${text.unrecorded}: ${row.unrecorded}`));
            column.append(button);
        }
        columns.append(column);
    }
    target.append(legend, columns);
}

function resultChart(students, selected, summary) {
    const text = messages[language];
    const target = $('#distribution-chart');
    target.replaceChildren();
    const numeric = summary.numericCount > 0;
    $('#distribution-title').textContent = selected
        ? `${selected.label} · ${numeric ? text.distribution : text.marks}` : text.noAssessment;
    if (!selected) return;
    let bins;
    if (numeric) {
        target.append(node('p', `${text.numeric}: ${summary.numericCount} · ${text.median}: ${format(summary.median)} · ${text.range}: ${format(summary.min)}–${format(summary.max)}`, 'muted'));
        bins = distribution(students, selected);
    } else {
        const counts = new Map();
        for (const student of students) {
            const mark = gradeFor(student, selected);
            counts.set(mark, (counts.get(mark) ?? 0) + 1);
        }
        bins = Array.from(counts, ([mark, count]) => ({label: mark ?? text.unrecorded, count,
            color: mark === null ? 'unrecorded-bar' : mark === 'NP' ? 'np-bar' : 'recorded-bar'}));
    }
    const header = node('div', undefined, 'bin-heading');
    header.append(node('span', numeric ? text.score : text.mark), node('span', text.count));
    target.append(header);
    const max = Math.max(1, ...bins.map(bin => bin.count));
    const list = node('div', undefined, numeric ? 'histogram' : 'histogram marks');
    for (const bin of bins) {
        const row = node('div', undefined, 'bin');
        const svg = svgNode('svg', {height: 13, width: '100%', 'aria-hidden': 'true'});
        svg.append(svgNode('rect', {width: `${100 * bin.count / max}%`, height: 13, rx: 3, class: bin.color ?? 'bar'}));
        row.append(node('span', bin.label), svg, node('strong', String(bin.count)));
        list.append(row);
    }
    target.append(list);
}

function renderTable() {
    const text = messages[language];
    const search = $('#student-search').value.trim().toLocaleLowerCase();
    const selected = selectedAssessment();
    const students = filteredStudents().filter(student => {
        const matches = `${student.student_id} ${student.name}`.toLocaleLowerCase().includes(search);
        return matches && (!$('#np-only').checked || selected && gradeFor(student, selected) === 'NP');
    });
    $('#row-count').textContent = `${students.length} ${text.rows}`;
    const table = node('table');
    const head = node('thead');
    const heading = node('tr');
    const columns = selected ? [selected, ...available.filter(a => a !== selected)] : available;
    for (const [index, label] of [text.student, text.name, text.group, ...columns.map(a => a.label)].entries()) {
        const cell = node('th', label, index === 3 ? 'selected-grade' : undefined);
        cell.scope = 'col';
        heading.append(cell);
    }
    head.append(heading);
    const body = node('tbody');
    for (const student of students) {
        const row = node('tr');
        row.append(node('td', student.student_id), node('td', student.name), node('td', groups.get(student.student_id) || text.ungrouped));
        for (const assessment of columns) {
            const grade = gradeFor(student, assessment);
            const cell = node('td', grade === null ? '\u2014' : String(grade), grade === 'NP' ? 'np-mark' : grade === null ? 'empty-result' : undefined);
            if (assessment === selected) cell.classList.add('selected-grade');
            if (grade === 'NP') cell.title = text.notPresented;
            row.append(cell);
        }
        body.append(row);
    }
    if (!students.length) {
        const cell = node('td', text.noRows);
        cell.colSpan = available.length + 3;
        const row = node('tr'); row.append(cell); body.append(row);
    }
    table.append(head, body);
    $('#grade-table').replaceChildren(table);
    $('#grade-table').setAttribute('aria-label', text.roster);
}

function renderSelection() {
    if (!record) return;
    const text = messages[language];
    const students = filteredStudents();
    const selected = selectedAssessment();
    const summary = selected ? summarize(students, selected) : {recorded: 0, np: 0, numericCount: 0};
    const assessed = summary.recorded + summary.np;
    const rate = assessed ? `${format(100 * summary.recorded / assessed)}%` : '\u2014';
    const lastMetric = summary.numericCount ? [text.mean, format(summary.mean)] : [text.rate, rate];
    $('#metrics').replaceChildren();
    for (const [label, value] of [[text.students, students.length], [text.recorded, summary.recorded], [text.notPresented, summary.np], lastMetric]) {
        const metric = node('article', undefined, label === text.notPresented ? 'metric metric-np' : 'metric');
        metric.append(node('p', label), node('strong', String(value)));
        $('#metrics').append(metric);
    }
    for (const button of document.querySelectorAll('#charts [data-assessment]')) {
        const active = button.dataset.assessment === selected?.key;
        button.setAttribute('aria-pressed', String(active));
        if (active && button.classList.contains('trend-point')) {
            const scroll = button.closest('.trend-scroll');
            scroll.scrollLeft = button.offsetLeft - (scroll.clientWidth - button.offsetWidth) / 2;
        }
    }
    resultChart(students, selected, summary);
    renderTable();
}

function render() {
    if (!record) return;
    const students = filteredStudents();
    $('#updated-at').textContent = `${messages[language].updated}: ${new Date(record.updated_at).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-GB')}`;
    const quizzes = assessmentSeries(students, available, 'quiz');
    quizTrend(quizzes);
    participationChart(quizzes, assessmentSeries(students, available, 'homework'));
    renderSelection();
}

function translate() {
    const text = messages[language];
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    document.title = `Calculus I · ${text.overview}`;
    for (const element of document.querySelectorAll('[data-text]')) element.textContent = text[element.dataset.text];
    $('#course-link').href = language === 'zh' ? 'calculus-1-zh.html' : 'calculus-1.html';
    $('#language-toggle').textContent = language === 'zh' ? 'EN' : '中文';
    $('#language-toggle').lang = language === 'zh' ? 'en' : 'zh-CN';
    if (statusKey) $('#status').textContent = text[statusKey];
    if (record) { populateFilters(); render(); }
}

function resetTimer() {
    clearTimeout(timer);
    if (record) timer = setTimeout(() => lock(), 5 * 60 * 1000);
}

function lock(focus = false) {
    generation++;
    request?.abort(); request = null;
    clearTimeout(timer);
    record = null; groups.clear(); available = [];
    $('#master-code').value = ''; $('#student-search').value = ''; $('#np-only').checked = false;
    for (const id of ['group-filter', 'assessment-filter', 'metrics', 'distribution-title', 'distribution-chart', 'quiz-chart', 'participation-chart', 'grade-table', 'row-count', 'updated-at']) $(`#${id}`).replaceChildren();
    $('#dashboard').hidden = true; $('#unlock-panel').hidden = false;
    $('#unlock-button').disabled = !canDecrypt;
    setStatus('locked');
    if (focus) $('#master-code').focus();
}

$('#unlock-form').addEventListener('submit', async event => {
    event.preventDefault();
    if ($('#unlock-button').disabled) return;
    let code = $('#master-code').value.trim();
    $('#master-code').value = '';
    const attempt = ++generation;
    request?.abort(); request = new AbortController();
    $('#unlock-button').disabled = true; setStatus('loading');
    try {
        parseStaffCode(code);
        const id = await staffRecordId(code);
        if (attempt !== generation) return;
        const response = await fetch(`grades-data/calculus-1-staff/${id}.json`, {
            cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: request.signal
        });
        if (!response.ok) throw new Error('Unavailable staff record.');
        const serialized = await response.text();
        if (serialized.length > 1500000) throw new Error('Invalid staff record.');
        const decrypted = await decryptStaffRecord(JSON.parse(serialized), code);
        if (attempt !== generation || document.hidden) return;
        record = decrypted;
        groups = new Map(record.roster.map(entry => [entry.student_id, entry.group]));
        available = assessments(record.students);
        $('#unlock-panel').hidden = true; $('#dashboard').hidden = false;
        populateFilters(); render();
        setStatus(''); resetTimer(); $('#dashboard-heading').focus();
    } catch {
        if (attempt === generation) { lock(); setStatus('failure', true); }
    } finally {
        code = '';
        if (attempt === generation) { request = null; $('#unlock-button').disabled = !canDecrypt; }
    }
});
$('#lock-button').addEventListener('click', () => lock(true));
$('#language-toggle').addEventListener('click', () => { language = language === 'en' ? 'zh' : 'en'; translate(); });
$('#group-filter').addEventListener('change', render);
$('#assessment-filter').addEventListener('change', renderSelection);
$('#charts').addEventListener('click', event => {
    const button = event.target.closest('button[data-assessment]');
    if (!record || !button) return;
    $('#assessment-filter').value = button.dataset.assessment;
    renderSelection();
    if (button.classList.contains('participation-row')) {
        $('#grade-table').scrollLeft = 0;
        $('#roster-heading').focus({preventScroll: true});
        $('#roster-heading').scrollIntoView({block: 'start'});
    } else if (window.matchMedia('(max-width: 1000px)').matches) {
        $('#distribution-title').focus({preventScroll: true});
        $('#distribution-title').scrollIntoView({block: 'center'});
    }
});
$('#student-search').addEventListener('input', () => { if (record) renderTable(); });
$('#np-only').addEventListener('change', () => { if (record) renderTable(); });
for (const event of ['pointerdown', 'keydown', 'scroll', 'input', 'change']) document.addEventListener(event, resetTimer, {passive: true});
document.addEventListener('visibilitychange', () => { if (document.hidden) lock(); });
window.addEventListener('pagehide', () => lock());
window.addEventListener('pageshow', event => { if (event.persisted) lock(); });
translate();
$('#unlock-button').disabled = !canDecrypt;
if (!canDecrypt) setStatus('unavailable', true);

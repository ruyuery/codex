'use strict';

const $ = id => document.getElementById(id);
const storageKey = 'jucaiji-materials-v1';
const types = {hard: '硬装', soft: '软装', appliance: '家电'};
const rooms = ['客厅', '卧室', '厨房', '卫生间', '阳台', '全屋'];
const units = ['㎡', '延米', '件', '套', '桶', '片', '盏', '台'];
const categories = {
  hard: ['地板', '瓷砖', '墙面', '门窗', '卫浴', '五金', '固定照明', '其他'],
  soft: ['家具', '窗帘布艺', '装饰照明', '地毯', '装饰摆件', '其他'],
  appliance: ['冰箱', '洗衣机', '烘干机', '洗碗机', '烟机灶具', '热水器', '扫地机器人', '空调', '净水设备', '蒸烤箱', '电视', '其他']
};
const statuses = {candidate: '待比较', selected: '已选定', ordered: '已采购'};
const seed = [
  {id:'oak',type:'hard',category:'地板',rooms:['客厅','卧室'],name:'浅橡木多层实木地板',spec:'15 mm 厚 · 哑光橡木纹',price:239,unit:'㎡',notes:'参考报价为材料费，铺装与损耗另计。',image:'0% 0%'},
  {id:'tile',type:'hard',category:'瓷砖',rooms:['厨房','卫生间'],name:'暖灰米白哑光砖',spec:'600 × 600 mm · 哑光釉面',price:98,unit:'㎡',notes:'采购前核对防滑要求、色号与批次。',image:'50% 0%'},
  {id:'paint',type:'hard',category:'墙面',rooms:['全屋','客厅','卧室'],name:'暖白质感墙面漆',spec:'5 L / 桶 · 暖白色系',price:339,unit:'桶',notes:'施工前上墙试色，核对实际覆盖面积。',image:'100% 0%'},
  {id:'sofa',type:'soft',category:'家具',rooms:['客厅'],name:'燕麦色亚麻三人沙发',spec:'约 220 × 88 cm · 亚麻混纺',price:3299,unit:'件',notes:'下单前核对电梯、入户门和摆放尺寸。',image:'0% 100%'},
  {id:'curtain',type:'soft',category:'窗帘布艺',rooms:['客厅','卧室'],name:'原色亚麻纱帘',spec:'半透光 · 参考宽度 1 m',price:139,unit:'延米',notes:'按轨道长度和褶皱倍数复核用量。',image:'50% 100%'},
  {id:'lamp',type:'soft',category:'装饰照明',rooms:['客厅','卧室'],name:'暖白纸艺吊灯',spec:'直径约 48 cm · 暖白光',price:399,unit:'盏',notes:'采购前核对预留线位、吊装高度和灯泡规格。',image:'100% 100%'}
];
for (const item of seed) item.quantity = 1;
categories.hard.splice(3, 0, '定制柜');
seed.push(...applianceItems,
  {id:'cabinet',type:'hard',category:'定制柜',rooms:['厨房','卧室'],name:'定制柜选型',spec:'板材 · 五金 · 家电开孔图',price:null,quantity:1,unit:'套',notes:'复尺后核算板材、五金、增项与安装总价。'},
  {id:'sanitary',type:'hard',category:'卫浴',rooms:['卫生间'],name:'卫浴洁具选型',spec:'坑距 · 给排水 · 浴室柜',price:null,quantity:1,unit:'套',notes:'先确认安装接口，再记录品牌和型号。'},
  {id:'window',type:'hard',category:'门窗',rooms:['全屋'],name:'门窗选型',spec:'洞口 · 开启方向 · 五金与收口',price:null,quantity:1,unit:'套',notes:'按测量与安装方案询价。'},
  {id:'bed',type:'soft',category:'家具',rooms:['卧室'],name:'床与床垫选型',spec:'床架外尺寸 · 床垫尺寸 · 通道',price:null,quantity:1,unit:'套',notes:'现场体验支撑和软硬度，复核成套高度。'}
);

let saved = {items: {}, states: {}};
let storageError = false;
try {
  const json = JSON.parse(localStorage.getItem(storageKey));
  if (json?.items && json?.states) saved = json;
} catch {
  storageError = true;
}
const compare = new Set();
const filter = {type: '', room: '', category: '', query: ''};
saved.tasks ??= {};
saved.project ??= {start: '', budget: null};
let stageFilter = '';
let editingTask = null;
let guideItem = null;
const format = new Intl.NumberFormat('zh-CN', {style:'currency',currency:'CNY',minimumFractionDigits:0, maximumFractionDigits:2});
let editedId = null;
let timer;

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function control(text, handler, className) {
  const button = make('button', text, className);
  button.type = 'button';
  button.onclick = handler;
  return button;
}
function tell(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { $('notice').hidden = true; }, 3200);
}
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(saved)); }
  catch { tell('浏览器存储不可用。请先导出清单，再离开页面。'); }
  render();
}
function allItems() {
  return [...new Map([...seed.map(item => [item.id, item]), ...Object.entries(saved.items)]).values()];
}
function total(item) {
  return Number.isFinite(item.price) ? Math.round(item.price * item.quantity * 100) : 0;
}
const priced = item => Number.isFinite(item.price);
const priceLabel = item => priced(item) ? format.format(item.price) + ' / ' + item.unit : '待询价';
function safeUrl(raw) {
  try {
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
function sourceLink(item) {
  const url = safeUrl(item.url);
  if (!url) return null;
  const link = make('a', '商品链接');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function options(element, choices, value) {
  element.replaceChildren(...choices.map(([key, label]) => new Option(label, key)));
  element.value = value;
}
function renderPills(root, field, choices) {
  const children = [['', '全部'], ...choices].map(([id, label]) => {
    const button = control(label, () => {
      filter[field] = id;
      if (field === 'type') filter.category = '';
      renderCatalog();
      root.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    }, 'pill');
    button.setAttribute('aria-pressed', String(filter[field] === id));
    return button;
  });
  root.replaceChildren(...children);
}
function materialCard(item) {
  const article = make('article', '', 'card');
  const photo = make('div', item.image ? '' : item.category, 'sample-image' + (item.image ? '' : ' custom'));
  if (item.image) {
    photo.style.setProperty('--position', item.image);
    photo.setAttribute('role', 'img');
    photo.setAttribute('aria-label', item.name + '示意图');
  }
  const body = make('div', '', 'card-body');
  const price = make('strong', priceLabel(item));
  const actions = make('div', '', 'card-actions');
  const isSaved = Boolean(saved.states[item.id]);
  const toggle = control(isSaved ? '已加入清单' : '＋ 加入清单', () => {
    if (isSaved && !confirm('从清单移除这项材料？')) return;
    if (isSaved) delete saved.states[item.id];
    else saved.states[item.id] = 'candidate';
    persist();
  });
  const comparison = control(compare.has(item.id) ? '已加入对比' : '加入对比', () => {
    if (compare.has(item.id)) compare.delete(item.id);
    else if (compare.size < 3) compare.add(item.id);
    else { tell('最多同时对比 3 项材料。'); return; }
    render();
  });
  toggle.setAttribute('aria-pressed', String(isSaved));
  comparison.setAttribute('aria-pressed', String(compare.has(item.id)));
  actions.append(toggle, comparison, control('选型资料', () => showGuide(item)));
  body.append(make('span', types[item.type] + ' · ' + item.category, 'tag ' + item.type),
    make('h3', item.name), make('p', item.spec || item.rooms.join(' / ')), price, actions);
  article.append(photo, body);
  return article;
}
function renderCatalog() {
  renderPills($('types'), 'type', Object.entries(types));
  renderPills($('rooms'), 'room', rooms.map(room => [room, room]));
  const groups = filter.type ? categories[filter.type] : [...new Set(Object.values(categories).flat())];
  options($('category'), [['', '全部分类'], ...groups.map(category => [category, category])], filter.category);
  const matches = allItems().filter(item =>
    (!filter.type || item.type === filter.type) && (!filter.room || item.rooms.includes(filter.room)) &&
    (!filter.category || item.category === filter.category) &&
    (!filter.query || [item.name, item.spec, item.model, item.category, ...item.rooms].join(' ').toLowerCase().includes(filter.query)));
  $('count').textContent = '共 ' + matches.length + ' 项材料';
  $('empty-catalog').hidden = Boolean(matches.length);
  $('clear').hidden = !Object.values(filter).some(Boolean);
  $('cards').replaceChildren(...matches.map(materialCard));
}
function checklistRow(item) {
  const row = make('li');
  const name = make('div');
  name.append(make('h3', item.name), make('p', types[item.type] + ' · ' + item.rooms.join(' / ') + ' · ' +
    (priced(item) ? item.quantity + ' ' + item.unit + ' × ' + format.format(item.price) + ' = ' + format.format(total(item) / 100) : '待询价'), 'muted'));
  if (item.model) name.append(make('p', item.model, 'muted'));
  if (item.delivery) name.append(make('p', '目标到货 ' + item.delivery, 'muted'));
  const status = make('select');
  status.setAttribute('aria-label', item.name + '采购状态');
  options(status, Object.entries(statuses), saved.states[item.id]);
  status.onchange = () => { saved.states[item.id] = status.value; persist(); };
  const actions = make('div', '', 'row-actions');
  const link = sourceLink(item);
  if (link) actions.append(link);
  actions.append(control('选型资料', () => showGuide(item)), control('编辑', () => edit(item)), control('移除', () => {
    if (!confirm('从清单移除「' + item.name + '」？')) return;
    delete saved.states[item.id];
    persist();
  }));
  if (item.userAdded) actions.append(control('删除自建材料', () => {
    if (!confirm('删除「' + item.name + '」及其选材记录？')) return;
    delete saved.states[item.id];
    delete saved.items[item.id];
    compare.delete(item.id);
    persist();
  }));
  row.append(name, status, actions);
  return row;
}
function renderList() {
  const entries = allItems().filter(item => saved.states[item.id]);
  $('list-count').hidden = !entries.length;
  $('list-count').textContent = entries.length;
  $('candidate-count').textContent = entries.filter(item => saved.states[item.id] === 'candidate').length;
  const totals = {hard: 0, soft: 0, appliance: 0};
  let pendingQuotes = 0;
  for (const item of entries) {
    if (saved.states[item.id] !== 'candidate') {
      totals[item.type] += total(item);
      if (!priced(item)) pendingQuotes++;
    }
  }
  $('hard-total').textContent = format.format(totals.hard / 100);
  $('soft-total').textContent = format.format(totals.soft / 100);
  $('appliance-total').textContent = format.format(totals.appliance / 100);
  $('grand-total').textContent = format.format((totals.hard + totals.soft + totals.appliance) / 100);
  $('quote-note').textContent = pendingQuotes ? '已选项目还有 ' + pendingQuotes + ' 项待询价；填写报价后计入总额。' : '预算统计已选定和已采购项目，待比较候选不计入。';
  $('rows').replaceChildren(...entries.map(checklistRow));
  $('export').disabled = !entries.length;
  $('empty-list').hidden = Boolean(entries.length);
}
function render() {
  renderCatalog();
  renderList();
  renderPlan();
  $('compare-count').textContent = '对比 ' + compare.size + ' / 3';
  $('compare-bar').hidden = !compare.size;
  $('open-compare').disabled = compare.size < 2;
}
function showView(view) {
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('catalog').hidden = view !== 'catalog';
  $('checklist').hidden = view !== 'list';
  $('planner').hidden = view !== 'plan';
  $('appliances').hidden = view !== 'appliances';
  history.replaceState(null, '', '#' + view);
}
const form = $('item-form');
const field = name => form.elements.namedItem(name);
function updateCategories(value) {
  const choices = categories[field('type').value];
  options(field('category'), choices.map(category => [category, category]), choices.includes(value) ? value : choices[0]);
}
function edit(item) {
  editedId = item?.id ?? null;
  $('item-title').textContent = item?.id ? '编辑材料' : '添加材料';
  $('edit-error').textContent = '';
  form.reset();
  for (const key of ['name', 'spec', 'url', 'notes', 'model', 'installation', 'delivery']) field(key).value = item?.[key] ?? '';
  field('type').value = (item?.type ?? filter.type) || 'hard';
  updateCategories(item?.category ?? filter.category);
  options(field('room'), rooms.map(room => [room, room]), (item?.rooms[0] ?? filter.room) || '客厅');
  options(field('unit'), units.map(unit => [unit, unit]), item?.unit ?? (field('type').value === 'hard' ? '㎡' : field('type').value === 'appliance' ? '台' : '件'));
  field('price').value = item?.price ?? '';
  field('quantity').value = item?.quantity ?? 1;
  $('item-dialog').showModal();
}
function submit(event) {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  const name = input.name.trim();
  const url = safeUrl(input.url);
  if (!name || (input.url && !url)) {
    $('edit-error').textContent = name ? '请输入有效的 HTTP 或 HTTPS 商品链接。' : '请填写材料名称。';
    return;
  }
  const prior = allItems().find(item => item.id === editedId);
  const id = editedId ?? 'added-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  const locations = prior?.rooms[0] === input.room ? prior.rooms : [input.room];
  saved.items[id] = {id,name,url,rooms:locations,type:input.type,category:input.category,unit:input.unit,
    spec:input.spec.trim(),notes:input.notes.trim(),price:input.price === '' ? null : Number(input.price),quantity:Number(input.quantity),
    model:input.model.trim(),installation:input.installation.trim(),delivery:input.delivery,
    image:prior?.image ?? '',userAdded:prior?.userAdded ?? !prior};
  saved.states[id] ??= 'candidate';
  $('item-dialog').close();
  if (!prior) showView('list');
  persist();
}
function showCompare() {
  const entries = allItems().filter(item => compare.has(item.id));
  if (entries.length < 2) return;
  const table = make('table');
  const head = table.createTHead().insertRow();
  for (const label of ['项目', ...entries.map(item => item.name)]) {
    const cell = make('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  const rows = {
    '类型': item => types[item.type] + ' · ' + item.category,
    '空间': item => item.rooms.join(' / '),
    '规格': item => item.spec,
    '具体型号': item => item.model,
    '单价': priceLabel,
    '数量': item => item.quantity + ' ' + item.unit,
    '预计金额': item => priced(item) ? format.format(total(item) / 100) : '待询价',
    '安装条件': item => item.installation,
    '目标到货': item => item.delivery,
    '备注': item => item.notes,
    '来源': item => sourceLink(item)
  };
  for (const [label, value] of Object.entries(rows)) {
    const row = body.insertRow();
    const th = make('th', label);
    th.scope = 'row';
    row.append(th);
    for (const item of entries) row.insertCell().append(value(item) || '—');
  }
  $('comparison').replaceChildren(table);
  $('compare-dialog').showModal();
}
function todayIso() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}
function dateOffset(iso, days) {
  const value = new Date(iso + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function appendPoints(root, title, points) {
  root.append(make('h3', title));
  const list = make('ul', '', 'guide-points');
  for (const point of points) list.append(make('li', point));
  root.append(list);
}
function guideFor(item) {
  return selectionGuides[item.category] ?? {
    stage:'delivery',offset:40,task:'确认' + item.name + '的规格与交期',
    checks:['记录使用需求、尺寸和适配条件。','询问完整报价、交期与售后条款。','安装前复核现场尺寸和物品型号。'],
    compare:'将候选材料加入对比，逐项记录供应商、具体型号、安装条件和报价。'
  };
}
function showGuide(item) {
  guideItem = item;
  const guide = guideFor(item);
  $('guide-title').textContent = item.category + '选型资料';
  const root = $('guide-content');
  root.replaceChildren(make('p', '建议在「' + renovationStages[guide.stage] + '」阶段确认。', 'muted'));
  appendPoints(root, '需要确认', guide.checks);
  root.append(make('h3', '怎么比较'), make('p', guide.compare, 'guide-text'));
  if (guide.models?.length) {
    root.append(make('h3', '官网型号示例'));
    for (const model of guide.models) {
      const card = make('div', '', 'model-note');
      card.append(make('strong', model.name), make('p', model.specs, 'guide-text'));
      const link = sourceLink(model);
      link.textContent = '核对官网参数 ↗';
      card.append(link, control('用此型号填写候选', () => {
        $('guide-dialog').close();
        edit({...item, id:null, name:model.name, model:model.name, spec:model.specs.slice(0,100),
          url:model.url,price:null,quantity:1,userAdded:true});
      }, 'secondary'));
      root.append(card);
    }
  }
  if (guide.links?.length) {
    root.append(make('h3', '来源资料'));
    for (const source of guide.links) {
      const link = sourceLink(source);
      link.textContent = source.name + ' ↗';
      root.append(link);
    }
  }
  root.append(make('p', '选型要点为整理建议；型号参数来源于链接页面，整理于 2026-12-10。报价与可售情况需向商家核实，安装以选定机型的说明书和现场复核为准。', 'muted guide-date'));
  $('guide-dialog').showModal();
}
function referenceTask(category, guide) {
  return {id:'reference-' + category,title:guide.task,stage:guide.stage,
    due:dateOffset(saved.project.start || todayIso(), guide.offset),notes:guide.checks.join('\n'),category,completedAt:null};
}
function addGuideTask(item) {
  const guide = guideFor(item);
  const task = referenceTask(item.category, guide);
  if (!selectionGuides[item.category]) task.id = 'item-' + item.id;
  if (saved.tasks[task.id]) { tell('这项选型已在装修计划中。'); return; }
  saved.tasks[task.id] = task;
  persist();
  tell('已加入装修计划，可修改目标日期。');
}
function taskRow(task) {
  const row = make('article', '', 'plan-task' + (task.completedAt ? ' complete' : ''));
  const checkbox = make('input');
  checkbox.type = 'checkbox';
  checkbox.checked = Boolean(task.completedAt);
  checkbox.setAttribute('aria-label', '完成' + task.title);
  checkbox.onchange = () => {
    saved.tasks[task.id].completedAt = checkbox.checked ? todayIso() : null;
    persist();
  };
  const content = make('div', '', 'task-copy');
  content.append(make('h3', task.title));
  const state = task.completedAt ? '完成于 ' + task.completedAt : task.due < todayIso() ? '逾期' : task.due === todayIso() ? '今天' : '待完成';
  content.append(make('p', renovationStages[task.stage] + ' · ' + state, 'muted'));
  if (task.notes) content.append(make('p', task.notes, 'task-notes'));
  const actions = make('div', '', 'row-actions');
  if (task.category) actions.append(control('选型资料', () => {
    const item = allItems().find(entry => entry.category === task.category) ??
      {category:task.category,name:task.title};
    showGuide(item);
  }));
  actions.append(control('编辑', () => editTask(task)), control('删除', () => {
    if (!confirm('删除这项装修待办？')) return;
    delete saved.tasks[task.id];
    persist();
  }));
  content.append(actions);
  const date = make('time', task.due, 'task-date');
  date.dateTime = task.due;
  if (!task.completedAt && task.due < todayIso()) date.classList.add('late');
  row.append(checkbox, content, date);
  return row;
}
function renderPlan() {
  const tasks = Object.values(saved.tasks);
  const today = todayIso();
  $('plan-progress').textContent = tasks.filter(task => task.completedAt).length + ' / ' + tasks.length;
  $('today-tasks').textContent = tasks.filter(task => !task.completedAt && task.due === today).length;
  $('late-tasks').textContent = tasks.filter(task => !task.completedAt && task.due < today).length;
  const selected = allItems().filter(item => saved.states[item.id] && saved.states[item.id] !== 'candidate');
  const estimate = selected.reduce((sum, item) => sum + total(item), 0);
  const pendingCount = selected.filter(item => !priced(item)).length;
  $('remaining-budget').textContent = saved.project.budget === null ? '未设预算' : format.format((saved.project.budget * 100 - estimate) / 100);
  $('plan-budget-note').textContent = '已选金额 ' + format.format(estimate / 100) +
    (pendingCount ? ' · 另有 ' + pendingCount + ' 项待询价' : '') +
    '；候选不计入合计。材料示例价可编辑为实际报价。';
  $('plan-stages').replaceChildren(...[['','全部阶段'], ...Object.entries(renovationStages)].map(([key,title]) => {
    const button = control(title, () => {
      stageFilter = key;
      renderPlan();
      $('plan-stages').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    }, 'pill');
    button.setAttribute('aria-pressed', String(key === stageFilter));
    return button;
  }));
  const range = $('plan-range').value;
  const dateMatches = task => {
    if (range === 'today') return !task.completedAt && task.due === today;
    if (range === 'late') return !task.completedAt && task.due < today;
    if (range === 'pending') return !task.completedAt;
    if (range === 'complete') return Boolean(task.completedAt);
    return true;
  };
  const visible = tasks.filter(task => (!stageFilter || task.stage === stageFilter) && dateMatches(task))
    .sort((a,b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  $('plan-list').replaceChildren(...visible.map(taskRow));
  $('plan-empty').hidden = Boolean(visible.length);
  $('plan-empty').textContent = tasks.length ? '没有符合筛选条件的待办，可调整日期或阶段。' : '选择起始日期，生成可逐项打卡的参考计划；也可以直接添加自己的待办。';
  $('generate-plan').textContent = tasks.length ? '保存并补齐参考待办' : '生成参考计划';
  $('export-plan').disabled = !tasks.length;
}
function editTask(task) {
  editingTask = task?.id ?? null;
  $('task-title').textContent = task ? '编辑待办' : '添加待办';
  const taskForm = $('task-form');
  taskForm.reset();
  taskForm.elements.title.value = task?.title ?? '';
  taskForm.elements.due.value = task?.due ?? todayIso();
  taskForm.elements.notes.value = task?.notes ?? '';
  options(taskForm.elements.stage, Object.entries(renovationStages), (task?.stage ?? stageFilter) || 'prepare');
  $('task-dialog').showModal();
}
function initializePlanner() {
  $('plan-range').onchange = renderPlan;
  $('project-start').value = saved.project.start || todayIso();
  $('project-budget').value = saved.project.budget ?? '';
  $('project-form').onsubmit = event => {
    event.preventDefault();
    saved.project = {start:$('project-start').value,budget:$('project-budget').value === '' ? null : Number($('project-budget').value)};
    for (const [category, guide] of Object.entries(selectionGuides)) {
      const task = referenceTask(category, guide);
      saved.tasks[task.id] ??= task;
    }
    for (const [id,title,stage,offset,notes] of [
      ['arrivals','核对家电型号、到货与安装预约','delivery',45,'核对订单型号、运输通道和已确认的安装图；记录商家安装时间。'],
      ['tests','逐项完成家电安装与功能验收','acceptance',55,'检查安装、运行、给排水和交付资料，记录需要商家整改的问题。'],
      ['receipts','整理材料家电发票与保修信息','acceptance',58,'核对发票、保修凭证、配件和说明书，补充最终报价与实际交付情况。']
    ]) {
      saved.tasks[id] ??= {id,title,stage,due:dateOffset(saved.project.start,offset),notes,completedAt:null};
    }
    persist();
    tell('设置已保存，已有待办的日期和完成记录保留。');
  };
  $('add-task').onclick = () => editTask();
  document.querySelectorAll('.close-task').forEach(button => { button.onclick = () => $('task-dialog').close(); });
  $('task-form').onsubmit = event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.target));
    if (!input.title.trim()) { event.target.elements.title.focus(); return; }
    const id = editingTask ?? 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    saved.tasks[id] = {...saved.tasks[id],id,title:input.title.trim(),stage:input.stage,due:input.due,notes:input.notes.trim()};
    $('task-dialog').close();
    persist();
  };
  $('guide-plan').onclick = () => addGuideTask(guideItem);
  $('guide-edit').onclick = () => { $('guide-dialog').close(); edit(guideItem); };
  $('export-plan').onclick = () => {
    const lines = [['待办', '阶段', '目标日期', '实际完成日期', '执行要求 / 完成记录']];
    for (const task of Object.values(saved.tasks).sort((a,b) => a.due.localeCompare(b.due))) {
      lines.push([task.title,renovationStages[task.stage],task.due,task.completedAt ?? '',task.notes]);
    }
    downloadCsv(lines, '装修采购计划.csv');
  };
}
function exportList() {
  const lines = [['材料', '装饰类型', '分类', '空间', '规格 / 品牌', '单价', '数量', '单位', '金额', '状态', '商品链接', '备注', '具体型号', '安装条件', '目标到货']];
  for (const item of allItems().filter(entry => saved.states[entry.id])) {
    lines.push([item.name, types[item.type], item.category, item.rooms.join(' / '), item.spec, item.price, item.quantity,
      item.unit, priced(item) ? total(item) / 100 : '待询价', statuses[saved.states[item.id]], item.url ?? '', item.notes, item.model, item.installation, item.delivery]);
  }
  downloadCsv(lines, '装修材料清单.csv');
}
function downloadCsv(lines, filename) {
  const text = lines.map(line => line.map(value => {
    let field = String(value ?? '');
    if (/^\s*[=+@-]/.test(field)) field = "'" + field;
    return '"' + field.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', text], {type:'text/csv;charset=utf-8'}));
  const link = make('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => showView(button.dataset.view); });
document.querySelectorAll('.close-item').forEach(button => { button.onclick = () => $('item-dialog').close(); });
$('add').onclick = () => edit();
$('browse').onclick = () => { showView('appliances'); $('appliances').scrollIntoView({behavior:'smooth'}); };
$('search').oninput = event => { filter.query = event.target.value.trim().toLowerCase(); renderCatalog(); };
$('category').onchange = event => { filter.category = event.target.value; renderCatalog(); };
$('clear').onclick = () => {
  for (const key of Object.keys(filter)) filter[key] = '';
  $('search').value = '';
  renderCatalog();
};
$('open-compare').onclick = showCompare;
$('clear-compare').onclick = () => { compare.clear(); render(); };
$('export').onclick = exportList;
field('type').onchange = () => {
  updateCategories();
  if (editedId === null) field('unit').value = field('type').value === 'hard' ? '㎡' : field('type').value === 'appliance' ? '台' : '件';
};
form.onsubmit = submit;
initializePlanner();
render();
showView(['appliances', 'plan', 'catalog', 'list'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'appliances');
bindApplianceSearch({
  categories:categories.appliance.filter(category => category !== '其他'),
  onGuide:category => showGuide(applianceItems.find(item => item.category === category)),
  onAdd:product => {
    const reference = applianceItems.find(item => item.category === product.category);
    const source = product.platform === 'jd' ? '京东' : product.platform === 'taobao' ? '淘宝 / 天猫' : '';
    const note = product.fetchedAt ? source + '接口报价，获取于 ' + new Date(product.fetchedAt).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai'}) + '。以商品页结算价为准。' : '';
    edit({...reference,id:null,name:product.title?.slice(0,70) || '',price:product.price ?? null,url:product.url || '',
      model:'',spec:product.shop?.slice(0,100) || '',notes:note,quantity:1});
  }
});
if (storageError) tell('未能读取本机清单。');

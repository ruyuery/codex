'use strict';

const $ = id => document.getElementById(id);
const storageKey = 'jucaiji-materials-v1';
const types = {hard: '硬装', soft: '软装'};
const rooms = ['客厅', '卧室', '厨房', '卫生间', '全屋'];
const units = ['㎡', '延米', '件', '套', '桶', '片', '盏'];
const categories = {
  hard: ['地板', '瓷砖', '墙面', '门窗', '卫浴', '五金', '固定照明', '其他'],
  soft: ['家具', '窗帘布艺', '装饰照明', '地毯', '装饰摆件', '其他']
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
  return Math.round(item.price * item.quantity * 100);
}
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
  const price = make('strong', format.format(item.price) + ' / ' + item.unit);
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
  actions.append(toggle, comparison);
  body.append(make('span', types[item.type] + ' · ' + item.category, 'tag ' + item.type),
    make('h3', item.name), make('p', item.spec || item.rooms.join(' / ')), price, actions);
  article.append(photo, body);
  return article;
}
function renderCatalog() {
  renderPills($('types'), 'type', Object.entries(types));
  renderPills($('rooms'), 'room', rooms.map(room => [room, room]));
  const groups = filter.type ? categories[filter.type] : [...new Set([...categories.hard, ...categories.soft])];
  options($('category'), [['', '全部分类'], ...groups.map(category => [category, category])], filter.category);
  const matches = allItems().filter(item =>
    (!filter.type || item.type === filter.type) && (!filter.room || item.rooms.includes(filter.room)) &&
    (!filter.category || item.category === filter.category) &&
    (!filter.query || [item.name, item.spec, item.category, ...item.rooms].join(' ').toLowerCase().includes(filter.query)));
  $('count').textContent = '共 ' + matches.length + ' 项材料';
  $('empty-catalog').hidden = Boolean(matches.length);
  $('clear').hidden = !Object.values(filter).some(Boolean);
  $('cards').replaceChildren(...matches.map(materialCard));
}
function checklistRow(item) {
  const row = make('li');
  const name = make('div');
  name.append(make('h3', item.name), make('p', types[item.type] + ' · ' + item.rooms.join(' / ') + ' · ' +
    item.quantity + ' ' + item.unit + ' × ' + format.format(item.price) + ' = ' + format.format(total(item) / 100), 'muted'));
  const status = make('select');
  status.setAttribute('aria-label', item.name + '采购状态');
  options(status, Object.entries(statuses), saved.states[item.id]);
  status.onchange = () => { saved.states[item.id] = status.value; persist(); };
  const actions = make('div', '', 'row-actions');
  const link = sourceLink(item);
  if (link) actions.append(link);
  actions.append(control('编辑', () => edit(item)), control('移除', () => {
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
  const totals = {hard: 0, soft: 0};
  for (const item of entries) {
    if (saved.states[item.id] !== 'candidate') totals[item.type] += total(item);
  }
  $('hard-total').textContent = format.format(totals.hard / 100);
  $('soft-total').textContent = format.format(totals.soft / 100);
  $('grand-total').textContent = format.format((totals.hard + totals.soft) / 100);
  $('rows').replaceChildren(...entries.map(checklistRow));
  $('export').disabled = !entries.length;
  $('empty-list').hidden = Boolean(entries.length);
}
function render() {
  renderCatalog();
  renderList();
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
}
const form = $('item-form');
const field = name => form.elements.namedItem(name);
function updateCategories(value) {
  const choices = categories[field('type').value];
  options(field('category'), choices.map(category => [category, category]), choices.includes(value) ? value : choices[0]);
}
function edit(item) {
  editedId = item?.id ?? null;
  $('item-title').textContent = item ? '编辑材料' : '添加材料';
  $('edit-error').textContent = '';
  form.reset();
  for (const key of ['name', 'spec', 'url', 'notes']) field(key).value = item?.[key] ?? '';
  field('type').value = (item?.type ?? filter.type) || 'hard';
  updateCategories(item?.category ?? filter.category);
  options(field('room'), rooms.map(room => [room, room]), (item?.rooms[0] ?? filter.room) || '客厅');
  options(field('unit'), units.map(unit => [unit, unit]), item?.unit ?? (field('type').value === 'hard' ? '㎡' : '件'));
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
    spec:input.spec.trim(),notes:input.notes.trim(),price:Number(input.price),quantity:Number(input.quantity),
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
    '单价': item => format.format(item.price) + ' / ' + item.unit,
    '数量': item => item.quantity + ' ' + item.unit,
    '预计金额': item => format.format(total(item) / 100),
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
function exportList() {
  const lines = [['材料', '装饰类型', '分类', '空间', '规格 / 品牌', '单价', '数量', '单位', '金额', '状态', '商品链接', '备注']];
  for (const item of allItems().filter(entry => saved.states[entry.id])) {
    lines.push([item.name, types[item.type], item.category, item.rooms.join(' / '), item.spec, item.price, item.quantity,
      item.unit, total(item) / 100, statuses[saved.states[item.id]], item.url ?? '', item.notes]);
  }
  const text = lines.map(line => line.map(value => {
    let field = String(value ?? '');
    if (/^\s*[=+@-]/.test(field)) field = "'" + field;
    return '"' + field.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', text], {type:'text/csv;charset=utf-8'}));
  const link = make('a');
  link.href = url;
  link.download = '装修材料清单.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => showView(button.dataset.view); });
document.querySelectorAll('.close-item').forEach(button => { button.onclick = () => $('item-dialog').close(); });
$('add').onclick = () => edit();
$('browse').onclick = () => { showView('catalog'); $('catalog').scrollIntoView({behavior:'smooth'}); };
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
  if (editedId === null) field('unit').value = field('type').value === 'hard' ? '㎡' : '件';
};
form.onsubmit = submit;
render();
if (storageError) tell('未能读取本机清单。');

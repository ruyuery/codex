'use strict';

function bindApplianceSearch({categories, onAdd, onGuide}) {
  const byId = id => document.getElementById(id);
  const form = byId('product-form');
  const field = name => form.elements.namedItem(name);
  const labels = {jd:'京东', taobao:'淘宝 / 天猫'};
  const icons = ['❄', '◉', '☀', '▤', '♨', '♧', '◎', '❋', '◈', '▣', '▭'];
  let category = categories[0];
  let page = 1;
  let requestId = 0;
  let controller;
  let debounce;
  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function button(text, onclick, className) {
    const element = node('button', text, className);
    element.type = 'button';
    element.onclick = onclick;
    return element;
  }
  function link(text, url, className) {
    const element = node('a', text, className);
    element.href = url;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
    return element;
  }
  function trustedUrl(raw, image = false) {
    try {
      const url = new URL(raw);
      const domains = image ? ['alicdn.com','tbcdn.cn','360buyimg.com','jd.com'] : ['jd.com','jd.hk','taobao.com','tmall.com','tmall.hk','tb.cn','juhuasuan.com'];
      return url.protocol === 'https:' && !url.username && !url.password && domains.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) ? url.href : '';
    } catch { return ''; }
  }
  function query() {
    const min = field('min').value;
    const max = field('max').value;
    if (!form.reportValidity()) return null;
    if (min !== '' && max !== '' && Number(min) > Number(max)) {
      byId('product-error').textContent = '最低预算不能高于最高预算。';
      field('max').focus();
      return null;
    }
    byId('product-error').textContent = '';
    return new URLSearchParams({category, q:field('q').value.trim(), min, max, platform:field('platform').value, sort:field('sort').value, page:String(page)});
  }
  function updateLinks() {
    const keyword = category + (field('q').value.trim() ? ' ' + field('q').value.trim() : '');
    byId('jd-search-link').href = 'https://search.jd.com/Search?' + new URLSearchParams({keyword, enc:'utf-8'});
    byId('taobao-search-link').href = 'https://s.taobao.com/search?' + new URLSearchParams({q:keyword});
    const min = field('min').value, max = field('max').value;
    byId('product-budget-summary').textContent = min || max ? '当前预算 ' + (min || '0') + ' 元 — ' + (max ? max + ' 元' : '不限上限') : '当前预算不限，可随时填写。';
  }
  function renderCategory() {
    byId('appliance-categories').replaceChildren(...categories.map((name, index) => {
      const element = button('', () => {
        category = name;
        field('q').value = '';
        page = 1;
        renderCategory();
        search();
      }, 'appliance-category');
      element.setAttribute('aria-pressed', String(name === category));
      const icon = node('span', icons[index], 'appliance-symbol');
      icon.setAttribute('aria-hidden', 'true');
      element.append(icon, node('span', name));
      return element;
    }));
    byId('appliance-tip-title').textContent = category + ' · 选购前先确认';
    const tips = {
      '冰箱':'量好柜内净宽高深、两侧散热与开门空间，再核对零嵌要求。',
      '洗衣机':'确认进排水、电源、机身深度与开门空间；叠放需核对安装套件。',
      '烘干机':'确认叠放适配、排水方案与容量，区分热泵和冷凝方案。',
      '洗碗机':'先复核橱柜开孔、门板形式、给排水和电源位置。',
      '烟机灶具':'记录烟道位置、烟管口径、灶具开孔与气源类型。',
      '热水器':'先确认燃气或电热方案、排烟与水电安装条件。',
      '扫地机器人':'复核基站宽高深、上下水、电源和过门槛要求。',
      '空调':'确认房间负荷、内外机位置、管线走向和安装收费。',
      '净水设备':'核对原水水质、柜内空间、水路接口、耗材与维护成本。',
      '蒸烤箱':'核对橱柜开孔、散热要求、独立电路和清洁方式。',
      '电视':'记录观看距离、安装墙体、壁挂孔位和电源网口。'
    };
    byId('appliance-tip').textContent = tips[category];
  }
  function showProviders(providers) {
    byId('product-connections').replaceChildren(...Object.entries(providers).map(([platform, value]) => {
      const chip = node('span', labels[platform] + ' · ' + ({ok:'已获取',unconfigured:'待接通',error:'查询异常'}[value.status] || '检测中'), 'connection-chip ' + value.status);
      chip.title = value.message || '';
      return chip;
    }));
  }
  function card(item) {
    const article = node('article', '', 'product-card');
    const imageUrl = trustedUrl(item.image, true);
    const visual = node('div', '', 'product-visual');
    if (imageUrl) {
      const image = document.createElement('img');
      image.src = imageUrl;
      image.alt = item.title;
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => { visual.replaceChildren(node('span', '商品图片暂不可用', 'muted')); };
      visual.append(image);
    } else visual.append(node('span', '暂无商品图', 'muted'));
    const body = node('div', '', 'product-body');
    body.append(node('span', labels[item.platform] || '商品', 'product-platform'), node('h3', item.title), node('p', item.shop || '店铺信息未提供', 'product-shop'));
    const amount = typeof item.price === 'number' && Number.isFinite(item.price) ? new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(item.price) : '价格未提供';
    body.append(node('strong', amount, 'product-price'), node('p', '接口报价 · 以商品页结算为准', 'muted'));
    const actions = node('div', '', 'product-card-actions');
    const url = trustedUrl(item.url);
    if (url) actions.append(link('查看商品 ↗', url, 'secondary'));
    actions.append(button('加入候选', () => onAdd({...item,url}), 'primary'));
    body.append(actions);
    article.append(visual, body);
    return article;
  }
  async function search() {
    clearTimeout(debounce);
    const id = ++requestId;
    controller?.abort();
    updateLinks();
    const params = query();
    byId('product-prev').disabled = true;
    byId('product-next').disabled = true;
    byId('product-results').replaceChildren();
    byId('product-page').textContent = '第 ' + page + ' 页';
    if (!params) {
      byId('product-summary').textContent = '请先调整筛选条件。';
      byId('product-empty').hidden = true;
      byId('product-results').setAttribute('aria-busy', 'false');
      byId('product-submit').textContent = '查找商品';
      return;
    }
    controller = new AbortController();
    const activeController = controller;
    const timeout = setTimeout(() => activeController.abort(), 22000);
    byId('product-results').setAttribute('aria-busy', 'true');
    byId('product-connections').replaceChildren(node('span', '正在查询所选平台…', 'connection-chip'));
    byId('product-submit').textContent = '查询中…';
    byId('product-summary').textContent = '正在查询 ' + category + '…';
    byId('product-empty').hidden = true;
    try {
      const response = await fetch('/api/products/search?' + params, {signal:activeController.signal, cache:'no-store'});
      const data = await response.json();
      if (id !== requestId) return;
      if (!response.ok) throw new Error(data.error || '商品查询暂不可用。');
      if (!Array.isArray(data.items) || !data.providers) throw new Error('商品接口返回格式异常。');
      showProviders(data.providers);
      byId('product-results').replaceChildren(...data.items.map(card));
      const unconfigured = Object.values(data.providers).every(value => value.status === 'unconfigured');
      const failed = Object.values(data.providers).some(value => value.status === 'error');
      byId('product-empty').hidden = data.items.length > 0;
      byId('product-empty').querySelector('h3').textContent = unconfigured ? '站内商品查询，等待接口接通' : failed ? '商品查询暂时未完成' : '这一页暂无符合预算的商品';
      byId('product-empty').querySelector('p').textContent = unconfigured ? '先按上方链接去淘宝或京东选购。开通应用权限后，这里将展示商品图、报价和店铺信息。' : failed ? '可重试或打开平台选购。已接通的平台结果仍会展示。' : '可以调整预算或关键词；有下一页时也可继续查看。';
      const time = new Date(data.fetchedAt).toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Shanghai'});
      byId('product-summary').textContent = unconfigured ? '尚未接通商品接口' : '本页 ' + data.items.length + ' 件 · ' + time + (data.cached ? ' 缓存结果' : ' 更新') + (failed ? ' · 部分平台查询异常' : '');
      byId('product-prev').disabled = page <= 1;
      byId('product-next').disabled = !data.hasMore;
    } catch (error) {
      if (id !== requestId) return;
      byId('product-error').textContent = error.name === 'AbortError' ? '商品查询超时，请稍后重试，或打开平台搜索。' : error.message;
      byId('product-summary').textContent = '查询未完成';
      byId('product-connections').replaceChildren(node('span', '本次查询未完成，可重试或打开平台选购', 'connection-chip error'));
      byId('product-empty').hidden = false;
      byId('product-empty').querySelector('h3').textContent = '暂时无法获取站内商品';
      byId('product-empty').querySelector('p').textContent = '可以继续使用上方的平台搜索链接，或手动记录已选好的型号。';
      byId('product-prev').disabled = page <= 1;
    } finally {
      clearTimeout(timeout);
      if (id === requestId) {
        byId('product-results').setAttribute('aria-busy', 'false');
        byId('product-submit').textContent = '查找商品';
      }
    }
  }
  form.onsubmit = event => { event.preventDefault(); page = 1; search(); };
  form.oninput = event => {
    updateLinks();
    clearTimeout(debounce);
    if (event.isComposing) return;
    debounce = setTimeout(() => { page = 1; search(); }, 700);
  };
  form.onchange = () => { page = 1; search(); };
  byId('product-next').onclick = () => { page++; search(); };
  byId('product-prev').onclick = () => { page = Math.max(1, page - 1); search(); };
  byId('product-manual-add').onclick = () => onAdd({category});
  byId('appliance-guide').onclick = () => onGuide(category);
  byId('api-help-open').onclick = () => byId('api-help').showModal();
  renderCategory();
  search();
}

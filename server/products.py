"""Official affiliate product searches. Credentials stay in the server environment."""
import copy
import hashlib
import json
import os
import threading
import time
from collections import OrderedDict, deque
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

CATEGORIES = ('冰箱', '洗衣机', '烘干机', '洗碗机', '烟机灶具', '热水器', '扫地机器人', '空调', '净水设备', '蒸烤箱', '电视')
PLATFORMS = {'jd': '京东', 'taobao': '淘宝 / 天猫'}
CACHE = OrderedDict()
REQUESTS = deque()
LOCK = threading.Lock()
SLOTS = threading.BoundedSemaphore(2)
CACHE_SECONDS = 30


def capabilities():
    return {'platforms': {
        'jd': {'name': PLATFORMS['jd'], 'configured': all(os.environ.get(key) for key in ('PRODUCT_JD_APP_KEY', 'PRODUCT_JD_APP_SECRET'))},
        'taobao': {'name': PLATFORMS['taobao'], 'configured': all(os.environ.get(key) for key in ('PRODUCT_TB_APP_KEY', 'PRODUCT_TB_APP_SECRET', 'PRODUCT_TB_ADZONE_ID'))},
    }, 'cacheSeconds': CACHE_SECONDS, 'scope': 'affiliate'}


def money(value):
    if value is None or value == '':
        return None
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or not 0 <= amount <= 1000000 or amount.as_tuple().exponent < -2:
            raise ValueError()
        return float(amount)
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError('预算应为 0 到 1000000 元之间的金额，最多两位小数。')


def parse_search(path):
    params = parse_qs(urlsplit(path).query, keep_blank_values=True, max_num_fields=12)
    if any(len(values) != 1 for values in params.values()):
        raise ValueError('查询参数不能重复。')
    def get(key, default=''):
        return params.get(key, [default])[0].strip()
    category = get('category', CATEGORIES[0])
    platform = get('platform', 'all')
    sort = get('sort', 'relevance')
    query = get('q')
    if category not in CATEGORIES or platform not in ('all', 'jd', 'taobao') or sort not in ('relevance', 'price_asc', 'price_desc'):
        raise ValueError('请选择有效的家电品类、平台和排序。')
    if len(query) > 80 or any(ord(char) < 32 for char in query):
        raise ValueError('关键词最多 80 个字，不能包含控制字符。')
    minimum, maximum = money(get('min')), money(get('max'))
    if minimum is not None and maximum is not None and minimum > maximum:
        raise ValueError('最低预算不能高于最高预算。')
    try:
        page = int(get('page', '1'))
    except ValueError:
        raise ValueError('页码无效。')
    if not 1 <= page <= 10:
        raise ValueError('页码应为 1 到 10。')
    return {'category': category, 'q': query, 'platform': platform, 'sort': sort, 'min': minimum, 'max': maximum, 'page': page}


def search_links(search):
    # Public search deep links carry keywords only: platform price-filter URLs are not stable.
    keyword = search['category'] + (' ' + search['q'] if search['q'] else '')
    return {'jd': 'https://search.jd.com/Search?' + urlencode({'keyword': keyword, 'enc': 'utf-8'}),
            'taobao': 'https://s.taobao.com/search?' + urlencode({'q': keyword})}


def trusted_url(raw, image=False):
    raw = str(raw or '')
    if raw.startswith('//'):
        raw = 'https:' + raw
    try:
        parsed = urlsplit(raw)
        hosts = ('alicdn.com', 'tbcdn.cn', '360buyimg.com', 'jd.com') if image else ('jd.com', 'jd.hk', 'taobao.com', 'tmall.com', 'tmall.hk', 'tb.cn', 'juhuasuan.com')
        if len(raw) <= 2000 and parsed.scheme in ('http', 'https') and not parsed.username and not parsed.password and parsed.port in (None, 80, 443) and any(parsed.hostname == host or (parsed.hostname or '').endswith('.' + host) for host in hosts):
            return parsed._replace(scheme='https').geturl()
    except ValueError:
        pass
    return ''


def signed(parameters, secret):
    content = secret + ''.join(key + str(parameters[key]) for key in sorted(parameters)) + secret
    return hashlib.md5(content.encode('utf-8')).hexdigest().upper()


def call_api(endpoint, parameters, secret):
    parameters['sign'] = signed(parameters, secret)
    request = Request(endpoint, urlencode(parameters).encode('utf-8'), {'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Jucaiji/1.0'})
    with urlopen(request, timeout=8) as response:
        body = response.read(2 * 1024 * 1024 + 1)
    if len(body) > 2 * 1024 * 1024:
        raise ValueError('Oversize upstream response')
    data = json.loads(body)
    if not isinstance(data, dict) or 'error_response' in data:
        raise ValueError('Upstream API error')
    return data


def timestamp():
    return datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')


def normalize(platform, item_id, title, price, image, url, shop, search, fetched_at):
    try:
        amount = money(price)
    except ValueError:
        amount = None
    link = trusted_url(url)
    if not title or not link:
        return None
    if (search['min'] is not None or search['max'] is not None) and amount is None:
        return None
    if amount is not None and ((search['min'] is not None and amount < search['min']) or (search['max'] is not None and amount > search['max'])):
        return None
    return {'id': platform + ':' + str(item_id)[:120], 'platform': platform, 'title': str(title)[:200],
            'price': amount, 'image': trusted_url(image, image=True), 'url': link, 'shop': str(shop or '')[:100],
            'category': search['category'], 'fetchedAt': fetched_at}


def taobao_search(search, fetched_at):
    parameters = {'method': 'taobao.tbk.dg.material.optional.upgrade', 'app_key': os.environ['PRODUCT_TB_APP_KEY'],
                  'sign_method': 'md5', 'timestamp': timestamp(), 'format': 'json', 'v': '2.0',
                  'adzone_id': os.environ['PRODUCT_TB_ADZONE_ID'], 'material_id': os.environ.get('PRODUCT_TB_MATERIAL_ID', '80309'),
                  'biz_scene_id': os.environ.get('PRODUCT_TB_BIZ_SCENE_ID', '1'), 'q': search['category'] + ' ' + search['q'], 'page_no': search['page'], 'page_size': 20}
    if search['sort'] != 'relevance':
        parameters['sort'] = 'final_promotion_price_' + ('asc' if search['sort'] == 'price_asc' else 'des')
    for field, parameter in (('min', 'start_price'), ('max', 'end_price')):
        if search[field] is not None:
            parameters[parameter] = str(search[field])
    data = call_api('https://eco.taobao.com/router/rest', parameters, os.environ['PRODUCT_TB_APP_SECRET'])
    root = data['tbk_dg_material_optional_upgrade_response']
    result = root.get('result_list', {}).get('map_data', [])
    if not isinstance(result, list):
        raise ValueError('Unexpected product list')
    items = []
    for row in result[:20]:
        basic = row.get('item_basic_info', {})
        pricing = row.get('price_promotion_info', {})
        item = normalize('taobao', row.get('item_id', ''), basic.get('title'), pricing.get('zk_final_price'),
                         basic.get('pict_url'), row.get('publish_info', {}).get('click_url') or basic.get('item_url'),
                         basic.get('shop_title'), search, fetched_at)
        if item:
            items.append(item)
    return items, len(result) >= 20


def jd_search(search, fetched_at):
    goods = {'keyword': search['category'] + ' ' + search['q'], 'pageIndex': search['page'], 'pageSize': 20,
             'sceneId': int(os.environ.get('PRODUCT_JD_SCENE_ID', '1'))}
    if search['sort'] != 'relevance':
        goods.update(sortName='price', sort='asc' if search['sort'] == 'price_asc' else 'desc')
    for field, parameter in (('min', 'pricefrom'), ('max', 'priceto')):
        if search[field] is not None:
            goods[parameter] = search[field]
    parameters = {'method': 'jd.union.open.goods.query', 'app_key': os.environ['PRODUCT_JD_APP_KEY'],
                  'timestamp': timestamp(), 'format': 'json', 'v': '1.0', 'sign_method': 'md5',
                  '360buy_param_json': json.dumps({'goodsReqDTO': goods}, ensure_ascii=False, separators=(',', ':'))}
    data = call_api('https://api.jd.com/routerjson', parameters, os.environ['PRODUCT_JD_APP_SECRET'])
    root = data['jd_union_open_goods_query_responce']
    result = root['queryResult']
    result = json.loads(result) if isinstance(result, str) else result
    if str(result.get('code')) != '200':
        raise ValueError('JD API did not succeed')
    rows = result.get('data') or []
    if not isinstance(rows, list):
        raise ValueError('Unexpected product list')
    items = []
    for row in rows[:20]:
        images = row.get('imageInfo', {}).get('imageList') or [{}]
        item = normalize('jd', row.get('skuId', ''), row.get('skuName'), row.get('priceInfo', {}).get('price'),
                         images[0].get('url'), row.get('materialUrl'), row.get('shopInfo', {}).get('shopName'), search, fetched_at)
        if item:
            items.append(item)
    return items, len(rows) >= 20


def search_products(search):
    key = json.dumps(search, sort_keys=True, ensure_ascii=False)
    current = time.monotonic()
    with LOCK:
        cached = CACHE.get(key)
        if cached and current - cached[0] < CACHE_SECONDS:
            CACHE.move_to_end(key)
            payload = copy.deepcopy(cached[1])
            payload['cached'] = True
            return payload
        while REQUESTS and current - REQUESTS[0] >= 60:
            REQUESTS.popleft()
        if len(REQUESTS) >= 30:
            raise OverflowError('查询较多，请一分钟后重试。')
        REQUESTS.append(current)
    platforms = capabilities()['platforms']
    selected = list(PLATFORMS) if search['platform'] == 'all' else [search['platform']]
    payload = {'items': [], 'providers': {}, 'links': search_links(search), 'query': search,
               'fetchedAt': datetime.now(timezone.utc).isoformat(), 'cached': False, 'hasMore': False}
    if not SLOTS.acquire(blocking=False):
        raise OverflowError('正在查询其他商品，请稍后重试。')
    try:
        for platform in selected:
            if not platforms[platform]['configured']:
                payload['providers'][platform] = {'status': 'unconfigured', 'message': '尚未配置应用授权，暂不能在站内获取商品。'}
                continue
            try:
                items, more = (jd_search if platform == 'jd' else taobao_search)(search, payload['fetchedAt'])
                payload['items'].extend(items)
                payload['hasMore'] |= more and search['page'] < 10
                payload['providers'][platform] = {'status': 'ok', 'message': '已查询联盟接口可返回的商品。'}
            except Exception:
                # Do not return vendor errors, signed requests or credentials to the client/log.
                payload['providers'][platform] = {'status': 'error', 'message': '商品接口暂不可用，请检查应用权限、配置和网络后重试。'}
    finally:
        SLOTS.release()
    payload['items'] = list({item['id']: item for item in payload['items']}.values())
    if search['sort'] != 'relevance':
        descending = search['sort'] == 'price_desc'
        payload['items'].sort(key=lambda item: (item['price'] is None, -(item['price'] or 0) if descending else (item['price'] or 0)))
    if not any(provider['status'] == 'error' for provider in payload['providers'].values()):
        with LOCK:
            CACHE[key] = (time.monotonic(), copy.deepcopy(payload))
            CACHE.move_to_end(key)
            while len(CACHE) > 128:
                CACHE.popitem(last=False)
    return payload

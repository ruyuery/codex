"""Offline contract and safety checks; never call paid/live platform APIs."""
import json
import os
import unittest
from unittest.mock import patch
from urllib.parse import urlencode

import products


class ProductSearchTests(unittest.TestCase):
    def setUp(self):
        products.CACHE.clear()
        products.REQUESTS.clear()
        self.environment = patch.dict(os.environ, {}, clear=True)
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def search(self, **fields):
        return products.parse_search('/api/products/search?' + urlencode(fields))

    def test_budget_validation(self):
        for fields in ({'min':'NaN'}, {'max':'Infinity'}, {'min':'-1'}, {'max':'1000001'},
                       {'min':'10.001'}, {'min':'600', 'max':'500'}, {'page':'0'},
                       {'category':'invalid'}, {'platform':'other'}, {'q':'x' * 81}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                self.search(**fields)
        self.assertEqual(self.search(min='0', max='99.99')['max'], 99.99)
        with self.assertRaises(ValueError):
            products.parse_search('/api/products/search?min=0&min=2')

    def test_unconfigured_is_not_fake_products_and_cache_is_isolated(self):
        with patch.object(products, 'call_api') as upstream:
            result = products.search_products(self.search())
            self.assertEqual(result['items'], [])
            self.assertTrue(all(value['status'] == 'unconfigured' for value in result['providers'].values()))
            result['providers']['jd']['status'] = 'tampered'
            second = products.search_products(self.search())
            self.assertTrue(second['cached'])
            self.assertEqual(second['providers']['jd']['status'], 'unconfigured')
            upstream.assert_not_called()

    def test_urls_do_not_accept_lookalike_or_active_content(self):
        for url in ('javascript:alert(1)', 'https://jd.com.evil.test/a', 'https://user:pass@jd.com/a',
                    'https://127.0.0.1/a', 'https://item.jd.com:9000/a'):
            self.assertEqual(products.trusted_url(url), '')
        self.assertEqual(products.trusted_url('//item.jd.com/123.html'), 'https://item.jd.com/123.html')

    def test_normalization_excludes_unknown_and_outside_budget(self):
        query = self.search(min=100, max=200)
        args = ('jd', '1', '<img onerror=alert(1)>', None, '', 'https://item.jd.com/1.html', 'shop', query, 'now')
        self.assertIsNone(products.normalize(*args))
        for price in (99, 201, 'NaN'):
            updated = list(args)
            updated[3] = price
            self.assertIsNone(products.normalize(*updated))
        updated = list(args)
        updated[3] = 100
        self.assertEqual(products.normalize(*updated)['price'], 100)

    def test_jd_protocol_response_and_budget(self):
        os.environ.update(PRODUCT_JD_APP_KEY='test-key', PRODUCT_JD_APP_SECRET='test-secret')
        row = {'skuId':123, 'skuName':'冰箱测试型号', 'priceInfo':{'price':1999},
               'imageInfo':{'imageList':[{'url':'//img10.360buyimg.com/image.jpg'}]},
               'materialUrl':'https://item.jd.com/123.html', 'shopInfo':{'shopName':'测试店'}}
        response = {'jd_union_open_goods_query_responce':{'queryResult':json.dumps({'code':200,'data':[row]})}}
        with patch.object(products, 'call_api', return_value=response) as upstream:
            result = products.search_products(self.search(platform='jd', min=1000, max=3000))
        self.assertEqual(result['items'][0]['price'], 1999)
        request = upstream.call_args[0][1]
        business = json.loads(request['360buy_param_json'])['goodsReqDTO']
        self.assertEqual(business['priceto'], 3000)
        self.assertEqual(result['providers']['jd']['status'], 'ok')

    def test_taobao_protocol_response(self):
        os.environ.update(PRODUCT_TB_APP_KEY='test-key', PRODUCT_TB_APP_SECRET='test-secret', PRODUCT_TB_ADZONE_ID='1')
        response = {'tbk_dg_material_optional_upgrade_response':{'result_list':{'map_data':[
            {'item_id':'opaque-item', 'item_basic_info':{'title':'冰箱测试型号', 'pict_url':'//img.alicdn.com/test.jpg','shop_title':'测试店'},
             'price_promotion_info':{'zk_final_price':'2999.00'}, 'publish_info':{'click_url':'//item.taobao.com/item.htm?id=123'}}]}}}
        with patch.object(products, 'call_api', return_value=response):
            result = products.search_products(self.search(platform='taobao'))
        self.assertEqual(result['items'][0]['id'], 'taobao:opaque-item')
        self.assertEqual(result['items'][0]['shop'], '测试店')

    def test_partial_failure_is_visible_without_disclosing_credentials(self):
        os.environ.update(PRODUCT_JD_APP_KEY='test-key', PRODUCT_JD_APP_SECRET='test-secret')
        with patch.object(products, 'call_api', side_effect=ValueError('test-secret')):
            result = products.search_products(self.search())
        self.assertEqual(result['providers']['jd']['status'], 'error')
        self.assertEqual(result['providers']['taobao']['status'], 'unconfigured')
        self.assertNotIn('test-secret', json.dumps(result))
        self.assertEqual(len(products.CACHE), 0)

    def test_global_request_limit(self):
        for index in range(30):
            products.search_products(self.search(q=str(index)))
        with self.assertRaises(OverflowError):
            products.search_products(self.search(q='one-more'))


if __name__ == '__main__':
    unittest.main()

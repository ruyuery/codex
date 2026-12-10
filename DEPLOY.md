# 京考手账自动部署与数据库

## 一次性服务器配置

在 Ubuntu WebShell 中执行，`JINGKAO_ADMIN_USER` 和 `JINGKAO_ADMIN_PASSWORD` 换成应用登录账号密码。

```bash
sudo apt update
sudo apt install -y nginx sqlite3 python3

sudo curl -fsSL https://raw.githubusercontent.com/ruyuery/codex/main/ops/deploy-jingkao.sh -o /home/ubuntu/deploy-jingkao.sh
sudo chown root:root /home/ubuntu/deploy-jingkao.sh
sudo chmod 755 /home/ubuntu/deploy-jingkao.sh
sudo useradd --system --home /var/lib/jingkao --shell /usr/sbin/nologin jingkao 2>/dev/null || true

sudo tee /etc/jingkao-api.env > /dev/null <<'EOF'
JINGKAO_ADMIN_USER=你的应用用户名
JINGKAO_ADMIN_PASSWORD=你的应用密码
JINGKAO_DB_PATH=/var/lib/jingkao/jingkao.sqlite3
JINGKAO_API_HOST=127.0.0.1
JINGKAO_API_PORT=8000
EOF
sudo chown root:jingkao /etc/jingkao-api.env
sudo chmod 640 /etc/jingkao-api.env

echo 'ubuntu ALL=(root) NOPASSWD: /home/ubuntu/deploy-jingkao.sh' | sudo tee /etc/sudoers.d/jingkao-deploy
sudo chmod 440 /etc/sudoers.d/jingkao-deploy
sudo visudo -cf /etc/sudoers.d/jingkao-deploy
```

应用数据库位于 `/var/lib/jingkao/jingkao.sqlite3`。每天凌晨会生成压缩备份到 `/var/backups/jingkao`，保留 30 天。

## GitHub Secrets

在仓库 Settings > Secrets and variables > Actions 中配置：

```text
SERVER_HOST
SERVER_PORT
SERVER_USER
DEPLOY_SSH_KEY
```

推送到 `main` 后，GitHub Actions 会打包前端和 API，上传服务器，重启 API，更新 Nginx，并检查健康接口。

## 家电商品查询接口

家电选择入口为 `/materials/#appliances`。没有应用授权时仍可按品类、关键词打开平台搜索，手动记录型号和报价。站内真实商品卡片需要下面的应用权限；平台搜索链接只携带关键词，预算需在平台搜索页设置。

### 申请淘宝 / 天猫

1. 登录 [淘宝联盟 / 阿里妈妈](https://pub.alimama.com/)，按当前控制台要求完成身份、媒体与推广位登记。
2. 在 [淘宝开放平台](https://open.taobao.com/) 创建符合自身资质的应用，申请淘宝客物料搜索接口 `taobao.tbk.dg.material.optional.upgrade` 权限。
3. 获取 AppKey、AppSecret、推广位 Adzone ID，说明家电选购、比价的用途，核对获批的 biz_scene_id（1 为动态 ID 转链，2 为消费者比价）与可用的 Material ID。[官方接口文档](https://developer.alibaba.com/docs/api.htm?apiId=64759)。文档中的“不需要授权”指不需要买家 OAuth session，不代表可以省略开发者应用凭据和接口权限。

### 申请京东

1. 登录 [京东联盟](https://union.jd.com/)，完成当前控制台要求的身份和媒体登记。
2. 在 [京东联盟开放平台](https://union.jd.com/openplatform) 创建应用并申请 `jd.union.open.goods.query` 商品关键词搜索权限。
3. 获取 AppKey、AppSecret，核对批准的 sceneId、调用额度和可查范围。代码默认 sceneId 为 1；若应用获批场景不同，按官方文档及审批结果调整。联盟可查商品范围与京东全站搜索不同。

两家平台是否接受个人申请、当前资质要求、接口范围和配额，以申请时的官方控制台为准。可以先接通其中一家。目前没有真实应用凭据，适配器通过协议样本测试，仍需获批后进行真实账号联调；不能承诺仅填写密钥即可取得全部商品。

### 在服务器配置

在 Ubuntu 中创建只读配置文件，再用编辑器填写凭据。不要把密钥提交到 GitHub、聊天或前端。

```bash
sudo touch /etc/jingkao-products.env
sudo chown root:root /etc/jingkao-products.env
sudo chmod 600 /etc/jingkao-products.env
sudoedit /etc/jingkao-products.env
```

文件内容如下，仅填写已开通平台；未开通平台的字段保持空值。

```text
PRODUCT_JD_APP_KEY=
PRODUCT_JD_APP_SECRET=
PRODUCT_JD_SCENE_ID=1
PRODUCT_TB_APP_KEY=
PRODUCT_TB_APP_SECRET=
PRODUCT_TB_ADZONE_ID=
PRODUCT_TB_MATERIAL_ID=80309
PRODUCT_TB_BIZ_SCENE_ID=1
```

两个环境均通过可选的 systemd EnvironmentFile 读取此配置，文件缺失时正常启动。检查站内接口联调结果后重启即可生效。

```bash
sudo systemctl restart jingkao-staging
curl --fail http://127.0.0.1:18081/api/products/status
# 在测试站实际查找商品，确认图片、店铺、报价及来源正常后
sudo systemctl restart jingkao-api
```

`configured` 仅表示配置项齐全，实际搜索成功才说明接口权限与网络正常。接口调用使用 HTTPS、服务端签名、8 秒上游超时、30 秒相同查询缓存和并发 / 调用次数限制。错误响应不回传密钥或签名。最低最高预算均可选，按接口返回报价再次筛选，未知价格不会混入指定预算结果。价格以平台结算页为准。商品查询结果不会自动覆盖已保存的候选报价。

装修材料清单和计划仍保存在当前浏览器 `localStorage`（键 `jucaiji-materials-v1`）；此次商品查询功能不迁移其存储。京考账号、学习记录、考试作答仍使用服务器 SQLite。

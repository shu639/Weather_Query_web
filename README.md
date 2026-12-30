# 天气手记

一个中文城市天气查询页。打开后默认查北京，不申请定位。输入城市并提交，遇到同名地点可按行政区、国家和经纬度选择。也可以试试 `Paris, France`。首次输入不触发请求，至少两个字才可提交到地名服务。

![桌面查询页，测试数据](docs/screens/day-1440.png)

| 手机 · 当前天气 | 点选傍晚阵雨与历史 | 点选晚间晴天与降水图 |
| --- | --- | --- |
| ![白天](docs/screens/day-390.png) | ![阵雨](docs/screens/rain-history-390.png) | ![夜间](docs/screens/night-390.png) |

以上为真实 Chromium 页面截图，天气来自**合成测试响应**，不代表当日实况。另有[桌面雨景](docs/screens/rain-history-1440.png)与[夜景](docs/screens/night-1440.png)。插画随天气和昼夜变化，湖景只作示意。

## 收藏城市

点城市名旁的星标保存或取消收藏。打开顶部“收藏”可切换城市、移除条目，手机上可从底部面板单手操作。地点按坐标区分，避免把不同地区的同名城市合并。面板支持键盘和 Esc，打开面板不额外请求天气。

最多保存 8 个城市。仅在主动收藏时用本机浏览器 localStorage 保存公开地名、行政区、国家和坐标，不写入天气、搜索词或设备定位。共用设备上的同一浏览器配置可以看到收藏，请按需移除。若浏览器禁用存储或写入失败，会提示更改仅本页有效，刷新后不保证保留。天气缓存仍只保存在内存。

[手机收藏面板](docs/screens/saved-390.png) · [桌面收藏面板](docs/screens/saved-1440.png)

## 怎么看

- 默认展示地点当地的模型时间、气温、体感和当日高低温。点刷新图标可重新获取。温度可切换 °C / °F，风速为 km/h，湿度与降水概率为百分比。横线表示缺值。
- 滑动逐小时预报或点两侧箭头翻页。点一个小时即可预览该时刻的温度、天气和场景。按方向键选时刻，回车确认。点“返回现在”或按 Esc 退出预览。下方风速、湿度与日出日落始终对应本次查询的当前时段和当地当日。
- “降水图”显示各时刻**之前一小时**降水超过 0.1 mm 的概率。一周预报的百分比为当天各小时概率的最大值，图标按全日最强天气现象显示。展开日期可看日出和日落。
- “预报”含当地今天及随后 6 天。“历史”保留过去 7 天模型最高、最低和平均温度，点开可看温差。预报与历史均由模型提供，不是站点实测值。
- 同名结果可用上下方向键选择，Esc 关闭。超时和限流不自动重试，可切城或取消。失败会明确标出保留的旧地点，不会回填演示数据。

## 启动与静态部署

项目无需前端构建，运行时不依赖 npm、CDN、账号或密钥。在仓库根目录用 Python 3 启动本地 HTTP 服务。

```sh
python3 -m http.server 3957 --bind 127.0.0.1 --directory day1_weather
```

访问 [http://127.0.0.1:3957/](http://127.0.0.1:3957/)。不要直接双击 HTML，浏览器会限制本地 ES 模块。部署时只需将 `day1_weather/` 内的文件及子目录原样放到同一个静态目录，可保留原 `/day1_weather/` 路径。入口为 `index.html`，需正确提供 JS、CSS、SVG 的 MIME 类型。建议使用 HTTPS。若有 CSP，允许同源脚本、图片与样式、图表的行内样式以及对以下两个 API 的 HTTPS 连接。不要把测试目录一起发布。

- [地名搜索](https://open-meteo.com/en/docs/geocoding-api)使用 geocoding-api.open-meteo.com，提交的搜索词会发送给该服务。
- [天气查询](https://open-meteo.com/en/docs)使用 api.open-meteo.com，仅就所选城市的公开坐标查询。首页不会读取设备位置。缓存只在本页内存中保留，最多 10 个地点，10 分钟内可复用。模型时间超过一小时或已跨当地午夜时标为过期。系统时间不准可能导致提示偏差。
- 数据来自 [Open-Meteo](https://open-meteo.com/) 和 [GeoNames](https://www.geonames.org/)，遵守 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，已做中文整理、取整、单位及时间转换。需保留页面署名。默认免费服务限**非商业用途**，受[服务条款](https://open-meteo.com/en/terms)和[限额](https://open-meteo.com/en/pricing)约束。每次选定新地点合并发送一次天气 HTTP 请求，多于 10 个变量可能按多次调用计量。免费服务无可用性保证，部署前请按实际用途和流量复核。

## 回归测试

需要 Node.js 24、npm 和 Python 3。测试只用本地静态页面，Playwright 拦截两个 API 并固定模型时钟。

```sh
npm ci
npm test
npx playwright install --with-deps chromium
npm run test:browser
```

已有兼容浏览器时可跳过安装，执行 `CHROMIUM_PATH=/usr/bin/chromium npm run test:browser`。截图复现需要先启动上述静态服务，再运行 `node tests/screenshots.mjs`，同样支持 CHROMIUM_PATH。测试的黄色标记由截图脚本添加，网站不含模拟模式。

详见[基线审查、开源复用与验收记录](docs/review.md)。本次未联网验收成功响应，未发布生产站点。

# 天气查询改版记录

## 入口基线（5b9dad9，Issue #1）

仓库只有一次提交，原有 day1_weather/index.html、script.js、style.css 和 .gitignore，无 README、测试、构建或 CI。原首页明确写的是过去一周，接口参数为 past_days=7 和 forecast_days=0，需保留其历史查询。

- 在 390 × 844 的触屏 Chromium 从 HTTP 首页进入，无点击时约 5.1 秒后开场 DOM 移除。原页面监听 resize，开场移除后监听仍在。搜索框只有 placeholder，输入和按钮均取消焦点轮廓。小屏 CSS 外层 media 未闭合。
- 输入“北京”回车后得到 Failed to fetch。本云环境 CONNECT 到地名和预报服务均为 403。Chart.js 和 Twemoji 在该浏览器也无法通过证书验证。保持网络策略和证书验证不变。
- 用测试响应模拟夜间冻雨（66）和缺失温度后，图片指向太阳，图表库不可用使结果整体消失，只显示 Chart is not defined。原逻辑会把 null 温度取整为 0，并使用浏览器而非城市日期。
- 原搜索固定 count=1，无法区分同名地点。请求无超时和过期响应保护。首要目标是快速选对地点、看到可理解的出门信息和可靠的失败恢复。收藏作为独立的 #2 处理。

## 实现依据与许可

- [Open-Meteo 预报](https://open-meteo.com/en/docs)与[地名查询](https://open-meteo.com/en/docs/geocoding-api)是协议依据。核对 [JSON 输出空值](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/Writer/JsonWriter.swift#L93-L170)和[逐日最大概率](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Controllers/VariableDaily.swift#L226-L231)。服务端 AGPL-3.0 源码仅用于理解响应，未引入。
- Home Assistant Core [2025.12.0，Apache-2.0](https://github.com/home-assistant/core/blob/2025.12.0/LICENSE.md) 的 [coordinator.py](https://github.com/home-assistant/core/blob/2025.12.0/homeassistant/components/open_meteo/coordinator.py#L44-L73)、[weather.py](https://github.com/home-assistant/core/blob/2025.12.0/homeassistant/components/open_meteo/weather.py#L103-L186)、[入口测试](https://github.com/home-assistant/core/blob/2025.12.0/tests/components/open_meteo/test_weather.py#L18-L46) 提供合并请求、按原时间下标读取可选值和固定时钟分别断言小时与日期的思路。[前端请求切换](https://github.com/home-assistant/frontend/blob/cb8a118a5801fe8e7ff15bc3960924edd437a320/src/panels/lovelace/cards/hui-weather-forecast-card.ts#L241-L285)启发过期请求保护。沿用浏览器静态架构，独立实现，没有复制其代码。
- 直接复用 [Bas Milius 的 Meteocons](https://github.com/basmilius/weather-icons/tree/5325227dd9faa6aaab6e562cc977a22b4cc07f8b)，npm @bybas/weather-icons@2.0.0，保留 [MIT 许可](../day1_weather/icons/LICENSE)。从 production/fill/all 取 clear-day、clear-night、partly-cloudy-day、partly-cloudy-night、overcast、fog、rain、drizzle、snow、thunderstorms-rain、sleet 和 not-available。移除 SMIL 动画并加深云层颜色，静态同源加载，避免外部图标依赖和无限动画。

## #1 验收

- 本地 Node 24 与 Chromium 156。干净安装后执行 npm test 和 Playwright。9 个单元场景覆盖时间和单位、地名、空值与零值、极昼极夜占位、夏令时、非整点时区、错误和天气码。14 个浏览器用例从 HTTP 入口启动，覆盖 1440 桌面、390 触摸模拟、320–1440 窄屏长地名和华氏三位数。页面不需要打包。CI 使用锁定版本和 Playwright 自带 Chromium。
- 手动复查页面截图，修正窄屏帆船与读数重叠，缩短搜索提示，调整焦点样式与单位按钮朗读名称。用触摸事件实滑小时轴，测试键盘消歧、18 时阵雨、切换降水柱图、20 时入夜、21 时晴夜、返回现在、逐日详情与历史。减动效模式无运行中的动画。axe 检查白天、夜间、地点选择和 390 触摸页面，范围为 WCAG 2.0/2.1 A、AA 自动规则。未做实体手机、其他浏览器或完整人工读屏认证。
- 逐日用服务端固定偏移分界，小时和日出日落用 IANA 时区。遇到回拨的重复时刻，按原顺序标 ①/②。日出日落跨日显示前日或次日。非整点时区若首尾某日未返回，仍按日期查找并留空。核查了服务端[小时和逐日时间窗口](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/ForecastapiQuery.swift#L448-L515)与[跨日日落测试](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/ZensunTests.swift#L105-L125)。请求 26 个小时样本，截取模型时刻之后 24 小时内的最多 24 个预报点。
- 未拦截的真实页面在本环境发起默认北京预报和“杭州”地名搜索，均返回 net::ERR_TUNNEL_CONNECTION_FAILED。curl 复核两个目的地均为 CONNECT 403。页面显示网络错误和重试按钮，不出现天气数值。未放宽访问策略，未请求用户位置。
- 正常路径、超时、竞态、缓存及 429 用 tests/fixtures.js 的合成协议响应测试。截图脚本仅在浏览器测试中增加“测试数据 · 非实时”提示。线上接口域名可访问后，还需在目标网络复核真实地点、单位、逐日和逐小时字段、CORS 及提供商限额。

## #2 本机收藏

主动收藏才写入 weather.saved.v1，按坐标去重。优先沿用原生 dialog 的焦点与 Esc 处理。移除条目后把焦点交给相邻操作或关闭按钮。列表上限 8 项，不自动淘汰。对损坏、无权限和超额的存储给出降级行为。使用同一浏览器存储事件更新其他标签页。

Playwright 通过真实按钮完成两地“朝阳”的收藏和重载、按坐标切换、移除、Esc 恢复焦点、损坏记录和存储禁用时继续查询、390 触屏和收藏面板 axe 抽查。仅保存 6 个公开地点字段。打开面板、收藏和移除没有附加 API 请求。

另用两个独立标签页检查上限和跨标签同步。6 个收藏场景分别通过。

## #4 降水时段定位

390 宽的浏览器一次显示约 5 个预报点。复用现有降水概率数组，优先找到接下来 6 小时内结束、概率已知且最高的一小时。向前减 3600 秒得到区间起点，两个端点再转当地时区。跨日标“次日”，夏令时切换窗口显示 GMT 偏移。即便数组漏掉某个时刻，也不向后扩大时间范围。温度曲线遇到断档会断开。窗口按页面时钟更新，切回前台也会检查时效，无轮询和额外请求。

借鉴 Weather Forecast Extended 固定提交 [7cc8086，MIT](https://github.com/Thyraz/weather-forecast-extended/blob/7cc8086bb2f7b093c921719e70725be1693e0afa/LICENSE.md) 的[小时轨道定位](https://github.com/Thyraz/weather-forecast-extended/blob/7cc8086bb2f7b093c921719e70725be1693e0afa/src/weather-forecast-extended.ts#L1803-L1843)、[区分概率与降水量](https://github.com/Thyraz/weather-forecast-extended/blob/7cc8086bb2f7b093c921719e70725be1693e0afa/src/components/wfe-hourly-list.ts#L188-L235)和[跨日标签测试](https://github.com/Thyraz/weather-forecast-extended/blob/7cc8086bb2f7b093c921719e70725be1693e0afa/tests/forecast-edge.test.mjs#L20-L53)。独立实现并加入键盘焦点、重复点击保护和夏令时回拨覆盖，未分发其源文件。

## 集成结果

在包含 #1、#2 和 #4 的分支上复跑通过 12 项 Node 测试和 22 项 Playwright 场景。第六小时在 390 宽设备上初始露出不足 1% 的边缘，点降水摘要后验证至少 98% 的目标进入视口、焦点正确、重复点击仍选中且没有额外天气请求。另覆盖时段缺值、全零、缓存过期与夏令时回拨。截长图时 Chromium 会重新吸附横向列表，截图脚本按完整页面高度调整后再确认选中的小时在视口内，避免预报时刻滑出图外。

## #7 逐日高低温对照

在 390 和 1440 宽度下展开明天后切换华氏度或降水图，原先的 aria-expanded 会从 true 变成 false。现在以地点和日期管理选择，切换单位和图表后仍展开原日期。预报和历史各保留一个展开项。详情仅在打开时生成，无额外请求。成功换城才清空，慢网与限流保留原对照。过当地午夜后参照日改用月日。

取 [Open-Meteo 逐日字段](https://open-meteo.com/en/docs) temperature_2m_min 和 temperature_2m_max。单日范围、跨日差值用未取整读数，华氏温差乘 1.8，最高最低温独立校验。缺端点、整段倒置时不画范围。两端相等用点表示。色彩之外同时写明升降与数值，关闭动效时直接显示结果。

交互参考 [WAI-ARIA 折叠面板](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/) 和 Radix UI Primitives [c86dc05，MIT](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/LICENSE) 的[单项状态](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/packages/react/accordion/src/accordion.tsx#L100-L155)、[键盘导航](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/packages/react/accordion/src/accordion.tsx#L267-L338)及[键盘和 axe 测试](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/packages/react/accordion/src/accordion.test.tsx#L34-L140)。使用原生按钮独立实现，未引入 React 或上游代码。

新增 3 项 Node 测试和 4 项 Playwright 场景，覆盖零下、缺值和倒置范围，触屏和键盘展开、单位切换、请求计数、429 重试及跨午夜。以合成响应在 320、360、390 宽度检查展开区和页面溢出，390 宽度抽查减动效与 axe，1440 宽度检查键盘与焦点。

## #8 选定出门时刻的天气

用合成响应把当地 18 时的体感、风速、相对湿度分别设为 15°C、31 km/h 和 96%，次日日出改为 04:52。改动前在 390 和 1440 宽度下选中该时刻会隐藏体感，详情仍显示当前的 12 km/h、62% 及当日 04:46。现在主读数与风湿来自同一时刻，日出日落按选中日期查找。切换到次日或返回现在时联动。选中时刻的摘要放在时间轴下方，不把时间格向下推。错单位、负风速、湿度越界、缺项和错长数组分别处理，不回填当前值。日出日落缺一项时保留另一项。

按 [Open-Meteo 官方字段](https://open-meteo.com/en/docs) 在原 26 小时窗口中加入 apparent_temperature、wind_speed_10m 和 relative_humidity_2m，三者都是该时刻的值。前一小时降水概率在旁边单独标记。当前、逐小时、逐日三组请求字段数合计从 17 增至 20，仍为一个 HTTP 请求。请按[官方用量说明](https://open-meteo.com/en/pricing)核实服务端计量，不能假设一次请求只扣一次额度。上游[计量实现](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Controllers/ForecastapiController.swift#L304-L313)供对照。

参考 Home Assistant Core [2025.12.0，Apache-2.0](https://github.com/home-assistant/core/blob/2025.12.0/LICENSE.md) 的[单时刻数据结构](https://github.com/home-assistant/core/blob/2025.12.0/homeassistant/components/openweathermap/coordinator.py#L184-L202)、[逐小时适配器](https://github.com/home-assistant/core/blob/2025.12.0/homeassistant/components/open_meteo/weather.py#L150-L186)与[天气实体预报测试](https://github.com/home-assistant/core/blob/2025.12.0/tests/components/open_meteo/test_weather.py#L18-L46)，沿用按时刻组织读数和分开校验单位的思路，自行实现，没有引入上游代码或第三方服务。

在 390 和 1440 宽度使用未拦截的真实入口重新请求默认天气并搜索杭州，两个域名均返回 net::ERR_TUNNEL_CONNECTION_FAILED。保留手动查询和重试，未出现天气数值或未捕获异常。成功、空值、零值和跨日切换通过 tests/departure.spec.js 的合成响应验证。

另用美国纽约 2026 年 11 月 1 日回拨样本验证两个 01:00 各自对应 15 与 24 km/h。首次测试错误地沿用了基准样本从午夜算起 4 小时 46 分的日出，却断言 06:46。页面按回拨后的时区正确显示 03:46。已给该用例明确输入 06:46（UTC−5）对应的绝对时刻，再检验时区转换。

## #10 出行时刻与白昼进度

复查 390 和 1440 宽度的入口，极昼、极夜与缺失事件原先均显示两条横线。按 [Open-Meteo 文档](https://open-meteo.com/en/docs)、上游 [cb8253f 的太阳事件计算](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/Solar/SunRiseSet.swift#L18-L55)和[极区测试](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/ZensunTests.swift#L144-L165)，先比较原始秒数。仅当日出等于该日 daily.time 且日落等于它或恰迟 86400 秒时，分别解释为极夜或极昼。普通事件相减得近似昼长，避免额外请求。没有使用受云量影响的 sunshine_duration，不把白昼算作实际晴天。

时长用绝对时刻，显示用当地时区，预报中心值来自模型或选中的小时。保留上一日事件，用相邻完整日出至日落区间覆盖凌晨出行，兼容[次日凌晨才日落](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/ZensunTests.swift#L105-L125)。不猜缺测区间，日落后若缺少下一次日出只说明已经日落。普通日期弧线中的实线和光点按时长比例定位，同时给出文字。弧线高度没有物理含义。

参考 [Rain 7b2ce68，MIT](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/LICENSE) 的[日出日落展示](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/lib/features/weather/presentation/widgets/astro_card.dart#L144-L176)、[时长测试](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/test/core/weather/time_index_helper_test.dart#L220-L238)，以及 [Cielo Weather Card df0613e，MIT](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/LICENSE) 的[事件定位](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/src/80-graph.js#L159-L168)和[边界测试](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/tests/astro.test.mjs#L30-L44)。独立绘制山色和弧线，未引入上游代码、外部字体或绘图库。

可用 tests/daylight.test.js 与 tests/daylight.spec.js 复现。覆盖相邻日期、极区标记、错序和缺测、夏令时跳时、光点几何位置、390 触摸、320 防溢出、1440 键盘与减动效。截图和成功场景均使用明确标记的测试数据。

## #11 小时轴焦点与翻页

同一个 Chromium 脚本在 390 与 1440 上从降水摘要开始按 Tab 到一周预报，未开启小时预览时由 26 次降为 2 次。选次日 13 时后切图重新进入，会回到 13 时。左移焦点到 12 时但尚未确认，此时推进 61 分钟使页面标记过期，焦点仍在 12 时，选中项仍是 13 时。翻页到看不见第一小时再点下方“返回现在”，该小时横向可见比例从 0 恢复到 100%。两个宽度各发出一次天气请求。上述场景用固定时钟与合成响应验证，自动回归见 tests/hour-focus.spec.js。

遵循 [WAI-ARIA 工具栏键盘模式](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/)和[移动 Tab 停靠点](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_roving_tabindex)。参考 Radix Primitives [c86dc05，MIT](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/LICENSE) 的[焦点与修饰键处理](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/packages/react/roving-focus/src/roving-focus-group.tsx#L462-L535)和[正反向 Tab 测试](https://github.com/radix-ui/primitives/blob/c86dc05ec93f24ef1a1475d551124abd7335365a/packages/react/roving-focus/src/roving-focus-group.test.tsx#L1019-L1084)，以原生按钮独立实现。没有小时数据时不提供空工具栏。逐日折叠面板仍允许逐个标题按 Tab 浏览。

## #14 在日期内拖动分时预报

在 390 和 1440 宽度下以当地 13:30 打开页面，原来的首页小时轴止于次日 13:00。展开次日只有日最高概率和温差，无法看明晚 21 时。现在保留首页的滚动 24 小时与未来 6 小时降水摘要，逐日日期下可独立查看分时曲线。选点同时更新天气、昼夜、气温、体感、10 米风速、2 米相对湿度和降水区间。区间起点按绝对时刻减 3600 秒，再分别转当地时间。温度断档不连线，只有一个样本时保留读数并禁用滑动。无样本明确提示，不借用邻日。

### 数据量与计量

按 [Open-Meteo 官方文档](https://open-meteo.com/en/docs)保留 past_days=7 与 forecast_days=7，独立设置 forecast_hours=170，未请求历史小时。核对了上游固定提交 [cb8253f 的时间窗口](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/ForecastapiQuery.swift#L448-L514)和[边界测试](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/ApiTests.swift#L48-L65)。七个普通日共 168 小时，给回拨与非整点偏移各留一个样本。按 UNIX 秒去重排序，取模型时刻之后的点，再按地点 IANA 日期分组，仅保留首页和七个预报日期需要的记录。首页与日期面板引用同一组读数。逐日汇总值仍直接来自服务端。缺值和断档不做插值。

| 固定 13:30 合成响应 | JSON 字节 | gzip 字节 |
| --- | ---: | ---: |
| 26 个小时样本 | 2592 | 913 |
| 170 个小时样本 | 6774 | 1654 |

同一合成响应截取后用 Node 24 的 JSON.stringify 与 gzipSync 测量，命令为 `node tests/forecast-size.mjs`。实际网络体积取决于供应商返回的数值、元数据和传输编码。单次选城仍只发一次天气 HTTP 请求，保留 6 个当前、7 个逐小时、7 个逐日变量。按固定版[控制器](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Controllers/ForecastapiController.swift#L301-L351)、[权重计算](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/Writer/ForecastApiResult.swift#L259-L279)和[计量测试](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/OutputformatTests.swift#L267-L317)，单地点默认模型下扩展前后预计均约为 2 个调用单位。未核实线上账单，实际以[用量说明](https://open-meteo.com/en/pricing)及[条款](https://open-meteo.com/en/terms)为准。免费端点仅供非商业使用，注意每分钟 600、每小时 5000 和每天 10000 的限制。只核查上游服务端行为，未复制服务端代码。

### 参考与验收

- 参考 [Cielo Weather Card df0613e，MIT](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/LICENSE) 的[按当地日期分组](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/src/90-card.js#L1499-L1511)和[跨时区测试](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/tests/card.test.mjs#L599-L616)。分时图选点和空值处理参考 [Rain 7b2ce68，MIT](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/LICENSE) 的[逐日详情交互](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/lib/features/weather/presentation/widgets/daily/daily_card_info.dart#L131-L157)与[曲线测试](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/test/features/weather/presentation/widgets/charts/hourly_chart_series_test.dart#L38-L63)。原生 range、SVG 与 CSS 独立实现，无新增前端依赖。
- 在未拦截的请求中，用页面同一套参数分别查询北京地名和北京天气。两个请求均在 CONNECT 阶段收到 403，应用未获得上游 JSON。未验证真实气象读数、线上计量或 CORS。没有转发到其他服务。
- 在固定时钟和合成响应中从首页搜索朝阳，选择辽宁省后展开明天，390 宽用触屏事件从 12 时拖到 21 时，1440 宽用键盘到达同一时刻。加载默认城市和切换地点各一次天气请求，地名查询一次，之后切时不再请求。收起恢复日期按钮焦点。另测 320 宽度、减动效、axe、单位切换、空值和零值、过期重绘、整日缺失及末日。
- 纽约 2026-11-01 的 1793509200 和 1793512800 两个时间戳在当地都是 01:00，测试赋予不同温度及降水概率，分别验证 00:00 GMT-4 至 01:00 GMT-4 和 01:00 GMT-4 至 01:00 GMT-5。加德满都 1793470500 为当地 11 月 1 日 00:00，降水区间从前日 23:00 开始。另测春季跳时与查塔姆群岛的 45 分钟偏移。
- [13 秒触屏录像](demos/day-planner.mp4)从 390×844 Chromium 实际采帧，统一调整为 13 秒，无声。黄色数据提示与触摸圈只在录制脚本中出现。截图与录像均采用合成数据。首次检查发现模拟小时峰值高于模拟日高，已经修正后续六天的测试样本并重新录制。生产页面始终直接读取 API 字段。

## #17 指定启动城市

在 390 触屏和 1440 桌面分别切到上海、收藏、重载。原来请求顺序是北京、上海、北京。主动设上海为默认后，两种宽度都变为北京、上海、上海。重载只查上海一次。设置时不打断原天气，不发网络请求。未指定时仍查北京。首次查询限流时展示所选地点，重试仍针对该地点。

原 weather.saved.v1 数组保留。旧六字段记录继续有效，只有主动选择的那条增加 startup 布尔标记。设新默认和移除旧标记一次写入，取消收藏的默认城市不会留下第二份坐标。多个标记、伪布尔值和无效地点不触发默认跳转。写入失败不显示保存成功，无存储能力时仍能手动查询。其他标签页仅同步收藏与默认标记。按同源 [storage 事件](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event)重读当前存储，操作前也重读，浏览器[不保证多标签页并发加锁](https://html.spec.whatwg.org/multipage/webstorage.html#introduction-15)。

参考 [Rain 7b2ce68，MIT](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/LICENSE) 的[移除与切换主城市](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/lib/features/cities/application/cities_notifier.dart#L367-L410)及[切主城市测试](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/test/features/cities/application/cities_notifier_test.dart#L277-L326)。本页新收藏放在首位，默认城市由独立操作指定，不随排序更改。另参考 [VueUse b8fdcac，MIT](https://github.com/vueuse/vueuse/blob/b8fdcabc74090631b4286038184dac128146ddb8/LICENSE) 的[事件过滤](https://github.com/vueuse/vueuse/blob/b8fdcabc74090631b4286038184dac128146ddb8/packages/core/useStorage/index.ts#L289-L300)和[异常存储测试](https://github.com/vueuse/vueuse/blob/b8fdcabc74090631b4286038184dac128146ddb8/packages/core/useStorage/index.test.ts#L422-L445)。独立实现，未引入运行库。

tests/startup.spec.js 通过真实 UI 验证两地同名、精确坐标、重载请求计数、移除和取消默认、旧版数据、存储禁用或写满、429 重试和多标签页。另查 390 触屏与 320 宽度溢出、键盘焦点、减少动效和 axe 自动规则。使用固定时钟和合成天气。

## #19 两地在同一时刻的天气

原收藏面板只能切城。新入口在已显示天气且另有可选收藏时出现。先选目的地再查询，复用主页面按坐标索引的有效缓存。仅未命中时为所选地点再发一次与首页相同的预报 HTTP 请求。变量与范围沿用 #14，按同一固定版本估算约增加 2 个计量单位。不会按整张收藏列表预取。选择、取消、切换、移除或关闭使用独立的 AbortController，迟到结果不能覆盖新选择。旧报告、缺测和无共同时间分开处理。

### 为什么两个相同的时间戳仍可能无法对比

核对 [Open-Meteo cb8253f 的偏移计算](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/ForecastapiQuery.swift#L389-L392)和[显示与读取范围](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Sources/App/Helper/ForecastapiQuery.swift#L448-L462)。该版本 hourlyDisplay 使用完整偏移，hourlyRead 用向零截断到小时的偏移。以下为源码推导和合成反例，未从线上取样。

| 地点 | 请求偏移 | 2027-01-15 12:30 UTC 对应的当地显示时刻 | 该版本读取的模型时刻 |
| --- | --- | --- | --- |
| 阿德莱德 | +10:30 | 23:00 | 13:00 UTC |
| 圣约翰斯 | −03:30 | 09:00 | 12:00 UTC |

两列显示戳都是 1800016200000 毫秒。只有两份报告经校验的 utc_offset_seconds 都是 3600 的整数倍，才进入精确毫秒配对。只保留晚于当前时间的共同预报时刻。该字段仅留在内存报告中。各地墙钟、跨日、夏令时回拨及前一小时降水区间仍按每个时刻的 IANA 规则格式化。不推算、改写时标或插值。同一有效时间也不保证两地来自同一批次或同一模型。

### 参考与复现

- [D3 Array 94d4541，ISC](https://github.com/d3/d3-array/blob/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4/LICENSE) 的[交集顺序](https://github.com/d3/d3-array/blob/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4/src/intersection.js#L3-L14)与[日期值测试](https://github.com/d3/d3-array/blob/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4/test/intersection-test.js#L8-L23)启发了按左列顺序查找相同时间键的实现。
- 参考 [Rain 7b2ce68，MIT](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/LICENSE) 的[城市列表](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/lib/features/cities/presentation/widgets/place_card_list.dart#L35-L102)与[组件测试](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/test/widgets/cities/cities_widgets_test.dart#L381-L428)处理城市加载与缺失。参考 [SWR 94befc9，MIT](https://github.com/vercel/swr/blob/94befc9df6bae22703f949d686e7bf1948e4d26d/LICENSE) 的[过时请求判定](https://github.com/vercel/swr/blob/94befc9df6bae22703f949d686e7bf1948e4d26d/src/index/use-swr.ts#L409-L440)及[请求键测试](https://github.com/vercel/swr/blob/94befc9df6bae22703f949d686e7bf1948e4d26d/test/use-swr-key.test.tsx#L155-L180)。独立实现，未复制上游代码或新增运行依赖。
- 按 README 启动测试环境。运行 `npm test` 与 `npm run test:browser -- tests/compare.spec.js tests/compare-offset.spec.js`。在合成时钟下测试 1440 键盘、390 触屏、320 宽度、减少动效、axe、慢请求、取消、429、超时、过期、跨标签移除和缓存。纽约 2026-11-01 两个 01:00 分别显示 GMT-4 与 GMT-5，测试气温 22° 与 19°，降水概率 11% 与 72%。对上述半小时时区反例，单城均可查，对比隐藏且温差清空。
- 另在 390×844 Chromium 触屏模拟中，从搜索入口收藏纽约并设为默认，回到北京再拖动至纽约 6 月 18 日 21:00。北京显示 6 月 19 日 09:00，两列区间分别为 08:00–09:00 和 20:00–21:00。两次天气请求均来自此前的单城查询。对比未改动收藏和默认标记。[手机](screens/cities-390.png)和[桌面](screens/cities-1440.png)截图展示同一天的另一组时刻。以上天气全部来自合成响应。
- 未拦截的北京地名、预报请求在当前环境仍为 CONNECT 403。没有收到服务端 JSON，真实数据、部署环境和线上配额未验证。

## #21 在逐日预报中找连续时段

原来的六小时摘要定位概率峰值，逐日图可查一个小时。即使全天最大小时概率很高，其他连续时段也可能较低。以 13:30 的合成样本为例，明日最大小时概率为 72%。按 30% 筛选后可选 09:00–16:00 与 19:00–22:00，逐小时最高分别为 28% 和 22%。点第二段定位 20:00，图中突出显示这三个小时的结束点。原有首页预览保持不变。

采用 [Open-Meteo 字段定义 5aae98b](https://github.com/open-meteo/open-meteo-website/blob/5aae98bc558c7a56a2aca1026ab33c9973a9277c/src/routes/en/docs/%2Bpage.svelte#L1944-L1951)。precipitation_probability 是前一小时降水量超过 0.1 mm 的概率。每个完整区间从结束时刻减去 3600 秒。起点不得早于当前时间和模型时间。逐点检查当地日期与钟点，跳过跨日、跳时或回拨导致的非连续墙钟区间。仅合并时间端点相接、数值已知且都符合条件的区间，保留长度至少两小时的完整段。30% 是产品的默认筛选值，用户还可选 10% 和 50%。不推算联合概率。该筛选只使用已有小时数据，不改变 #14 的请求范围与计量，不持久化筛选偏好。

- 参考 [xclim 9f7735c，Apache-2.0](https://github.com/Ouranosinc/xclim/blob/9f7735c60201fd222fc8bb491ec349e51ff3a0bd/LICENSE) 的[连续事件定义](https://github.com/Ouranosinc/xclim/blob/9f7735c60201fd222fc8bb491ec349e51ff3a0bd/src/xclim/compute/run_length.py#L1868-L1925)与[长短事件测试](https://github.com/Ouranosinc/xclim/blob/9f7735c60201fd222fc8bb491ec349e51ff3a0bd/tests/test_run_length.py#L769-L794)，按连续性分段后再检查最短持续时间。另核对 [Luxon f427515，MIT](https://github.com/moment/luxon/blob/f427515a38f6a671f8de663e6bcc040ed81f114e/LICENSE.md) 的[相邻区间合并](https://github.com/moment/luxon/blob/f427515a38f6a671f8de663e6bcc040ed81f114e/src/interval.js#L495-L520)和[边界测试](https://github.com/moment/luxon/blob/f427515a38f6a671f8de663e6bcc040ed81f114e/test/interval/many.test.js#L91-L111)。独立实现，未引入依赖或复制代码。
- 运行 `node --test tests/outing.test.js` 与 `npm run test:browser -- tests/outing.spec.js`。通过本地真实页面入口测试，天气和时钟使用合成数据。包含 1440 键盘搜索与切换、390/320 触屏、末日、深色模式、axe 和减动效。检查零值、缺失时间戳、未知概率、三档上限及无合适时段。打开页面跨整点或重回前台时重算，过期后隐藏，原来的气温预览和焦点保持可用。
- [390 截图](screens/outing-390.png)与[1440 截图](screens/outing-1440.png)展示同一组明晚时段。重现方式见 README 的 screenshots.mjs。没有进行线上天气或安全风险评估。

## #23 罗盘上的风从哪里吹来

原来只有风速，点选小时后仍无法区分西北风和东南风。现在风速图第一项是当前模型读数，随后按顺序显示首页的逐小时样本。首个间隔可能不足一小时。图柱从零起按本报告已知最大风速缩放，缺失小时不补样本。拖动或用方向键选择会同步首页天气、湿度、日照进度与选中小时。逐日面板和两地对比分别显示自己的来向。没有设备方向、定位或持久化。

### 来向和静风

核对 [Open-Meteo 文档 5aae98b](https://github.com/open-meteo/open-meteo-website/blob/5aae98bc558c7a56a2aca1026ab33c9973a9277c/src/routes/en/docs/%2Bpage.svelte#L1791-L1805)与[当前模型字段](https://github.com/open-meteo/open-meteo-website/blob/5aae98bc558c7a56a2aca1026ab33c9973a9277c/src/routes/en/docs/%2Bpage.svelte#L813-L815)。wind_direction_10m 是距地面 10 米的瞬时方向，单位为度。按正北起顺时针标示来向。风速为零时即使有方向值，也无法确定来向。[上游 cb8253f 测试](https://github.com/open-meteo/open-meteo/blob/cb8253f6b00bbf22edcbca460421ab85a434cae3/Tests/AppTests/MeteorologyTests.swift#L82-L89)中零矢量可返回 270°，正北可返回 360°。方向有效范围为闭区间 0 到 360。静风、缺测或单位错误时收起指针。小于 1 km/h 的正数保留一位小数，低于 0.1 km/h 时标为小于 0.1。未请求阵风，避免把前一小时的最大阵风当作瞬时风速。

- 参考 [Rain 7b2ce68，MIT](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/LICENSE) 的[八方位划分](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/lib/core/weather/message.dart#L79-L90)与[缺值和方向测试](https://github.com/darkmoonight/Rain/blob/7b2ce68c623d6e247d793eba56709af8f70a8d11/test/core/weather/message_test.dart#L46-L60)。另查 [Cielo Weather Card df0613e，MIT](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/LICENSE) 的[风向绘制](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/src/70-icons.js#L114-L115)和[传感器测试](https://github.com/fabioscarparo/cielo-weather-card/blob/df0613e1c40cde3db74d3773310929576c58894a/tests/sensors.test.mjs#L33-L39)。本页直接在来向标点，独立实现，未复制代码，未引入依赖。
- 当前和逐小时各增加一个字段。按 #14 核对的固定版本规则，单地点 7 个当前、8 个逐小时、7 个逐日字段，合计 22 个。天气 HTTP 请求数不变，估计每个地点由 2 增至 2.2 个调用单位，受[用量说明](https://open-meteo.com/en/pricing)和[条款](https://open-meteo.com/en/terms)约束。运行 `node tests/forecast-size.mjs`，同一 170 小时合成样本的 JSON 从 6774 增至 7498 字节，gzip 从 1654 增至 1739 字节。实际天气、传输大小和线上计量均未通过实网核验。
- 测试见 wind.test.js、weather.test.js、wind.spec.js、departure.spec.js 和 compare.spec.js。覆盖静风、0°/360°、未知值、短列、不同单位、微风、重复 01:00、单次跨北转动 10°、跨日键盘及触屏联动、减少动效与 axe。最初拖动会导致上方新增的返回按钮把滑杆下移 24 像素，修复后在 320、390、840、1440 宽下从当前到首个预报点及末端，控件纵坐标保持不变。
- [13 秒风向触屏实录](demos/wind.mp4)在 390×844 Chromium 录制，拖过正北、跨午夜到次日 01:00，再返回当前。仅一次天气请求。录制用合成时钟与合成天气，带有固定提示，未录音。检查初版时发现快速滑动时两个小时会短暂同时着色，已去除该处的背景过渡并重新录制。

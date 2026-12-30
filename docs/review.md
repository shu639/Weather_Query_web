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

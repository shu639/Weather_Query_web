// ============================================================
// 使用 Open-Meteo API — 完全免费，无需注册，无需 API Key
// 数据来源：https://open-meteo.com/
// ============================================================

// DOM
const intro = document.getElementById('intro');
const mainContent = document.getElementById('mainContent');
const cityInput = document.getElementById('cityInput');
const searchBtn = document.getElementById('searchBtn');
const errorMsg = document.getElementById('errorMsg');
const resultCard = document.getElementById('resultCard');
const loadingOverlay = document.getElementById('loadingOverlay');

let chart = null;
let introDone = false;

// ---- 入场动画 ----
(function initIntro() {
  const chars = document.querySelectorAll('.char');

  // 逐字错开动画
  chars.forEach((el, i) => {
    el.style.animationDelay = `${0.6 + i * 0.1}s`;
  });

  // 粒子背景
  initParticles();

  // 点击跳过
  intro.addEventListener('click', dismissIntro);

  // 自动结束
  const autoDelay = 600 + chars.length * 100 + 1200; // 最后一行播完 + 留白
  setTimeout(dismissIntro, autoDelay);
})();

function dismissIntro() {
  if (introDone) return;
  introDone = true;

  intro.classList.add('dismiss');
  mainContent.classList.add('visible');

  // 移除 DOM，释放资源
  setTimeout(() => {
    if (intro.parentNode) intro.remove();
  }, 800);
}

function initParticles() {
  const canvas = document.getElementById('particleCanvas');
  const ctx = canvas.getContext('2d');
  let w, h;
  const particles = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  // 生成粒子
  for (let i = 0; i < 40; i++) {
    particles.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.4 + 0.3,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      alpha: Math.random() * 0.5 + 0.1,
    });
  }

  function animate() {
    if (introDone) return;
    ctx.clearRect(0, 0, w, h);

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;

      // 边界反弹
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(180,180,220,${p.alpha})`;
      ctx.fill();
    }

    requestAnimationFrame(animate);
  }

  animate();
}

// ---- 初始化 ----
searchBtn.addEventListener('click', handleSearch);
cityInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

// ---- 主流程 ----
async function handleSearch() {
  const city = cityInput.value.trim();
  if (!city) {
    showError('请输入城市名称');
    return;
  }

  errorMsg.textContent = '';
  showLoading(true);

  try {
    // 1. 地理编码：城市名 → 经纬度
    const geo = await geocode(city);

    // 2. 获取过去 7 天历史温度 + 当前天气（一次请求完成）
    const weather = await fetchWeather(geo.lat, geo.lon);

    // 3. 渲染
    renderResult(geo, weather);
  } catch (err) {
    showError(err.message);
  } finally {
    showLoading(false);
  }
}

// ---- API 调用 ----
async function geocode(city) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh`;
  const res = await fetch(url);

  if (!res.ok) throw new Error('城市搜索请求失败');

  const data = await res.json();
  if (!data.results?.length) {
    throw new Error(`未找到城市 "${city}"，请检查拼写`);
  }

  const r = data.results[0];
  return {
    name: r.name || r.admin2 || city,
    country: r.country || '',
    lat: r.latitude,
    lon: r.longitude,
  };
}

async function fetchWeather(lat, lon) {
  // 获取过去 7 天每日最高/最低/平均温 + 当前天气
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean&current_weather=true&past_days=7&forecast_days=0&timezone=auto`;
  const res = await fetch(url);

  if (!res.ok) throw new Error('获取天气数据失败');

  const data = await res.json();

  const { daily, current_weather: cw } = data;

  const labels = daily.time.map((t) => {
    const d = new Date(t + 'T00:00:00');
    return `${d.getMonth() + 1}/${d.getDate()}`;
  });

  return {
    labels,
    highTemps: daily.temperature_2m_max,
    lowTemps: daily.temperature_2m_min,
    avgTemps: daily.temperature_2m_mean,
    currentTemp: Math.round(cw.temperature),
    currentDesc: weatherCodeToText(cw.weathercode),
    weatherCode: cw.weathercode,
  };
}

function weatherCodeToText(code) {
  const map = {
    0: '晴', 1: '大部晴', 2: '多云', 3: '阴',
    45: '雾', 48: '霜雾',
    51: '小雨', 53: '中雨', 55: '大雨',
    61: '小雨', 63: '中雨', 65: '大雨',
    71: '小雪', 73: '中雪', 75: '大雪',
    80: '阵雨', 81: '中阵雨', 82: '大阵雨',
    85: '小阵雪', 86: '大阵雪',
    95: '雷暴', 96: '雷暴+冰雹', 99: '强雷暴',
  };
  return map[code] || `天气代码 ${code}`;
}

// ---- 渲染 ----
function renderResult(geo, weather) {
  resultCard.classList.remove('hidden');

  // 城市名
  const cityDisplay = geo.country ? `${geo.name}, ${geo.country}` : geo.name;
  document.getElementById('cityName').textContent = cityDisplay;

  document.getElementById('currentDate').textContent = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  });

  // 当前温度
  document.getElementById('currentTemp').textContent = weather.currentTemp;
  document.getElementById('weatherDesc').textContent = weather.currentDesc;
  document.getElementById('weatherIcon').src = getWeatherIcon(weather.weatherCode);

  // 图表
  drawChart(weather);
}

function getWeatherIcon(code) {
  // 简单映射到 emoji 风格的 SVG icon
  const sunny = 'https://unpkg.com/@basemachina/weather-icons@1.0.0/icons/sun.svg';
  if (code <= 1) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/2600.svg';
  if (code === 2) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/26c5.svg';
  if (code === 3) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/2601.svg';
  if (code >= 45 && code <= 48) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/1f32b.svg';
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/1f327.svg';
  if (code >= 71 && code <= 86) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/1f328.svg';
  if (code >= 95) return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/26c8.svg';
  return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/2600.svg';
}

function drawChart(weather) {
  const ctx = document.getElementById('tempChart').getContext('2d');

  if (chart) chart.destroy();

  const createGradient = (r, g, b, alpha1, alpha2) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 320);
    grad.addColorStop(0, `rgba(${r},${g},${b},${alpha1})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},${alpha2})`);
    return grad;
  };

  chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: weather.labels,
      datasets: [
        {
          label: '最高温',
          data: weather.highTemps,
          borderColor: '#ff6b7b',
          backgroundColor: createGradient(255, 107, 123, 0.15, 0.01),
          fill: true,
          tension: 0.3,
          pointRadius: 5,
          pointBackgroundColor: '#ff6b7b',
        },
        {
          label: '平均温',
          data: weather.avgTemps,
          borderColor: '#7b8cff',
          backgroundColor: createGradient(123, 140, 255, 0.3, 0.02),
          fill: true,
          tension: 0.3,
          pointRadius: 5,
          pointBackgroundColor: '#7b8cff',
        },
        {
          label: '最低温',
          data: weather.lowTemps,
          borderColor: '#56ccf2',
          backgroundColor: createGradient(86, 204, 242, 0.15, 0.01),
          fill: true,
          tension: 0.3,
          pointRadius: 5,
          pointBackgroundColor: '#56ccf2',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: '#a0a0b8',
            usePointStyle: true,
            padding: 24,
            font: { size: 13 },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y}°C`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: '#a0a0b8' },
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
        },
        y: {
          ticks: {
            color: '#a0a0b8',
            callback: (v) => `${v}°`,
          },
          grid: { color: 'rgba(255, 255, 255, 0.06)' },
        },
      },
    },
  });
}

// ---- 辅助 ----
function showLoading(show) {
  loadingOverlay.classList.toggle('hidden', !show);
}

function showError(msg) {
  errorMsg.textContent = msg;
  resultCard.classList.add('hidden');
}

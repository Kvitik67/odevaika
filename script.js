'use strict';

/* =========================================================
   «Одевайка» — вся логика сайта в одном файле.

   Содержание:
   1. Настройки и переменные.
   2. Запуск и вкладки.
   3. Поиск города.
   4. Загрузка погоды.
   5. Отрисовка прогноза.
   6. Что надеть.
   7. Даты, время и температура.
   8. Запасной демо-прогноз.
   9. Вспомогательные функции.
   ========================================================= */


/* ===== 1. НАСТРОЙКИ И ПЕРЕМЕННЫЕ ===== */

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

const DEFAULT_CITY = {
  name: 'Казань',
  admin1: 'Татарстан',
  country: 'Россия',
  latitude: 55.7961,
  longitude: 49.1064
};

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WEEKDAYS_FULL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

// Коды погоды из документации Open-Meteo (WMO Weather interpretation codes).
const WEATHER_INFO = {
  0: { text: 'Ясно', icon: '☀️' },
  1: { text: 'Почти ясно', icon: '🌤️' },
  2: { text: 'Переменная облачность', icon: '⛅' },
  3: { text: 'Облачно', icon: '☁️' },
  45: { text: 'Туман', icon: '🌫️' },
  48: { text: 'Туман с изморозью', icon: '🌫️' },
  51: { text: 'Слабая морось', icon: '🌦️' },
  53: { text: 'Морось', icon: '🌦️' },
  55: { text: 'Сильная морось', icon: '🌦️' },
  56: { text: 'Ледяная морось', icon: '🌧️' },
  57: { text: 'Сильная ледяная морось', icon: '🌧️' },
  61: { text: 'Небольшой дождь', icon: '🌧️' },
  63: { text: 'Дождь', icon: '🌧️' },
  65: { text: 'Сильный дождь', icon: '🌧️' },
  66: { text: 'Ледяной дождь', icon: '🌧️' },
  67: { text: 'Сильный ледяной дождь', icon: '🌧️' },
  71: { text: 'Небольшой снег', icon: '🌨️' },
  73: { text: 'Снег', icon: '❄️' },
  75: { text: 'Сильный снег', icon: '❄️' },
  77: { text: 'Снежные зёрна', icon: '🌨️' },
  80: { text: 'Небольшой ливень', icon: '🌦️' },
  81: { text: 'Ливень', icon: '🌧️' },
  82: { text: 'Сильный ливень', icon: '⛈️' },
  85: { text: 'Небольшой снегопад', icon: '🌨️' },
  86: { text: 'Сильный снегопад', icon: '❄️' },
  95: { text: 'Гроза', icon: '⛈️' },
  96: { text: 'Гроза с градом', icon: '⛈️' },
  99: { text: 'Сильная гроза с градом', icon: '⛈️' }
};

const SNOWY_CODES = [71, 73, 75, 77, 85, 86];

// Переменные, которые меняются, пока сайт открыт.
let city = DEFAULT_CITY;
let weather = null;      // { current: {...}, daily: [...], updatedAt: '14:30', isDemo: false }
let selectedDay = 0;     // номер выбранного дня в массиве weather.daily
let isLoadingWeather = false;
let isSearchingCity = false;


/* ===== 2. ЗАПУСК И ВКЛАДКИ ===== */

document.addEventListener('DOMContentLoaded', start);

function start() {
  setupTabs();
  setupSearch();

  document.getElementById('refreshBtn').addEventListener('click', refreshWeather);

  // Загружаем погоду для Казани. true = если интернета нет,
  // можно показать запасной демо-прогноз.
  loadWeather(city, true);
}

function setupTabs() {
  const tabs = document.querySelectorAll('.tab');

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      // Подсвечиваем вкладку, по которой только что щёлкнули.
      tabs.forEach(function (otherTab) {
        otherTab.classList.remove('active');
      });
      tab.classList.add('active');
    });
  });
}


/* ===== 3. ПОИСК ГОРОДА ===== */

function setupSearch() {
  const form = document.getElementById('searchForm');
  const input = document.getElementById('cityInput');

  form.addEventListener('submit', function (event) {
    event.preventDefault(); // чтобы страница не перезагружалась

    if (isLoadingWeather || isSearchingCity) {
      return;
    }

    const query = input.value.trim();

    if (query.length < 2) {
      setStatus('Введите название города — хотя бы две буквы.', 'error');
      input.focus();
      return;
    }

    isSearchingCity = true;
    updateButtons();
    setStatus('🔎 Ищу город «' + query + '»…', 'loading');

    const url = GEOCODING_URL
      + '?name=' + encodeURIComponent(query)
      + '&count=1&language=ru&format=json';

    fetch(url)
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Сервер поиска ответил ошибкой ' + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        isSearchingCity = false;
        updateButtons();

        if (!data.results || data.results.length === 0) {
          setStatus('❌ Город «' + query + '» не найден. Проверьте написание или попробуйте написать название по-английски.', 'error');
          return;
        }

        const found = data.results[0];
        const newCity = {
          name: found.name,
          admin1: found.admin1 || '',
          country: found.country || '',
          latitude: found.latitude,
          longitude: found.longitude
        };

        input.value = '';
        loadWeather(newCity, false);
      })
      .catch(function (error) {
        isSearchingCity = false;
        updateButtons();
        console.warn('Ошибка поиска города:', error);
        setStatus('❌ Не получилось найти город. Проверьте интернет и попробуйте ещё раз.', 'error');
      });
  });
}


/* ===== 4. ЗАГРУЗКА ПОГОДЫ ===== */

function loadWeather(cityToLoad, allowDemoFallback) {
  if (isLoadingWeather) {
    return;
  }

  isLoadingWeather = true;
  updateButtons();
  setStatus('⏳ Загружаю прогноз для города ' + cityToLoad.name + '…', 'loading');

  const url = FORECAST_URL
    + '?latitude=' + cityToLoad.latitude
    + '&longitude=' + cityToLoad.longitude
    + '&current=temperature_2m,weather_code'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,wind_gusts_10m_max'
    + '&timezone=auto&forecast_days=7';

  fetch(url)
    .then(function (response) {
      if (!response.ok) {
        throw new Error('Сервер погоды ответил ошибкой ' + response.status);
      }
      return response.json();
    })
    .then(function (data) {
      if (!data.daily || !Array.isArray(data.daily.time) || data.daily.time.length === 0) {
        throw new Error('В ответе сервера нет прогноза');
      }

      city = cityToLoad;
      weather = convertApiWeather(data);
      selectedDay = 0;

      isLoadingWeather = false;
      updateButtons();
      renderAll();
      setStatus('✅ Прогноз обновлён в ' + weather.updatedAt + ' · ' + getCityLabel(city), 'ok');
    })
    .catch(function (error) {
      console.warn('Ошибка загрузки погоды:', error);

      isLoadingWeather = false;
      updateButtons();

      if (allowDemoFallback) {
        // Интернета нет — показываем готовый демо-прогноз,
        // чтобы сайт всё равно был полезен.
        city = DEFAULT_CITY;
        weather = getDemoWeather();
        selectedDay = 0;
        renderAll();
        setStatus('⚠️ Не получилось связаться с интернетом. Показываю запасной демо-прогноз для Казани.', 'warn');
      } else if (weather) {
        setStatus('❌ Не удалось загрузить новый прогноз. Оставил прошлый вариант.', 'error');
      } else {
        setStatus('❌ Не удалось загрузить прогноз. Проверьте интернет и нажмите «Обновить».', 'error');
      }
    });
}

function refreshWeather() {
  // Если сейчас показан демо-прогноз и интернет всё ещё не работает,
  // пусть снова включится демо-режим. Настоящий прогноз не подменяем.
  loadWeather(city, !!(weather && weather.isDemo));
}

function convertApiWeather(data) {
  const d = data.daily;
  const current = data.current || {};

  const daily = d.time.map(function (dateStr, index) {
    const windDegrees = d.wind_direction_10m_dominant
      ? (Number(d.wind_direction_10m_dominant[index]) || 0)
      : 0;

    return {
      date: dateStr,
      code: typeof d.weather_code[index] === 'number' ? d.weather_code[index] : 3,
      tmax: roundNumber(d.temperature_2m_max[index]),
      tmin: roundNumber(d.temperature_2m_min[index]),
      feelsMax: roundNumber(d.apparent_temperature_max ? d.apparent_temperature_max[index] : d.temperature_2m_max[index]),
      feelsMin: roundNumber(d.apparent_temperature_min ? d.apparent_temperature_min[index] : d.temperature_2m_min[index]),
      rain: roundNumber(d.precipitation_probability_max ? d.precipitation_probability_max[index] : 0),
      wind: roundNumber(d.wind_speed_10m_max[index]),
      windDir: windDirectionName(windDegrees),
      gusts: roundNumber(d.wind_gusts_10m_max ? d.wind_gusts_10m_max[index] : d.wind_speed_10m_max[index])
    };
  });

  return {
    current: {
      temp: roundNumber(current.temperature_2m),
      code: typeof current.weather_code === 'number' ? current.weather_code : daily[0].code
    },
    daily: daily,
    // Время берём по часам пользователя, чтобы «обновлено в 06:30»
    // совпадало с его собственными часами.
    updatedAt: toTimeString(new Date()),
    isDemo: false
  };
}

function roundNumber(value) {
  return (typeof value === 'number' && Number.isFinite(value)) ? Math.round(value) : 0;
}

function windDirectionName(degrees) {
  // 8 направлений: север, северо-восток, восток и так далее.
  const directions = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
  return directions[Math.round(degrees / 45) % 8];
}

function getWeatherInfo(code) {
  return WEATHER_INFO[code] || { text: 'Облачно', icon: '☁️' };
}

function getCityLabel(cityObject) {
  const region = cityObject.admin1 && cityObject.admin1 !== cityObject.name
    ? cityObject.admin1
    : cityObject.country;

  return region ? cityObject.name + ', ' + region : cityObject.name;
}


/* ===== 5. ОТРИСОВКА ПРОГНОЗА ===== */

function renderAll() {
  if (!weather) {
    return;
  }

  renderHeader();
  renderForecast();
  renderClothesPanel();
}

function renderHeader() {
  const info = getWeatherInfo(weather.current.code);

  document.getElementById('headerCity').textContent = getCityLabel(city);
  document.getElementById('headerTemp').textContent = formatTemp(weather.current.temp) + ' ' + info.icon;
  document.title = formatTemp(weather.current.temp) + ' · ' + city.name + ' — Одевайка';
}

function renderForecast() {
  const list = document.getElementById('forecastList');

  document.getElementById('rangeLabel').textContent =
    formatRange(weather.daily) + (weather.isDemo ? ' · ДЕМО' : '');

  let html = '';

  weather.daily.forEach(function (day, index) {
    const info = getWeatherInfo(day.code);
    const items = getClothesAdvice(day);
    const dateObject = parseDateString(day.date);
    const diff = daysFromToday(day.date);
    const isSelected = index === selectedDay;

    let tag = '';
    if (diff === 0) {
      tag = '<span class="tag">сегодня</span>';
    } else if (diff === 1) {
      tag = '<span class="tag tag-tomorrow">завтра</span>';
    }

    const ariaLabel = info.text + ', от ' + formatTemp(day.tmin) + ' до ' + formatTemp(day.tmax)
      + '. Нажмите, чтобы увидеть, что надеть в этот день.';

    html += `
      <article class="day-card${isSelected ? ' selected' : ''}"
        data-index="${index}" ${index === 0 ? 'id="today"' : ''}
        tabindex="0" role="button"
        aria-pressed="${isSelected}" aria-label="${ariaLabel}">

        <div class="day-top">
          <div class="day-date">
            <span class="day-name">${WEEKDAYS_SHORT[dateObject.getDay()]}</span>
            <span class="day-num">${formatShortDate(day.date)}</span>
          </div>
          <div class="day-icon" aria-hidden="true">${info.icon}</div>
          <div class="day-temp"><b>${formatTemp(day.tmax)}</b><span>/ ${formatTemp(day.tmin)}</span></div>
          <div class="day-rain" title="Вероятность осадков">💧 ${day.rain}%</div>
        </div>

        <div class="day-desc">${info.text} ${tag}</div>

        <div class="day-details">
          <div class="detail"><span>Ощущается днём</span><b>${formatTemp(day.feelsMax)}</b></div>
          <div class="detail"><span>Ветер</span><b>${day.windDir} ${day.wind} км/ч</b></div>
          <div class="detail"><span>Ощущается ночью</span><b>${formatTemp(day.feelsMin)}</b></div>
          <div class="detail"><span>Порывы ветра</span><b>${day.gusts} км/ч</b></div>
        </div>

        <div class="day-clothes">
          <span class="cloth-icon" aria-hidden="true">👕</span>
          <span><b>Что надеть:</b> ${items.join(', ')}</span>
        </div>
      </article>`;
  });

  list.innerHTML = html;

  // После вставки HTML заново вешаем обработчики на карточки.
  list.querySelectorAll('.day-card').forEach(function (card) {
    card.addEventListener('click', function () {
      selectDay(Number(card.getAttribute('data-index')));
    });

    card.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectDay(Number(card.getAttribute('data-index')));
      }
    });
  });
}

function selectDay(index) {
  if (!weather || index < 0 || index >= weather.daily.length) {
    return;
  }

  selectedDay = index;

  document.querySelectorAll('.day-card').forEach(function (card, cardIndex) {
    card.classList.toggle('selected', cardIndex === index);
    card.setAttribute('aria-pressed', cardIndex === index ? 'true' : 'false');
  });

  renderClothesPanel();
}


/* ===== 6. ЧТО НАДЕТЬ ===== */

function getClothesAdvice(day) {
  // Подбираем одежду по дневной ощущаемой температуре.
  const feelsLike = day.feelsMax;
  let items = [];

  if (feelsLike <= -12) {
    items = ['пуховик', 'тёплые штаны', 'шапка', 'шарф', 'перчатки', 'зимние сапоги'];
  } else if (feelsLike <= -3) {
    items = ['зимняя куртка', 'шапка', 'перчатки', 'тёплые носки'];
  } else if (feelsLike <= 4) {
    items = ['тёплая куртка', 'свитер или кофта', 'шапка или капюшон'];
  } else if (feelsLike <= 11) {
    items = ['куртка или тренч', 'кофта', 'джинсы или плотные брюки'];
  } else if (feelsLike <= 19) {
    items = ['ветровка или худи', 'футболка', 'удобные брюки'];
  } else if (feelsLike <= 26) {
    items = ['футболка', 'лёгкие брюки или шорты', 'кроссовки'];
  } else {
    items = ['лёгкая футболка', 'шорты', 'головной убор', 'солнцезащитные очки'];
  }

  // Обещают дождь или снег — добавляем защиту от осадков.
  if (day.rain >= 40) {
    if (SNOWY_CODES.indexOf(day.code) !== -1) {
      items.push('непромокаемая обувь');
    } else {
      items.push('зонт или дождевик');
    }
  }

  // Сильный ветер — советуем капюшон.
  if (day.wind >= 15) {
    items.push('куртка с капюшоном от ветра');
  }

  // Днём может быть тепло, а утром холодно — предупреждаем отдельно.
  if (day.feelsMin <= -10 && feelsLike > -3) {
    items.push('на утро — шапку');
  }

  return items;
}

function renderClothesPanel() {
  if (!weather) {
    return;
  }

  const day = weather.daily[selectedDay];
  const items = getClothesAdvice(day);
  const info = getWeatherInfo(day.code);

  document.getElementById('clothesDate').textContent = formatFriendlyDate(day.date);
  document.getElementById('clothesWeather').textContent =
    info.icon + ' ' + info.text
    + ' · днём ' + formatTemp(day.tmax) + ', ощущается как ' + formatTemp(day.feelsMax)
    + ' · ветер ' + day.wind + ' км/ч';

  document.getElementById('clothesList').innerHTML = items
    .map(function (item) {
      return '<li>' + escapeHTML(item) + '</li>';
    })
    .join('');
}


/* ===== 7. ДАТЫ, ВРЕМЯ И ТЕМПЕРАТУРА ===== */

function pad2(number) {
  return number < 10 ? '0' + number : String(number);
}

function toDateString(dateObject) {
  return dateObject.getFullYear() + '-' + pad2(dateObject.getMonth() + 1) + '-' + pad2(dateObject.getDate());
}

function toTimeString(dateObject) {
  return pad2(dateObject.getHours()) + ':' + pad2(dateObject.getMinutes());
}

function parseDateString(dateString) {
  const parts = dateString.split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function daysFromToday(dateString) {
  const oneDay = 24 * 60 * 60 * 1000;
  const date = parseDateString(dateString);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - today.getTime()) / oneDay);
}

function formatShortDate(dateString) {
  const parts = dateString.split('-');
  return parts[2] + '.' + parts[1];
}

function formatRange(days) {
  if (!days || days.length === 0) {
    return '';
  }

  const first = parseDateString(days[0].date);
  const last = parseDateString(days[days.length - 1].date);

  return (first.getDate() + ' ' + MONTHS[first.getMonth()]
    + ' — '
    + last.getDate() + ' ' + MONTHS[last.getMonth()]).toUpperCase();
}

function formatFriendlyDate(dateString) {
  const date = parseDateString(dateString);
  const diff = daysFromToday(dateString);
  const tail = date.getDate() + ' ' + MONTHS[date.getMonth()];

  if (diff === 0) {
    return 'сегодня, ' + tail;
  }
  if (diff === 1) {
    return 'завтра, ' + tail;
  }
  return WEEKDAYS_FULL[date.getDay()] + ', ' + tail;
}

function formatTemp(value) {
  // Красивый минус: не дефис, а знак «−».
  return String(Math.round(value)).replace('-', '−') + '°';
}


/* ===== 8. ЗАПАСНОЙ ДЕМО-ПРОГНОЗ ===== */

function getDemoWeather() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const month = today.getMonth();

  // Зима — декабрь, январь, февраль. В остальное время показываем тёплый вариант.
  const isWinter = (month === 11 || month <= 1);

  const winterPatterns = [
    { code: 3,  tmax: -5, tmin: -11, feelsMax: -10, feelsMin: -16, rain: 20, wind: 13, windDir: 'ЮЗ', gusts: 26 },
    { code: 71, tmax: -7, tmin: -13, feelsMax: -12, feelsMin: -18, rain: 70, wind: 17, windDir: 'З',  gusts: 31 },
    { code: 2,  tmax: -8, tmin: -15, feelsMax: -13, feelsMin: -20, rain: 15, wind: 10, windDir: 'СЗ', gusts: 19 },
    { code: 3,  tmax: -6, tmin: -12, feelsMax: -11, feelsMin: -17, rain: 25, wind: 9,  windDir: 'С',  gusts: 17 },
    { code: 73, tmax: -3, tmin: -8,  feelsMax: -8,  feelsMin: -13, rain: 65, wind: 16, windDir: 'Ю',  gusts: 29 },
    { code: 1,  tmax: -4, tmin: -9,  feelsMax: -9,  feelsMin: -14, rain: 10, wind: 8,  windDir: 'ЮЗ', gusts: 15 },
    { code: 61, tmax: 1,  tmin: -3,  feelsMax: -3,  feelsMin: -7,  rain: 60, wind: 12, windDir: 'ЮВ', gusts: 22 }
  ];

  const summerPatterns = [
    { code: 2,  tmax: 23, tmin: 14, feelsMax: 23, feelsMin: 13, rain: 20, wind: 9,  windDir: 'Ю',  gusts: 16 },
    { code: 0,  tmax: 26, tmin: 16, feelsMax: 27, feelsMin: 15, rain: 5,  wind: 7,  windDir: 'ЮВ', gusts: 12 },
    { code: 1,  tmax: 25, tmin: 15, feelsMax: 25, feelsMin: 14, rain: 15, wind: 11, windDir: 'ЮЗ', gusts: 19 },
    { code: 61, tmax: 19, tmin: 12, feelsMax: 18, feelsMin: 11, rain: 75, wind: 14, windDir: 'З',  gusts: 24 },
    { code: 3,  tmax: 20, tmin: 11, feelsMax: 19, feelsMin: 10, rain: 35, wind: 12, windDir: 'СЗ', gusts: 21 },
    { code: 0,  tmax: 24, tmin: 13, feelsMax: 24, feelsMin: 12, rain: 5,  wind: 8,  windDir: 'С',  gusts: 15 },
    { code: 2,  tmax: 25, tmin: 15, feelsMax: 26, feelsMin: 14, rain: 20, wind: 10, windDir: 'Ю',  gusts: 17 }
  ];

  const patterns = isWinter ? winterPatterns : summerPatterns;

  const daily = patterns.map(function (pattern, index) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + index);

    return {
      date: toDateString(date),
      code: pattern.code,
      tmax: pattern.tmax,
      tmin: pattern.tmin,
      feelsMax: pattern.feelsMax,
      feelsMin: pattern.feelsMin,
      rain: pattern.rain,
      wind: pattern.wind,
      windDir: pattern.windDir,
      gusts: pattern.gusts
    };
  });

  return {
    current: {
      temp: patterns[0].tmax - 1,
      code: patterns[0].code
    },
    daily: daily,
    updatedAt: toTimeString(now),
    isDemo: true
  };
}


/* ===== 9. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ===== */

function updateButtons() {
  const busy = isLoadingWeather || isSearchingCity;

  const refreshButton = document.getElementById('refreshBtn');
  const searchButton = document.getElementById('searchBtn');

  refreshButton.disabled = busy;
  searchButton.disabled = busy;

  refreshButton.textContent = isLoadingWeather ? '⏳ Загружаю…' : '🔄 Обновить';
  searchButton.textContent = isSearchingCity ? 'Ищу…' : 'Найти';
}

function setStatus(text, type) {
  const statusLine = document.getElementById('statusLine');
  statusLine.textContent = text;
  statusLine.className = 'status-line' + (type ? ' ' + type : '');
}

// Защита от «плохого» текста, если в нём вдруг окажутся символы < > и кавычки.
function escapeHTML(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

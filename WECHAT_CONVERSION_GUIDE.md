# Panduan Konversi Aqua Guardian ke WeChat Mini Program (微信小程序)

Frontend **Aqua Guardian** ini telah dirancang secara khusus dengan pendekatan *Mini-Program-First Architecture*. Pola penulisan kode, penamaan class, pemisahan state management (`data`), dan struktur halaman sengaja diselaraskan dengan arsitektur resmi **WeChat Mini Program** (`WXML`, `WXSS`, `JS`, `JSON`).

Dokumen ini memandu Anda langkah demi langkah untuk memindahkan kode ini ke proyek **WeChat DevTools (微信开发者工具)**.

---

## 1. Perbandingan Struktur Proyek

| Web Frontend Aqua Guardian | WeChat Mini Program Target | Keterangan |
| :--- | :--- | :--- |
| `index.html` | `pages/dashboard/index.wxml` | Template & Komponen visual |
| `css/app.css` | `app.wxss` | Styling global & tema |
| `css/dashboard.css` + `css/components.css` | `pages/dashboard/index.wxss` | Styling spesifik halaman dashboard |
| `js/app.js` | `pages/dashboard/index.js` | Logika `Page({ data, methods })` |
| `js/mockData.js` | `utils/mockData.js` | Modul data IoT & konstanta sensor |
| `js/utils.js` | `utils/util.js` | Modul helper & kalkulasi WQI |
| - | `app.json` | Konfigurasi routing & Tab Bar WeChat |

---

## 2. Pemetaan Sintaks HTML ke WXML

WeChat Mini Program menggunakan bahasa markup **WXML (WeiXin Markup Language)**. Berikut tabel konversi elemen:

| Tag HTML | Tag WXML | Catatan Konversi |
| :--- | :--- | :--- |
| `<div class="...">` | `<view class="...">` | Kontainer flex/block standar |
| `<span>` / `<p>` / `<h4>` | `<text class="...">` | Elemen teks inline/blok |
| `onclick="App.onSensorCardClick('ph')"` | `bindtap="onSensorCardClick" data-param="ph"` | Event handler klik |
| `class="sensor-card ${status}"` | `class="sensor-card {{item.status}}"` | Data-binding kumis `{{ }}` |
| InnerHTML loop JS | `<view wx:for="{{sensorList}}" wx:key="id">` | Direct list rendering bawaan |
| Tab hide/show | `wx:if="{{activeTab === 'dashboard'}}"` | Conditional rendering |

---

## 3. Konfigurasi `app.json` (Tab Bar Bawaan WeChat)

Di WeChat Mini Program, bilah navigasi bawah (`bottom tab bar`) dapat dikonfigurasikan langsung melalui `app.json` tanpa perlu kode HTML manual:

```json
{
  "pages": [
    "pages/dashboard/index",
    "pages/detail/index",
    "pages/alerts/index",
    "pages/guide/index",
    "pages/settings/index"
  ],
  "window": {
    "navigationBarBackgroundColor": "#091e3a",
    "navigationBarTitleText": "Aqua Guardian",
    "navigationBarTextStyle": "white",
    "backgroundColor": "#f8fafc"
  },
  "tabBar": {
    "color": "#64748b",
    "selectedColor": "#0284c7",
    "backgroundColor": "#ffffff",
    "borderStyle": "black",
    "list": [
      {
        "pagePath": "pages/dashboard/index",
        "text": "Dashboard",
        "iconPath": "assets/icons/tab_dash.png",
        "selectedIconPath": "assets/icons/tab_dash_active.png"
      },
      {
        "pagePath": "pages/detail/index",
        "text": "Detail",
        "iconPath": "assets/icons/tab_chart.png",
        "selectedIconPath": "assets/icons/tab_chart_active.png"
      },
      {
        "pagePath": "pages/alerts/index",
        "text": "Alerts",
        "iconPath": "assets/icons/tab_alert.png",
        "selectedIconPath": "assets/icons/tab_alert_active.png"
      },
      {
        "pagePath": "pages/guide/index",
        "text": "Panduan",
        "iconPath": "assets/icons/tab_guide.png",
        "selectedIconPath": "assets/icons/tab_guide_active.png"
      }
    ]
  }
}
```

---

## 4. Konversi CSS ke WXSS (Unit `rpx`)

WeChat Mini Program memperkenalkan unit responsif **`rpx` (responsive pixel)**:
- Lebar layar iPhone 6/7/8/X secara standar adalah **750rpx** (375px).
- Rumus cepat: `1px = 2rpx`.

Contoh konversi `css/dashboard.css` ke `index.wxss`:

```css
/* Versi CSS Web */
.sensor-card {
  padding: 16px;
  border-radius: 14px;
}
.sensor-value {
  font-size: 2.1rem; /* ~33px */
}

/* Versi WXSS WeChat Mini Program */
.sensor-card {
  padding: 32rpx;
  border-radius: 28rpx;
}
.sensor-value {
  font-size: 66rpx;
}
```

> **Catatan WXSS:** WeChat Mini Program tidak mendukung selector universal `* { ... }`. Definisikan gaya default langsung pada selector `page`.

---

## 5. Konversi State Logic (`app.js` ke `index.js`)

Struktur `App.data` dan `App.setData()` pada web frontend ini sudah **100% identik** dengan signature WeChat Mini Program:

```javascript
// pages/dashboard/index.js
const MockData = require('../../utils/mockData.js');
const Utils = require('../../utils/util.js');

Page({
  data: {
    selectedPondId: 'pond-1',
    dashboardChartParam: 'ph',
    currentPond: null,
    sensorList: [],
    wqi: { score: 88, label: 'Kondisi Prima', color: '#10b981' }
  },

  onLoad() {
    this.initPondData();
    this.startLiveSimulation();
  },

  onUnload() {
    if (this.timer) clearInterval(this.timer);
  },

  initPondData() {
    const pond = MockData.ponds[0];
    this.setData({
      currentPond: pond,
      sensorList: this.buildSensorList(pond)
    });
  },

  // Event handler bindtap dari WXML
  onSensorCardClick(e) {
    const paramKey = e.currentTarget.dataset.param;
    wx.navigateTo({
      url: `/pages/detail/index?param=${paramKey}`
    });
  },

  startLiveSimulation() {
    this.timer = setInterval(() => {
      // Sama persis dengan logika triggerSingleSimulationTick()
      const pond = this.data.currentPond;
      pond.currentData.ph = Utils.jitter(pond.currentData.ph, 0.04, 5.0, 10.0);
      
      this.setData({
        currentPond: pond,
        sensorList: this.buildSensorList(pond)
      });
    }, 3500);
  }
});
```

---

## 6. Visualisasi Grafik di WeChat Mini Program

Pada lingkungan browser biasa, kita menggunakan pustaka `Chart.js` pada tag `<canvas>`.
Di WeChat Mini Program, tag `<canvas>` menggunakan Canvas Context WeChat (`wx.createCanvasContext`).

Pilihan library grafik paling populer dan mulus di WeChat Mini Program:
1. **`echarts-for-weixin` (Resmi dari Apache ECharts)**:
   - Menggunakan komponen `<ec-canvas id="mychart-dom" canvas-id="mychart" ec="{{ ec }}"></ec-canvas>`.
   - Konfigurasi objek opsi kurva garis (xAxis, yAxis, series) hampir sama persis dengan opsi grafik di `js/charts.js`.
2. **`wx-charts`**:
   - Pustaka grafik yang sangat ringan (< 30 KB), sangat cepat untuk aplikasi mobile.

---

## 7. Keunggulan Desain Ini
- **Komponen Card Terisolasi:** Tampilan kartu sensor tidak bergantung pada framework berat (Zero Dependencies).
- **Format Flexbox Kompatibel:** Semua layout menggunakan flexbox standar yang dirender sempurna oleh engine rendering WeChat (XWeb / Blink).
- **Mudah Dihubungkan ke IoT Gateway:** Cukup mengganti `MockData` dengan panggilan `wx.request()` atau koneksi WebSocket `wx.connectSocket()` ke broker MQTT / HTTP server Anda.

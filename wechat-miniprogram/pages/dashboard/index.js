// pages/dashboard/index.js
const MockData = require('../../utils/mockData.js');
const Utils = require('../../utils/util.js');

Page({
  data: {
    currentPond: null,
    sensorList: [],
    wqi: { score: 88, label: 'Baku Mutu Optimal', color: '#059669' }
  },

  onLoad() {
    this.initPondData();
  },

  initPondData() {
    const pond = MockData.ponds[0];
    const sensorList = Object.keys(MockData.parameters).map(key => {
      const p = MockData.parameters[key];
      const val = pond.currentData[key];
      const st = Utils.evaluateStatus(val, p.threshold);
      return {
        id: key,
        name: p.name,
        value: Utils.formatNumber(val, p.decimals),
        unit: p.unit,
        target: p.optimalText,
        status: st.status,
        statusLabel: st.label,
        badgeClass: st.badgeClass
      };
    });

    const thresholds = {};
    Object.keys(MockData.parameters).forEach(k => {
      thresholds[k] = MockData.parameters[k].threshold;
    });
    const wqi = Utils.calculateWQI(pond.currentData, thresholds);

    this.setData({
      currentPond: pond,
      sensorList: sensorList,
      wqi: wqi
    });
  },

  goToDetail(e) {
    const param = e.currentTarget.dataset.param;
    wx.navigateTo({
      url: `/pages/detail/index?param=${param}`
    });
  },

  onPullDownRefresh() {
    this.initPondData();
    wx.stopPullDownRefresh();
  }
});

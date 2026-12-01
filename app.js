const storage = require('./utils/storage');

App({
  onLaunch() {
    storage.ensureInitialized();
  },
  globalData: {
    appName: 'CUIT 篮球数据记录'
  }
});

const storage = require('./utils/storage');

App({
  onLaunch() {
    storage.ensureInitialized();
  },
  globalData: {
    appName: '篮坛数据官'
  }
});

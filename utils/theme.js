// 展示偏好独立于比赛、球队和身份缓存；缓存值与根视图类名保持一致。
const KEY = 'bball_theme_v1';
const V1 = 'theme-v1';
const V2 = 'theme-v2';
const ICON_NAMES = ['match', 'schedule', 'rank', 'team'];
const iconSet = (dir) => ICON_NAMES.map((name) => ({
  icon: `/assets/icons/${dir}${name}.png`,
  active: `/assets/icons/${dir}${name}-active.png`
}));
const ICONS_DARK = iconSet('dark/');
const ICONS_LIGHT = iconSet('');

let lastClient;
let lastReader;
let memoryTheme = V1;

function client() {
  return typeof wx === 'undefined' ? undefined : wx;
}

function normalize(value) {
  if (value === V2 || value === 'v2') return V2;
  return V1;
}

// Node / 不可用缓存仅在当前 wx 客户端内存兜底。可读空缓存始终重置为 V1，
// 更换 wx mock / reader 也重置，避免清缓存或测试之间继承上一次偏好。
function context() {
  const api = client();
  if (lastClient !== api) {
    lastClient = api;
    lastReader = undefined;
    memoryTheme = V1;
  }
  const reader = api && api.getStorageSync;
  if (lastReader !== reader) {
    lastReader = reader;
    memoryTheme = V1;
  }
  return api;
}

function get() {
  try {
    const api = context();
    if (api && typeof api.getStorageSync === 'function') {
      const saved = api.getStorageSync(KEY);
      // 仅接受规范缓存值；短 ID 仅是 set 的接口别名。
      memoryTheme = saved === V2 ? V2 : V1;
    }
  } catch (error) {
    // 展示偏好读取失败不阻断业务加载。
  }
  return memoryTheme;
}

function set(value) {
  const next = normalize(value);
  try {
    const api = context();
    memoryTheme = next;
    if (api && typeof api.setStorageSync === 'function') api.setStorageSync(KEY, next);
  } catch (error) {
    memoryTheme = next;
  }
  return next;
}

function toggle() {
  return set(get() === V1 ? V2 : V1);
}

// 每次原生调用独立保护，任何一个缺失 / 抛错 / 异步 fail 均不跳过其他项。
function callNative(name, options) {
  try {
    const api = client();
    if (api && typeof api[name] === 'function') {
      api[name]({ ...options, fail() {} });
    }
  } catch (error) {
    // 兼容旧基础库、模拟器及 Node。
  }
}

function applyThemeToNativeChrome(value = get(), options = {}) {
  const dark = normalize(value) === V1;
  const backgroundColor = dark ? '#0A0F18' : '#F5F5F7';
  callNative('setNavigationBarColor', {
    frontColor: dark ? '#ffffff' : '#000000',
    backgroundColor,
    animation: { duration: 200, timingFunc: 'easeIn' }
  });
  callNative('setBackgroundColor', {
    backgroundColor, backgroundColorTop: backgroundColor, backgroundColorBottom: backgroundColor
  });
  callNative('setBackgroundTextStyle', { textStyle: dark ? 'light' : 'dark' });
  if (!options || !options.tabBar) return;
  callNative('setTabBarStyle', {
    backgroundColor: dark ? '#0C121C' : '#FFFFFF',
    color: dark ? '#8A99AF' : '#64748B',
    selectedColor: dark ? '#FF7A1A' : '#EA580C',
    borderStyle: dark ? 'black' : 'white'
  });
  (dark ? ICONS_DARK : ICONS_LIGHT).forEach((item, index) => {
    callNative('setTabBarItem', { index, iconPath: item.icon, selectedIconPath: item.active });
  });
}

function syncPageTheme(page, options = {}, value = get()) {
  const next = normalize(value);
  if (page && typeof page.setData === 'function') page.setData({ theme: next });
  applyThemeToNativeChrome(next, options);
  return next;
}

function togglePageTheme(page, options = {}) {
  return syncPageTheme(page, options, toggle());
}

// 原生确认弹窗不继承 WXSS，集中维护可读的操作色。
function dialogColor(danger = false) {
  return danger ? '#B62920' : '#B23A0B';
}

function setNavigationBarTitle(title) {
  callNative('setNavigationBarTitle', { title });
}

module.exports = {
  KEY, V1, V2, ICONS_DARK, ICONS_LIGHT, normalize, get, set, toggle,
  applyThemeToNativeChrome, applyNative: applyThemeToNativeChrome,
  syncPageTheme, togglePageTheme, dialogColor, setNavigationBarTitle
};

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  LayoutAnimation,
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';

if (Platform.OS === 'android' && UIManager && UIManager.setLayoutAnimationEnabledExperimental) {
  try { UIManager.setLayoutAnimationEnabledExperimental(true); } catch (e) {}
}

const { DnsVpn } = NativeModules;

const CHANNEL_URL = 'https://t.me/AbrinoDNS';
// لینک اسم بالای صفحه (هر لینکی خواستی اینجا بذار)
const BRAND_URL = 'https://t.me/AbrinoDNS';
const VERSION = '1.8';

// PUBG sensitivity starting points (scope order below)
const SCOPES = ['No scope', 'Red dot', '2x', '3x', '4x', '6x', '8x'];
const PUBG_BASE = {
  cam: [100, 55, 40, 30, 25, 18, 12],
  ads: [90, 50, 38, 28, 22, 16, 10],
  gyro: [300, 260, 210, 170, 140, 110, 80],
};
const PUBG_MULT = { precise: 0.8, balanced: 1, fast: 1.25 };
const makePubg = (name) => {
  const m = typeof name === 'number' ? name : PUBG_MULT[name] || 1;
  const sc = (arr, max) => arr.map((v) => Math.max(1, Math.min(max, Math.round(v * m))));
  return { preset: typeof name === 'number' ? 'auto' : name, cam: sc(PUBG_BASE.cam, 300), ads: sc(PUBG_BASE.ads, 300), gyro: sc(PUBG_BASE.gyro, 400) };
};

// sensitivity multiplier from phone class, number of fingers and screen size (inches)
const calcMult = (cls, fingers, inches) => {
  const c = { budget: 1.1, mid: 1, flagship: 0.95, tablet: 0.8 }[cls] || 1;
  const f = { 2: 1.15, 3: 1, 4: 0.9 }[fingers] || 1;
  const sz = Math.max(0.8, Math.min(1.2, 6.5 / Math.max(5, inches)));
  return c * f * sz;
};

// glass-break effect (shards + cracks) played when the connection turns on
const SHARDS = Array.from({ length: 20 }, (_, i) => ({
  a: i * (360 / 20) + (i % 2 ? 6 : -5),
  d: 40 + (i % 3) * 14,
  w: 14 + (i % 4) * 6,
  h: 20 + (i % 3) * 10,
  s: (i % 2 ? 1 : -1) * (160 + i * 17),
  c: i % 3 === 0 ? 'rgba(255,255,255,0.9)' : i % 3 === 1 ? 'rgba(170,255,230,0.85)' : 'rgba(90,200,255,0.8)',
}));
const CRACKS = [0, 40, 80, 120, 160, 200, 240, 280, 320].map((a, i) => ({ a: a + (i % 2 ? 6 : -4), len: 56 + (i % 3) * 12 }));

/* ------------------------------------------------------------------ */
/*  Colors                                                             */
/* ------------------------------------------------------------------ */
const ORANGE = {
  bg: '#0A0506', panel: '#150A0C', panel2: '#1F0E11', line: '#3A1519',
  blue: '#FF4D5E', purple: '#E11D2E', green: '#FF3B4A', teal: '#FF7A85',
  iconBg: '#3A0F15', iconFg: '#FF6B78', text: '#FFF1F2', mute: '#B8949A',
  bad: '#FF4D6A', warn: '#FFB300',
  rgb: '255,59,74', rgb2: '225,29,46', rgb3: '160,10,30', cardRgb: '24,10,13',
  btn: '#E11D2E', disc: '#12060A', track: '#3A1A1E', seg: '#1F0E11', bar: '#3A1519',
  logoBorder: '#FF6B78', footer: '#8A5A60', ph: '#6B4449',
};

// same layout, green colors: used while the VPN is connected
const GREEN = {
  bg: '#030B10', panel: '#0A1A1F', panel2: '#0F2630', line: '#1B3D48',
  blue: '#3DA8FF', purple: '#2F80FF', green: '#00E5A0', teal: '#2F9BFF',
  iconBg: '#0C2A38', iconFg: '#4DB8FF', text: '#EFFAFF', mute: '#8DB0BA',
  bad: '#FF4D6A', warn: '#FFB300',
  rgb: '0,229,160', rgb2: '47,128,255', rgb3: '0,140,200', cardRgb: '10,30,38',
  btn: '#12A98C', disc: '#031218', track: '#1E3A44', seg: '#0F2630', bar: '#1B3D48',
  logoBorder: '#5EC8FF', footer: '#5E8A98', ph: '#3C6670',
};

const ThemeCtx = createContext(null);
const useTheme = () => useContext(ThemeCtx);

/* ------------------------------------------------------------------ */
/*  Data                                                               */
/* ------------------------------------------------------------------ */
const DNS_LIST = [
  { id: 'google', cc: 'GL', name: 'Google', dot: 'dns.google', v4: ['8.8.8.8', '8.8.4.4'], v6: ['2001:4860:4860::8888', '2001:4860:4860::8844'] },
  { id: 'cloudflare', cc: 'GL', name: 'Cloudflare', dot: 'one.one.one.one', v4: ['1.1.1.1', '1.0.0.1'], v6: ['2606:4700:4700::1111', '2606:4700:4700::1001'] },
  { id: 'quad9', cc: 'GL', name: 'Quad9', dot: 'dns.quad9.net', v4: ['9.9.9.9', '149.112.112.112'], v6: ['2620:fe::fe', '2620:fe::9'] },
  { id: 'opendns', cc: 'GL', name: 'OpenDNS', v4: ['208.67.222.222', '208.67.220.220'], v6: ['2620:119:35::35', '2620:119:53::53'] },
  { id: 'adguard', cc: 'GL', name: 'AdGuard', dot: 'dns.adguard-dns.com', v4: ['94.140.14.14', '94.140.15.15'], v6: [] },
  { id: 'cleanb', cc: 'GL', name: 'CleanBrowsing', v4: ['185.228.168.9', '185.228.169.9'], v6: [] },
  { id: 'etisalat', cc: 'AE', name: 'Etisalat UAE', v4: ['213.42.20.20', '195.229.241.222'], v6: [] },
  { id: 'ttnet', cc: 'TR', name: 'Türk Telekom', v4: ['195.175.39.39', '195.175.39.40'], v6: [] },
  { id: 'shecan', cc: 'IR', name: 'شکن', v4: ['178.22.122.100', '185.51.200.2'], v6: [] },
  { id: 'electro', cc: 'IR', name: 'الکترو', v4: ['78.157.42.100', '78.157.42.101'], v6: [] },
  { id: 'radar', cc: 'IR', name: 'رادار', v4: ['10.202.10.10', '10.202.10.11'], v6: [] },
  { id: '403', cc: 'IR', name: '۴۰۳', v4: ['10.202.10.202', '10.202.10.102'], v6: [] },
  { id: 'begzar', cc: 'IR', name: 'بگذر', v4: ['185.55.226.26', '185.55.225.25'], v6: [] },
  { id: 'pishgaman', cc: 'IR', name: 'پیشگامان', v4: ['5.202.100.100', '5.202.100.101'], v6: [] },
  { id: 'shatel', cc: 'IR', name: 'شاتل', v4: ['85.15.1.14', '85.15.1.15'], v6: [] },
];

// country filter for the server list (all = every server)
const CC_KEYS = ['all', 'TR', 'AE', 'GL', 'IR'];
const dnsPool = (cc) => (cc && cc !== 'all' ? DNS_LIST.filter((d) => d.cc === cc) : DNS_LIST);

const DEFAULT_GAMES = [
  { id: 'pubg', name: 'PUBG MOBILE', domains: ['igamecj.com', 'pubgmobile.com'] },
  { id: 'codm', name: 'Call of Duty Mobile', domains: ['callofduty.com', 'activision.com'] },
  { id: 'ff', name: 'Free Fire', domains: ['freefiremobile.com', 'garena.com'] },
  { id: 'cr', name: 'Clash Royale', domains: ['clashroyale.com', 'supercell.com'] },
  { id: 'coc', name: 'Clash of Clans', domains: ['clashofclans.com', 'supercell.com'] },
  { id: 'bs', name: 'Brawl Stars', domains: ['brawlstars.com', 'supercell.com'] },
  { id: 'ml', name: 'Mobile Legends', domains: ['mobilelegends.com', 'moonton.com'] },
];

const T = {
  fa: {
    settings: 'تنظیمات',
    general: 'عمومی',
    autoConnect: 'اتصال خودکار',
    autoConnectSub: 'با باز کردن برنامه، خودش وصل می‌شود.',
    customDns: 'DNS سفارشی',
    customDnsSub: 'آدرس DNS را خودت وارد کن',
    language: 'زبان',
    channelSec: 'کانال و درخواست‌ها',
    request: 'درخواست بازی یا برنامه',
    channel: 'کانال تلگرام',
    channelSub: 'خبرها، نسخه‌های جدید و پشتیبانی',
    device: 'دستگاه',
    deviceId: 'شناسه‌ی دستگاه',
    deviceNote: 'برای گزارش مشکل این شناسه را بفرستید. ناشناس است و تغییر نمی‌کند.',
    about: 'درباره',
    update: 'بررسی به‌روزرسانی',
    updateSub: 'آخرین نسخه را از کانال بگیر',
    version: 'نسخه',
    notConnected: 'وصل نیست',
    tapConnect: 'برای اتصال ضربه بزنید',
    connecting: 'در حال اتصال...',
    okTxt: 'اتصال موفق',
    failTxt: 'اتصال ناموفق',
    supported: 'بازی‌ها و برنامه‌ها',
    showAll: 'نمایش همه',
    showLess: 'نمایش کمتر',
    join: 'عضویت در کانال تلگرام Abrino DNS',
    add: 'افزودن',
    edit: 'ویرایش',
    done: 'تمام',
    appName: 'اسم بازی یا برنامه',
    appDomain: 'دامنه‌ی سرور بازی (اختیاری)',
    appNote: 'اگه دامنه رو نمی‌دونی خالی بذار؛ بهترین DNS به‌صورت عمومی انتخاب می‌شه.',
    save: 'افزودن به لیست',
    cancel: 'لغو',
    needName: 'اسم بازی رو بنویس.',
    invalidDomain: 'دامنه درست نیست. مثل example.com بنویس.',
    restore: 'بازگردانی لیست پیش‌فرض',
    customTitle: 'DNS سفارشی',
    custom: 'سفارشی',
    presets: 'سرورها',
    v4: 'DNS · نسخه ۴ (IPv4)',
    v6: 'DNS · نسخه ۶ (IPv6)',
    pingTest: 'تست پینگ',
    connectCustom: 'اتصال با این DNS',
    pingResult: 'نتیجه‌ی پینگ',
    noModule: 'ماژول نیتیو پیدا نشد. این برنامه باید به‌صورت APK نصب شود.',
    noServer: 'هیچ سروری جواب نداد. اینترنت را بررسی کن.',
    noValid: 'حداقل یک آدرس DNS معتبر وارد کن.',
    denied: 'اجازه VPN داده نشد.',
    footer: 'فقط درخواست‌های DNS از طریق VPN عبور می‌کنند؛ ترافیک بازی مستقیم می‌رود و سرعتش کم نمی‌شود.',
    pingIs: 'پینگ',
    vpnSec: 'وی‌پی‌ان',
    ccTitle: 'کشور سرور DNS',
    ccAll: 'همه', ccTR: '🇹🇷 ترکیه', ccAE: '🇦🇪 امارات (دبی)', ccGL: '🌍 جهانی', ccIR: '🇮🇷 ایران',
    ccHint: 'برای گیم، سرور نزدیک به سرور بازی بهتر است. تست خودکار فقط سرورهایی را که جواب بدهند نگه می‌دارد.',
    menuHome: 'صفحه اصلی', menuTitle: 'منو',
    openInClient: 'باز کردن در برنامه‌ی کلاینت',
    v2Note: 'موتور V2Ray (Xray) داخل همین اپ است. اگر در APK نبود، کانفیگ در کلاینت نصب‌شده باز می‌شود. فقط اولین لینک خوانده می‌شود.',
    extNote: 'این بخش کانفیگ را در برنامه‌ای که روی گوشی نصب داری (v2rayNG، Hiddify، OpenVPN Connect و مانند آن) باز می‌کند. موتور اتصال داخل همین APK نیست.',
    extShared: 'منوی اشتراک باز شد؛ برنامه‌ی کلاینت را انتخاب کن.',
    extFail: 'باز کردن کلاینت ناموفق بود.',
    wg: 'وایرگارد (WireGuard)',
    wgSub: 'اتصال با فایل کانفیگ WireGuard',
    ovpn: 'اوپن‌وی‌پی‌ان (OpenVPN)',
    ovpnSub: 'اتصال با فایل کانفیگ ovpn',
    cfgHint: 'محتوای فایل کانفیگ را اینجا پیست کن',
    cfgNote: 'کانفیگ فقط روی همین گوشی ذخیره می‌شود. هم‌زمان فقط یک اتصال فعال است؛ با وصل شدن این، DNS خاموش می‌شود.',
    connectVpn: 'اتصال',
    wgInvalid: 'کانفیگ WireGuard باید بخش‌های [Interface] و [Peer] داشته باشد.',
    ovpnInvalid: 'کانفیگ OpenVPN باید خط remote داشته باشد.',
    v2ray: 'V2Ray',
    v2raySub: 'لینک vmess / vless / trojan / ss یا کانفیگ JSON',
    importFile: 'انتخاب فایل',
    scanQr: 'اسکن QR',
    v2Invalid: 'لینک یا کانفیگ V2Ray معتبر نیست.',
    noPicker: 'انتخاب فایل در این APK نیست. متن کانفیگ را کپی کن و داخل کادر پیست کن.',
    noCamera: 'کتابخانه‌ی اسکن در APK نیست (react-native-camera-kit).',
    camDenied: 'اجازه‌ی دوربین داده نشد.',
    fileFail: 'خواندن فایل ناموفق بود.',
    scanTitle: 'اسکن QR',
    scanHint: 'QR کانفیگ را داخل کادر بگیر',
    vpnNoNative: 'این پروتکل هنوز در ماژول نیتیو APK نیست. ماژول را آپدیت کن.',
    dnsSec: 'انتخاب DNS',
    modeAuto: 'خودکار',
    modeChoose: 'انتخاب دستی',
    autoHint: 'بهترین DNS برای بازی انتخاب‌شده خودش پیدا می‌شود.',
    chooseHint: 'یک DNS را انتخاب کن و پاور را بزن. اگه وصل باشی، همان لحظه عوض می‌شود.',
    testAll: 'تست پینگ همه',
    testing: 'در حال تست...',
    shizuku: 'اتصال سریع با Shizuku',
    shizukuSub: 'بدون VPN، Private DNS گوشی را عوض می‌کند (فقط برای DNSهای دارای DoT).',
    shizukuNo: 'ماژول Shizuku در APK نیست؛ با VPN وصل شد.',
    shizukuFail: 'Shizuku آماده نیست؛ با VPN وصل شد.',
    importWg: 'ایمپورت فایل وایرگارد',
    importWgSub: 'فایل .conf را انتخاب کن (چندتایی هم می‌شود)',
    wgListTitle: 'کانفیگ‌های ذخیره‌شده',
    wgAdded: 'کانفیگ اضافه شد',
    wgSkipped: 'نامعتبر (رد شد)',
    saveToList: 'ذخیره در لیست',
    wgSelHint: 'یکی را انتخاب کن و وصل شو',
    pubgTitle: 'تنظیمات پابجی',
    pubgSub: 'حساسیت و نکته‌های هدشات',
    connType: 'نوع اتصال',
    cfgSaved: 'کانفیگ ذخیره شده. پاور را بزن تا وصل شود.',
    cfgNone: 'هنوز کانفیگی نداری. دکمه‌ی زیر را بزن و فایل یا متن را وارد کن.',
    editCfg: 'ورود / ویرایش کانفیگ',
    pPhone: 'گوشی تو',
    pDetected: 'اندازه‌ی صفحه',
    pClass: 'رده‌ی گوشی',
    cBudget: 'اقتصادی',
    cMid: 'میان‌رده',
    cFlag: 'پرچم‌دار',
    cTab: 'تبلت',
    pClassHelp: {
      budget: 'لمس و فریم کمتر؛ سنس کمی بالاتر می‌شود.',
      mid: 'حالت میانه.',
      flagship: 'لمس سریع و دقیق؛ سنس کمی پایین‌تر می‌شود.',
      tablet: 'صفحه بزرگ؛ سنس پایین‌تر چون انگشت مسافت بیشتری می‌رود.',
    },
    pFingers: 'تعداد انگشت‌ها',
    pFingerHelp: {
      2: 'دو انگشت: سنس بالاتر لازم است.',
      3: 'سه انگشت: حالت متعادل.',
      4: 'چهار انگشت: کنترل بهتر، سنس پایین‌تر.',
    },
    pMake: 'ساخت سنس برای گوشی من',
    pMult: 'ضریب',
    pubgPreset: 'حالت',
    pPrecise: 'دقیق',
    pBalanced: 'متعادل',
    pFast: 'سریع',
    pCam: 'دوربین',
    pAds: 'ADS',
    pGyro: 'ژیروسکوپ',
    pShare: 'اشتراک‌گذاری تنظیمات',
    pNote: 'این‌ها عدد شروع هستند، نه عدد جادویی. بسته به گوشی و دستت کم‌وزیاد کن و در Training تست کن.',
    pTipsHead: 'نکته‌های هدشات',
    pTips: [
      'قبل از شلیک ADS کن و نشانه را روی سطح سر نگه دار.',
      'کنترل ۴ انگشتی (claw) هم دقت و هم سرعت بیشتری می‌دهد.',
      'در Training Mode حساسیت را عوض کن و روی هدف ثابت تست کن.',
      'گرافیک Smooth با فریم بالا حرکت نشانه را روان‌تر می‌کند.',
      'قبل از بازی DNS و پینگ را چک کن؛ لگ باعث خطای نشانه‌گیری می‌شود.',
    ],
  },
  en: {
    settings: 'Settings',
    general: 'General',
    autoConnect: 'Auto connect',
    autoConnectSub: 'Connects by itself when the app opens.',
    customDns: 'Custom DNS',
    customDnsSub: 'Enter your own DNS addresses',
    language: 'Language',
    channelSec: 'Channel & requests',
    request: 'Request a game or app',
    channel: 'Telegram channel',
    channelSub: 'News, new versions and support',
    device: 'Device',
    deviceId: 'Device ID',
    deviceNote: 'Send this ID when reporting a problem. It is anonymous and never changes.',
    about: 'About',
    update: 'Check for updates',
    updateSub: 'Get the latest version from the channel',
    version: 'Version',
    notConnected: 'Not connected',
    tapConnect: 'Tap to connect',
    connecting: 'Connecting...',
    okTxt: 'Connected successfully',
    failTxt: 'Connection failed',
    supported: 'Games & apps',
    showAll: 'Show all',
    showLess: 'Show less',
    join: 'Join the Abrino DNS Telegram channel',
    add: 'Add',
    edit: 'Edit',
    done: 'Done',
    appName: 'Game or app name',
    appDomain: 'Game server domain (optional)',
    appNote: 'If you do not know the domain, leave it empty; the best DNS is then chosen in general.',
    save: 'Add to list',
    cancel: 'Cancel',
    needName: 'Type the game name.',
    invalidDomain: 'Domain is not valid. Use a form like example.com.',
    restore: 'Restore default list',
    customTitle: 'Custom DNS',
    custom: 'Custom',
    presets: 'Servers',
    v4: 'DNS · IPv4',
    v6: 'DNS · IPv6',
    pingTest: 'Ping test',
    connectCustom: 'Connect with this DNS',
    pingResult: 'Ping result',
    noModule: 'Native module not found. Install this app as an APK.',
    noServer: 'No server answered. Check your internet.',
    noValid: 'Enter at least one valid DNS address.',
    denied: 'VPN permission was denied.',
    footer: 'Only DNS requests pass through the VPN; game traffic goes directly and is not slowed down.',
    pingIs: 'Ping',
    vpnSec: 'VPN',
    ccTitle: 'DNS server country',
    ccAll: 'All', ccTR: '🇹🇷 Turkey', ccAE: '🇦🇪 UAE (Dubai)', ccGL: '🌍 Global', ccIR: '🇮🇷 Iran',
    ccHint: 'For gaming a server close to the game server is better. The auto test keeps only servers that answer.',
    menuHome: 'Home', menuTitle: 'Menu',
    openInClient: 'Open in a client app',
    v2Note: 'The V2Ray (Xray) engine is built into this app. If it is missing from the APK the config opens in an installed client. Only the first link is used.',
    extNote: 'This opens the config in an app you have installed (v2rayNG, Hiddify, OpenVPN Connect and similar). The connection engine is not inside this APK.',
    extShared: 'Share menu opened; pick your client app.',
    extFail: 'Could not open the client.',
    wg: 'WireGuard',
    wgSub: 'Connect with a WireGuard config file',
    ovpn: 'OpenVPN',
    ovpnSub: 'Connect with an .ovpn config file',
    cfgHint: 'Paste the config file content here',
    cfgNote: 'The config is stored on this phone only. Only one connection can be active; connecting this turns DNS off.',
    connectVpn: 'Connect',
    wgInvalid: 'WireGuard config needs [Interface] and [Peer] sections.',
    ovpnInvalid: 'OpenVPN config needs a remote line.',
    v2ray: 'V2Ray',
    v2raySub: 'vmess / vless / trojan / ss link or JSON config',
    importFile: 'Choose file',
    scanQr: 'Scan QR',
    v2Invalid: 'V2Ray link or config is not valid.',
    noPicker: 'File picking is not in this APK. Copy the config text and paste it in the box.',
    noCamera: 'Scanner library is not in the APK (react-native-camera-kit).',
    camDenied: 'Camera permission was denied.',
    fileFail: 'Could not read the file.',
    scanTitle: 'Scan QR',
    scanHint: 'Point the camera at the config QR',
    vpnNoNative: 'This protocol is not in the APK native module yet. Update the module.',
    dnsSec: 'DNS selection',
    modeAuto: 'Auto',
    modeChoose: 'Choose',
    autoHint: 'The best DNS for the selected game is found automatically.',
    chooseHint: 'Pick a DNS and press power. If connected, it switches right away.',
    testAll: 'Ping all',
    testing: 'Testing...',
    shizuku: 'Quick connect with Shizuku',
    shizukuSub: 'Changes the phone Private DNS without a VPN (only DNS servers with DoT).',
    shizukuNo: 'Shizuku module is not in the APK; connected with VPN.',
    shizukuFail: 'Shizuku is not ready; connected with VPN.',
    importWg: 'Import WireGuard file',
    importWgSub: 'Choose .conf files (several at once is OK)',
    wgListTitle: 'Saved configs',
    wgAdded: 'configs added',
    wgSkipped: 'invalid (skipped)',
    saveToList: 'Save to list',
    wgSelHint: 'Pick one and connect',
    pubgTitle: 'PUBG settings',
    pubgSub: 'Sensitivity and headshot tips',
    connType: 'Connection type',
    cfgSaved: 'Config saved. Press power to connect.',
    cfgNone: 'No config yet. Tap the button below and add a file or text.',
    editCfg: 'Add / edit config',
    pPhone: 'Your phone',
    pDetected: 'Screen size',
    pClass: 'Phone class',
    cBudget: 'Budget',
    cMid: 'Mid-range',
    cFlag: 'Flagship',
    cTab: 'Tablet',
    pClassHelp: {
      budget: 'Lower touch and frame rate; sensitivity a bit higher.',
      mid: 'Middle setting.',
      flagship: 'Fast, precise touch; sensitivity a bit lower.',
      tablet: 'Big screen; lower sensitivity because fingers travel farther.',
    },
    pFingers: 'Fingers',
    pFingerHelp: {
      2: 'Two fingers: needs higher sensitivity.',
      3: 'Three fingers: balanced.',
      4: 'Four fingers: better control, lower sensitivity.',
    },
    pMake: 'Build sensitivity for my phone',
    pMult: 'Factor',
    pubgPreset: 'Preset',
    pPrecise: 'Precise',
    pBalanced: 'Balanced',
    pFast: 'Fast',
    pCam: 'Camera',
    pAds: 'ADS',
    pGyro: 'Gyroscope',
    pShare: 'Share settings',
    pNote: 'These are starting numbers, not magic ones. Adjust for your phone and hands and test in Training.',
    pTipsHead: 'Headshot tips',
    pTips: [
      'ADS before you fire and keep the crosshair at head height.',
      'A 4-finger claw layout gives both accuracy and speed.',
      'Change sensitivity in Training Mode and test on a still target.',
      'Smooth graphics with a high frame rate make aiming feel fluid.',
      'Check DNS and ping before a match; lag causes missed aim.',
    ],
  },
};

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
const isV4 = (x) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(x);
const isV6 = (x) =>
  x.includes(':') &&
  /^[0-9a-fA-F:.]+$/.test(x) &&
  (x.match(/::/g) || []).length <= 1 &&
  x.split(':').length >= 3 &&
  x.split(':').length <= 8;

/* ------------------------------------------------------------------ */
/*  V2Ray: share link / JSON  ->  Xray config (TUN inbound)            */
/* ------------------------------------------------------------------ */
const b64decode = (str) => {
  let b = String(str).trim().replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  let bin = '';
  if (typeof atob === 'function') {
    bin = atob(b);
  } else {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let bits = 0;
    let acc = 0;
    for (const ch of b.replace(/=+$/, '')) {
      acc = (acc << 6) | chars.indexOf(ch);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bin += String.fromCharCode((acc >> bits) & 255);
        acc &= (1 << bits) - 1;
      }
    }
  }
  try {
    return decodeURIComponent(bin.split('').map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`).join(''));
  } catch (e) {
    return bin;
  }
};

const parseQuery = (q) => {
  const o = {};
  String(q || '').split('&').forEach((kv) => {
    if (!kv) return;
    const i = kv.indexOf('=');
    const k = i < 0 ? kv : kv.slice(0, i);
    const v = i < 0 ? '' : kv.slice(i + 1);
    try { o[decodeURIComponent(k)] = decodeURIComponent(v); } catch (e) { o[k] = v; }
  });
  return o;
};

const xrayStream = (net, sec, o) => {
  const network = net === 'h2' ? 'http' : (net || 'tcp');
  const st = { network, security: sec && sec !== 'none' ? sec : 'none' };
  if (st.security === 'tls') {
    st.tlsSettings = {
      serverName: o.sni || o.host || o.addr,
      fingerprint: o.fp || 'chrome',
      alpn: o.alpn ? String(o.alpn).split(',') : undefined,
    };
  } else if (st.security === 'reality') {
    st.realitySettings = {
      serverName: o.sni || '',
      fingerprint: o.fp || 'chrome',
      publicKey: o.pbk || '',
      shortId: o.sid || '',
      spiderX: o.spx || '',
    };
  }
  const path = o.path || '/';
  if (network === 'ws') {
    st.wsSettings = { path, headers: o.host ? { Host: o.host } : undefined };
  } else if (network === 'grpc') {
    st.grpcSettings = { serviceName: o.serviceName || o.path || '', multiMode: o.mode === 'multi' };
  } else if (network === 'httpupgrade') {
    st.httpupgradeSettings = { path, host: o.host || undefined };
  } else if (network === 'xhttp') {
    st.xhttpSettings = { path, host: o.host || undefined, mode: o.mode || 'auto' };
  } else if (network === 'http') {
    st.httpSettings = { path, host: o.host ? [o.host] : undefined };
  } else if (network === 'tcp' && (o.headerType === 'http' || o.type === 'http')) {
    st.tcpSettings = { header: { type: 'http', request: { path: [path], headers: o.host ? { Host: [o.host] } : {} } } };
  }
  return st;
};

const parseShareLink = (link) => {
  if (/^vmess:\/\//i.test(link)) {
    const j = JSON.parse(b64decode(link.slice(8).split('#')[0]));
    return {
      tag: 'proxy',
      protocol: 'vmess',
      settings: { vnext: [{ address: j.add, port: Number(j.port), users: [{ id: j.id, alterId: Number(j.aid) || 0, security: j.scy || 'auto', level: 0 }] }] },
      streamSettings: xrayStream(j.net || 'tcp', j.tls === 'tls' ? 'tls' : 'none', {
        addr: j.add, sni: j.sni, host: j.host, path: j.path, alpn: j.alpn, fp: j.fp, headerType: j.type, serviceName: j.path,
      }),
    };
  }
  let text = link;
  let name = '';
  const hash = text.indexOf('#');
  if (hash >= 0) { name = text.slice(hash + 1); text = text.slice(0, hash); }
  // old shadowsocks form: ss://BASE64(method:password@host:port)
  if (/^ss:\/\//i.test(text) && !text.includes('@')) {
    text = `ss://${b64decode(text.slice(5))}`;
  }
  const m = /^([a-z0-9]+):\/\/(?:([^@/?#]*)@)?(\[[^\]]+\]|[^:/?#]+)(?::(\d+))?[^?#]*(?:\?(.*))?$/i.exec(text);
  if (!m) throw new Error('bad link');
  const proto = m[1].toLowerCase();
  const user = m[2] || '';
  const host = m[3].replace(/^\[|\]$/g, '');
  const port = Number(m[4]) || 443;
  const q = parseQuery(m[5]);
  const o = { ...q, addr: host };
  if (proto === 'vless') {
    return {
      tag: 'proxy',
      protocol: 'vless',
      settings: { vnext: [{ address: host, port, users: [{ id: decodeURIComponent(user), encryption: q.encryption || 'none', flow: q.flow || undefined, level: 0 }] }] },
      streamSettings: xrayStream(q.type || 'tcp', q.security, o),
    };
  }
  if (proto === 'trojan') {
    return {
      tag: 'proxy',
      protocol: 'trojan',
      settings: { servers: [{ address: host, port, password: decodeURIComponent(user), level: 0 }] },
      streamSettings: xrayStream(q.type || 'tcp', q.security || 'tls', o),
    };
  }
  if (proto === 'ss') {
    let cred = user;
    if (!cred.includes(':')) {
      try { cred = b64decode(user); } catch (e) { cred = decodeURIComponent(user); }
    }
    if (!cred.includes(':')) cred = decodeURIComponent(user);
    const i = cred.indexOf(':');
    return {
      tag: 'proxy',
      protocol: 'shadowsocks',
      settings: { servers: [{ address: host, port, method: cred.slice(0, i), password: cred.slice(i + 1), level: 0 }] },
      streamSettings: { network: 'tcp' },
    };
  }
  throw new Error(`unsupported ${proto} ${name}`);
};

const PRIVATE_NETS = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', 'fc00::/7'];

const buildXrayConfig = (text) => {
  const raw = String(text).trim();
  let cfg;
  if (raw.startsWith('{')) {
    cfg = JSON.parse(raw);
  } else {
    const out = parseShareLink(raw.split(/\s+/)[0]);
    cfg = {
      log: { loglevel: 'warning' },
      dns: { servers: ['1.1.1.1', '8.8.8.8'] },
      outbounds: [out, { tag: 'direct', protocol: 'freedom' }, { tag: 'block', protocol: 'blackhole' }],
      routing: { domainStrategy: 'AsIs', rules: [{ type: 'field', ip: PRIVATE_NETS, outboundTag: 'direct' }] },
    };
  }
  // the VPN hands its TUN device to Xray through this inbound
  cfg.inbounds = [{
    tag: 'tun-in',
    port: 0,
    protocol: 'tun',
    settings: { name: 'xray0', MTU: 1500, userLevel: 0 },
    sniffing: { enabled: true, destOverride: ['http', 'tls'] },
  }];
  return JSON.stringify(cfg);
};

const toFa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

const cleanDomain = (x) => {
  const d = x.toLowerCase().replace(/^[a-z]+:\/\//, '').split('/')[0].split(':')[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : '';
};

const hex2rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

const makeId = () => {
  const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (n) => Array.from({ length: n }, () => ch[Math.floor(Math.random() * ch.length)]).join('');
  return `AB-${part(5)}-${part(5)}-${part(5)}-${part(5)}`;
};

const openChannel = () => {
  Linking.openURL(CHANNEL_URL).catch(() => {});
};
const openBrand = () => {
  Linking.openURL(BRAND_URL).catch(() => {});
};

const smooth = () => LayoutAnimation.configureNext(LayoutAnimation.create(260, 'easeInEaseOut', 'opacity'));

// one DNS lookup time (ms) or -1
const q = async (host, domain) => {
  if (!DnsVpn) return -1;
  try {
    if (DnsVpn.pingDomain) return await DnsVpn.pingDomain(host, domain);
    return await DnsVpn.ping(host);
  } catch (e) {
    return -1;
  }
};

// Score of one DNS for a list of domains (lower is better, -1 = dead)
const scoreDns = async (cand, domains) => {
  const host = cand.v4[0];
  const vals = [];
  let failed = 0;
  for (const d of domains) {
    const a = await q(host, d);
    if (a < 0) { failed += 1; continue; }
    const b = await q(host, d);
    vals.push(a);
    if (b >= 0) vals.push(b);
  }
  if (!vals.length) return -1;
  const avg = vals.reduce((x, y) => x + y, 0) / vals.length;
  return avg + failed * 100;
};

// real ping of the DNS that is running now (median of 3, ms) or null
const measurePing = async (host, domain) => {
  const vals = [];
  for (let i = 0; i < 3; i += 1) {
    const v = await q(host, domain);
    if (v >= 0) vals.push(v);
  }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  return Math.max(1, Math.round(vals[Math.floor(vals.length / 2)]));
};

const scanGame = async (game, cc) => {
  const doms = game.domains && game.domains.length ? game.domains : ['google.com'];
  const pool = dnsPool(cc);
  let res = await Promise.all(pool.map(async (c) => ({ c, ms: await scoreDns(c, doms) })));
  if (!res.some((r) => r.ms >= 0)) {
    res = await Promise.all(pool.map(async (c) => ({ c, ms: await scoreDns(c, ['google.com']) })));
  }
  return res.filter((r) => r.ms >= 0).sort((x, y) => x.ms - y.ms);
};

/* ------------------------------------------------------------------ */
/*  Visual pieces                                                      */
/* ------------------------------------------------------------------ */
const NET_DOTS = [
  ['12%', '8%', 4, 0.5], ['30%', '14%', 3, 0.35], ['62%', '6%', 6, 0.55], ['86%', '12%', 3, 0.4],
  ['8%', '28%', 3, 0.3], ['92%', '30%', 5, 0.45], ['20%', '46%', 3, 0.3], ['80%', '48%', 4, 0.35],
  ['50%', '62%', 3, 0.25], ['14%', '72%', 4, 0.3], ['90%', '76%', 3, 0.3],
];

function Background() {
  const { C, s } = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[s.glow, { width: 460, height: 460, borderRadius: 230, top: 30, alignSelf: 'center', backgroundColor: `rgba(${C.rgb},0.06)` }]} />
      <View style={[s.glow, { width: 320, height: 320, borderRadius: 160, top: 100, alignSelf: 'center', backgroundColor: `rgba(${C.rgb2},0.08)` }]} />
      <View style={[s.glow, { width: 420, height: 420, borderRadius: 210, bottom: 30, alignSelf: 'center', backgroundColor: `rgba(${C.rgb3},0.06)` }]} />
      {NET_DOTS.map((d, i) => (
        <View key={i} style={{ position: 'absolute', left: d[0], top: d[1], width: d[2], height: d[2], borderRadius: d[2], backgroundColor: C.blue, opacity: d[3] }} />
      ))}
    </View>
  );
}

function Logo() {
  const { C, s } = useTheme();
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={openBrand} style={s.logoWrap} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <View style={s.logoBox}>
        <Text style={s.logoLetter}>A</Text>
        <View style={s.logoBar} />
      </View>
      <Text style={s.logoText}>
        Abrino<Text style={{ color: C.blue }}> DNS</Text>
        <Text style={{ color: C.mute, fontSize: 12 }}>  ↗</Text>
      </Text>
    </TouchableOpacity>
  );
}

const RING_SIZE = 184;

/* fade + slide in (used for screens and the add box) */
function Appear({ children, style, dy = 10, duration = 260 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, duration]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/* one game row: animates in, animates out before it is removed */
function GameRow({ g, sel, editing, canDelete, fa, onPick, onRemove }) {
  const { C, s } = useTheme();
  const a = useRef(new Animated.Value(0)).current;
  const hi = useRef(new Animated.Value(sel ? 1 : 0)).current;
  const ed = useRef(new Animated.Value(editing ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a]);
  useEffect(() => {
    Animated.timing(hi, { toValue: sel && !editing ? 1 : 0, duration: 220, useNativeDriver: true }).start();
  }, [sel, editing, hi]);
  useEffect(() => {
    Animated.timing(ed, { toValue: editing ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [editing, ed]);

  const remove = () => {
    Animated.timing(a, { toValue: 0, duration: 210, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) onRemove(g.id);
    });
  };

  const dx = a.interpolate({ inputRange: [0, 1], outputRange: [fa ? 36 : -36, 0] });
  const sc = a.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });
  const rowDir = fa ? 'row-reverse' : 'row';
  const ta = fa ? 'right' : 'left';

  return (
    <Animated.View style={{ opacity: a, transform: [{ translateX: dx }, { scale: sc }] }}>
      <TouchableOpacity activeOpacity={0.75} onPress={() => onPick(g.id)} style={[s.gameRow, { flexDirection: rowDir }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.gameHi, { opacity: hi }]} />
        <View style={s.iconBoxSm}><Text style={s.iconTxtSm}>🎮</Text></View>
        <Text style={[s.gameName, { textAlign: ta }]} numberOfLines={1}>{g.name}</Text>
        <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ position: 'absolute', opacity: hi }}>
            <Text style={s.check}>✓</Text>
          </Animated.View>
          {canDelete && (
            <Animated.View style={{ position: 'absolute', opacity: ed, transform: [{ scale: ed }] }} pointerEvents={editing ? 'auto' : 'none'}>
              <TouchableOpacity onPress={remove} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={s.delBtn}>
                <Text style={s.delTxt}>✕</Text>
              </TouchableOpacity>
            </Animated.View>
          )}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

function Glyph({ color }) {
  const { C, s } = useTheme();
  return (
    <View style={[s.pwr, { transform: [{ scale: 0.82 }] }]}>
      <View style={[s.pwrRing, { borderColor: color, borderTopColor: 'transparent' }]} />
      <View style={[s.pwrBar, { backgroundColor: color }]} />
    </View>
  );
}

const PowerButton = React.memo(function PowerButton({ on, busy, onPress }) {
  const { C, s } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const act = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const shat = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  const [burst, setBurst] = useState(false);
  const burstTimer = useRef(null);
  useEffect(() => () => { if (burstTimer.current) clearTimeout(burstTimer.current); }, []);

  // every animation runs on the native thread -> follows the screen's refresh rate (90/120 Hz)
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: busy ? 1800 : 16000, easing: Easing.linear, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [busy, spin]);

  useEffect(() => {
    Animated.timing(act, { toValue: on ? 1 : 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    if (first.current) { first.current = false; return; }
    if (on) {
      setBurst(true);
      if (burstTimer.current) clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(() => setBurst(false), 1100);
      shat.setValue(0);
      Animated.timing(shat, { toValue: 1, duration: 950, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.07, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 10, useNativeDriver: true }),
      ]).start();
    }
  }, [on, act, pop, shat]);

  // derived animated values are built once (not on every render)
  const { inv, haloOp, haloScale, deg, glassOp } = useMemo(() => ({
    inv: Animated.subtract(1, act),
    haloOp: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.05, 0.2] }),
    haloScale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1.05] }),
    deg: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }),
    glassOp: act.interpolate({ inputRange: [0, 0.12, 1], outputRange: [1, 0, 0] }),
  }), [act, pulse, spin]);
  const haloIdleOp = useMemo(() => Animated.multiply(haloOp, inv), [haloOp, inv]);
  const haloOnOp = useMemo(() => Animated.multiply(haloOp, act), [haloOp, act]);
  const discScale = useMemo(() => Animated.multiply(press, pop), [press, pop]);

  return (
    <View style={s.hero}>
      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid shouldRasterizeIOS style={[s.halo, { backgroundColor: ORANGE.blue, opacity: haloIdleOp, transform: [{ scale: haloScale }] }]} />
      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid shouldRasterizeIOS style={[s.halo, { backgroundColor: GREEN.green, opacity: haloOnOp, transform: [{ scale: haloScale }] }]} />

      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid shouldRasterizeIOS style={[s.ringBox, { transform: [{ rotate: deg }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: inv }]}>
          <View style={[s.ringArc, { borderTopColor: ORANGE.blue, borderRightColor: ORANGE.purple, borderBottomColor: 'rgba(255,77,94,0.10)', borderLeftColor: 'rgba(225,29,46,0.40)' }]} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: act }]}>
          <View style={[s.ringArc, { borderTopColor: GREEN.green, borderRightColor: GREEN.teal, borderBottomColor: 'rgba(0,229,160,0.10)', borderLeftColor: 'rgba(47,155,255,0.40)' }]} />
        </Animated.View>
      </Animated.View>

      <View pointerEvents="none" style={s.thinRing} />

      <Pressable
        disabled={busy}
        onPress={onPress}
        onPressIn={() => Animated.spring(press, { toValue: 0.94, speed: 40, bounciness: 0, useNativeDriver: true }).start()}
        onPressOut={() => Animated.spring(press, { toValue: 1, speed: 18, bounciness: 9, useNativeDriver: true }).start()}
      >
        <Animated.View style={[s.disc, { transform: [{ scale: discScale }] }]}>
          {/* dark-green disc with soft green glow layers */}
          <View style={[s.inner, { width: 128, height: 128, borderRadius: 64, backgroundColor: `rgba(${ORANGE.rgb},0.07)` }]} />
          <View style={[s.inner, { width: 98, height: 98, borderRadius: 49, backgroundColor: `rgba(${ORANGE.rgb},0.10)` }]} />
          <View style={[s.inner, { width: 68, height: 68, borderRadius: 34, backgroundColor: `rgba(${ORANGE.rgb},0.12)` }]} />
          <Animated.View style={[s.inner, { width: 128, height: 128, borderRadius: 64, backgroundColor: `rgba(${GREEN.rgb},0.14)`, opacity: act }]} />
          <Animated.View style={[s.inner, { width: 98, height: 98, borderRadius: 49, backgroundColor: `rgba(${GREEN.rgb},0.18)`, opacity: act }]} />
          <Animated.View style={[s.inner, { width: 68, height: 68, borderRadius: 34, backgroundColor: `rgba(${GREEN.rgb},0.24)`, opacity: act }]} />
          {/* frosted glass layer: breaks when the connection turns on */}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: glassOp }]}>
            <View style={s.glassFill} />
            <View style={s.glassShine} />
          </Animated.View>
          {busy ? (
            <ActivityIndicator size="large" color={C.green} />
          ) : (
            <View>
              <Animated.View style={{ opacity: inv }}><Glyph color="#FFF1E3" /></Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, { opacity: act }]}><Glyph color={GREEN.green} /></Animated.View>
            </View>
          )}
        </Animated.View>
      </Pressable>

      {burst && (<>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 150,
          height: 150,
          borderRadius: 75,
          borderWidth: 3,
          borderColor: 'rgba(160,255,225,0.9)',
          opacity: shat.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.9, 0] }),
          transform: [{ scale: shat.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.5] }) }],
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: 142,
          height: 142,
          borderRadius: 71,
          backgroundColor: 'rgba(255,255,255,0.85)',
          opacity: shat.interpolate({ inputRange: [0, 0.06, 0.3], outputRange: [0, 0.9, 0] }),
        }}
      />
      {CRACKS.map((c, i) => (
        <Animated.View
          key={`k${i}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 2,
            height: c.len,
            borderRadius: 1,
            backgroundColor: 'rgba(235,255,247,0.9)',
            opacity: shat.interpolate({ inputRange: [0, 0.04, 0.3, 0.55], outputRange: [0, 1, 0.9, 0] }),
            transform: [{ rotate: `${c.a}deg` }, { translateY: -(c.len / 2 + 14) }],
          }}
        />
      ))}
      {SHARDS.map((sh, i) => {
        const rad = (sh.a * Math.PI) / 180;
        const x0 = Math.cos(rad) * 46;
        const y0 = Math.sin(rad) * 46;
        const x1 = Math.cos(rad) * (46 + sh.d);
        const y1 = Math.sin(rad) * (46 + sh.d);
        return (
          <Animated.View
            key={`s${i}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 0,
              height: 0,
              borderLeftWidth: sh.w / 2,
              borderRightWidth: sh.w / 2,
              borderBottomWidth: sh.h,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderBottomColor: sh.c,
              opacity: shat.interpolate({ inputRange: [0, 0.06, 0.7, 1], outputRange: [0, 1, 0.85, 0] }),
              transform: [
                { translateX: shat.interpolate({ inputRange: [0, 1], outputRange: [x0, x1] }) },
                { translateY: shat.interpolate({ inputRange: [0, 1], outputRange: [y0, y1] }) },
                { rotate: shat.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${sh.s}deg`] }) },
                { scale: shat.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) },
              ],
            }}
          />
        );
      })}
      </>)}
    </View>
  );
});

function Row({ fa, icon, title, sub, onPress, right, last }) {
  const { C, s } = useTheme();
  const dir = fa ? 'row-reverse' : 'row';
  const ta = fa ? 'right' : 'left';
  const inner = (
    <View>
      <View style={[s.row, { flexDirection: dir }]}>
        <View style={s.iconBox}>
          <Text style={s.iconTxt}>{icon}</Text>
        </View>
        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={[s.rowTitle, { textAlign: ta }]}>{title}</Text>
          {!!sub && <Text style={[s.rowSub, { textAlign: ta }]}>{sub}</Text>}
        </View>
        {right !== undefined ? right : onPress ? <Text style={s.chev}>{fa ? '‹' : '›'}</Text> : null}
      </View>
      {!last && <View style={[s.sep, fa ? { marginRight: 64, marginLeft: 0 } : { marginLeft: 64, marginRight: 0 }]} />}
    </View>
  );
  if (!onPress) return inner;
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={onPress}>
      {inner}
    </TouchableOpacity>
  );
}

function Header({ fa, title, onBack }) {
  const { C, s } = useTheme();
  return (
    <View style={s.header}>
      <Text style={s.headerTitle}>{title}</Text>
      <TouchableOpacity onPress={onBack} style={[s.backBtn, fa ? { right: 2 } : { left: 2 }]} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
        <Text style={s.backTxt}>{fa ? '›' : '‹'}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Field({ label, value, onChangeText, placeholder, valid }) {
  const { C, s } = useTheme();
  const bad = value.length > 0 && !valid;
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.ph}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="visible-password"
        style={[s.input, bad && { borderColor: C.bad }]}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  App                                                                */
/* ------------------------------------------------------------------ */
export default function App() {
  const [screen, setScreen] = useState('home'); // home | settings | custom
  const [lang, setLang] = useState('fa');
  const [autoConnect, setAutoConnect] = useState(false);
  const [deviceId, setDeviceId] = useState('');

  const [games, setGames] = useState(DEFAULT_GAMES);
  const [gameId, setGameId] = useState('pubg');
  const [mode, setMode] = useState('auto'); // auto | custom
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [formErr, setFormErr] = useState('');

  const [v4a, setV4a] = useState('8.8.8.8');
  const [v4b, setV4b] = useState('8.8.4.4');
  const [v6a, setV6a] = useState('2001:4860:4860::8888');
  const [v6b, setV6b] = useState('2001:4860:4860::8844');
  const [useV6, setUseV6] = useState(true);
  const [preset, setPreset] = useState('google');

  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState('');
  const [pingMs, setPingMs] = useState(null);
  const [wgCfg, setWgCfg] = useState('');
  const [wgList, setWgList] = useState([]); // [{ id, name, cfg }]
  const [wgSel, setWgSel] = useState('');
  const [dnsCc, setDnsCc] = useState('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuAnim = useRef(new Animated.Value(0)).current;
  const [ovpnCfg, setOvpnCfg] = useState('');
  const [v2Cfg, setV2Cfg] = useState('');
  const [vpnType, setVpnType] = useState('wg'); // wg | ovpn | v2
  const [scanOpen, setScanOpen] = useState(false);
  const [vpnErr, setVpnErr] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [shizuku, setShizuku] = useState(false);
  const [pings, setPings] = useState({});
  const [testing, setTesting] = useState(false);
  const [pubg, setPubg] = useState(makePubg('balanced'));
  const [pubgTab, setPubgTab] = useState('cam');
  const [connType, setConnType] = useState('dns'); // dns | wg | ovpn | v2
  const [phone, setPhone] = useState({ cls: 'mid', fingers: 3 });
  const shizukuOn = useRef(false);
  const flash = useRef(new Animated.Value(0)).current;
  const firstFlash = useRef(true);

  const autoDone = useRef(false);
  const connectRef = useRef(null);
  const powerRef = useRef(null);
  const stablePower = useCallback(() => { if (powerRef.current) powerRef.current(); }, []);

  const theme = useMemo(() => { const P = on ? GREEN : ORANGE; return { C: P, s: makeStyles(P) }; }, [on]);
  const { C, s } = theme;
  const t = T[lang];
  const fa = lang === 'fa';
  const ta = fa ? 'right' : 'left';
  const rowDir = fa ? 'row-reverse' : 'row';

  /* load saved settings */
  useEffect(() => {
    (async () => {
      let id = '';
      try {
        if (DnsVpn) {
          const raw = await DnsVpn.loadPrefs();
          if (raw) {
            const p = JSON.parse(raw);
            if (p.lang) setLang(p.lang);
            if (typeof p.autoConnect === 'boolean') setAutoConnect(p.autoConnect);
            if (Array.isArray(p.games) && p.games.length && p.games.every((g) => g && g.id && g.name && Array.isArray(g.domains))) setGames(p.games);
            if (p.gameId) setGameId(p.gameId);
            if (p.mode) setMode(p.mode);
            if (p.v4a !== undefined) setV4a(p.v4a);
            if (p.v4b !== undefined) setV4b(p.v4b);
            if (p.v6a !== undefined) setV6a(p.v6a);
            if (p.v6b !== undefined) setV6b(p.v6b);
            if (typeof p.useV6 === 'boolean') setUseV6(p.useV6);
            if (p.preset) setPreset(p.preset);
            if (typeof p.wgCfg === 'string') setWgCfg(p.wgCfg);
            if (Array.isArray(p.wgList)) setWgList(p.wgList.filter((x) => x && x.id && typeof x.cfg === 'string'));
            if (typeof p.wgSel === 'string') setWgSel(p.wgSel);
            if (CC_KEYS.includes(p.dnsCc)) setDnsCc(p.dnsCc);
            if (typeof p.ovpnCfg === 'string') setOvpnCfg(p.ovpnCfg);
            if (typeof p.v2Cfg === 'string') setV2Cfg(p.v2Cfg);
            if (typeof p.shizuku === 'boolean') setShizuku(p.shizuku);
            if (p.pubg && Array.isArray(p.pubg.cam) && p.pubg.cam.length === 7 && Array.isArray(p.pubg.ads) && Array.isArray(p.pubg.gyro)) setPubg(p.pubg);
            if (['dns', 'wg', 'ovpn', 'v2'].includes(p.connType)) setConnType(p.connType);
            if (p.phone && p.phone.cls) setPhone(p.phone);
            if (p.deviceId) id = p.deviceId;
          }
          setOn(await DnsVpn.isRunning());
        }
      } catch (e) {}
      setDeviceId(id || makeId());
      setLoaded(true);
    })();
    const timer = setInterval(() => {
      if (DnsVpn) DnsVpn.isRunning().then((r) => setOn(r || shizukuOn.current)).catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  /* save settings */
  useEffect(() => {
    if (!loaded || !DnsVpn) return;
    DnsVpn.savePrefs(JSON.stringify({ lang, autoConnect, games, gameId, mode, v4a, v4b, v6a, v6b, useV6, preset, deviceId, wgCfg, wgList, wgSel, dnsCc, ovpnCfg, v2Cfg, shizuku, pubg, connType, phone }));
  }, [loaded, lang, autoConnect, games, gameId, mode, v4a, v4b, v6a, v6b, useV6, preset, deviceId, wgCfg, wgList, wgSel, dnsCc, ovpnCfg, v2Cfg, shizuku, pubg, connType, phone]);

  /* ping is only shown while connected */
  useEffect(() => { if (!on) setPingMs(null); }, [on]);

  /* soft colour wash when the theme flips orange <-> green */
  useEffect(() => {
    if (firstFlash.current) { firstFlash.current = false; return; }
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [on, flash]);

  const openMenu = () => {
    setMenuOpen(true);
    Animated.timing(menuAnim, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };
  const closeMenu = (after) => {
    Animated.timing(menuAnim, { toValue: 0, duration: 190, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      setMenuOpen(false);
      if (typeof after === 'function') after();
    });
  };

  /* Android back button */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) { closeMenu(); return true; }
      if (scanOpen) { setScanOpen(false); return true; }
      if (screen !== 'home') {
        setScreen(screen === 'custom' ? 'settings' : 'home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screen, scanOpen, menuOpen]);

  /* auto connect when the app opens */
  useEffect(() => {
    if (loaded && autoConnect && !autoDone.current) {
      autoDone.current = true;
      if (!on && mode === 'auto' && connectRef.current) connectRef.current({ mode: 'auto', gameId });
    }
  }, [loaded]); // eslint-disable-line

  const game = games.find((g) => g.id === gameId) || games[0];

  /* ---------------- actions ---------------- */
  const customList = () => {
    const list = [v4a, v4b].filter(isV4);
    if (useV6) list.push(...[v6a, v6b].filter(isV6));
    return list;
  };

  const connect = async (opts) => {
    const m = (opts && opts.mode) || mode;
    const g = games.find((x) => x.id === ((opts && opts.gameId) || gameId)) || games[0];
    setFailed(false);
    setMsg('');
    if (!DnsVpn) { setMsg(t.noModule); setFailed(true); return; }
    setBusy(true);
    try {
      let list;
      let fallbackMs = null;
      let dotHost = null;
      if (shizukuOn.current && DnsVpn.shizukuClear) {
        try { await DnsVpn.shizukuClear(); } catch (e) {}
        shizukuOn.current = false;
      }
      if (m === 'custom') {
        list = (opts && opts.list) || customList();
        if (!list.length) throw new Error(t.noValid);
        const pr = DNS_LIST.find((p) => p.v4[0] === list[0]);
        dotHost = (pr && pr.dot) || null;
      } else {
        const res = await scanGame(g, dnsCc);
        if (!res.length) throw new Error(t.noServer);
        const best = res[0];
        list = [...best.c.v4, ...(useV6 ? best.c.v6.filter(isV6) : [])];
        fallbackMs = Math.max(1, Math.round(best.ms));
        dotHost = best.c.dot || null;
      }
      let quick = false;
      if (shizuku && dotHost) {
        if (DnsVpn.shizukuSetPrivateDns) {
          try { await DnsVpn.shizukuSetPrivateDns(dotHost); quick = true; } catch (e) { setMsg(t.shizukuFail); }
        } else {
          setMsg(t.shizukuNo);
        }
      }
      shizukuOn.current = quick;
      if (!quick) await DnsVpn.start(list);
      await new Promise((r) => setTimeout(r, quick ? 150 : 800));
      const running = quick ? true : await DnsVpn.isRunning();
      setOn(running);
      if (!running) setFailed(true);
      else {
        const dom = g.domains && g.domains.length ? g.domains[0] : 'google.com';
        const ms = await measurePing(list[0], dom);
        setPingMs(ms !== null ? ms : fallbackMs);
      }
    } catch (e) {
      setMsg(e && e.code === 'DENIED' ? t.denied : (e && e.message) || '');
      setFailed(true);
    }
    setBusy(false);
  };
  connectRef.current = connect;

  const getCfg = (type) => (type === 'wg' ? wgCfg : type === 'ovpn' ? ovpnCfg : v2Cfg);
  const setCfgFor = (type, v) => (type === 'wg' ? setWgCfg : type === 'ovpn' ? setOvpnCfg : setV2Cfg)(v);

  // OpenVPN / V2Ray: hand the config to a client app installed on the phone
  const launchExternal = async (type, cfg) => {
    try {
      const first = cfg.split(/\s+/)[0];
      if (type === 'v2' && /^(vmess|vless|trojan|ss):\/\//i.test(first)) {
        try { await Linking.openURL(first); return; } catch (e) {}
      }
      await Share.share({ message: cfg });
      setVpnErr(t.extShared);
    } catch (e) {
      setVpnErr(t.extFail);
    }
  };

  const connectVpn = async (type) => {
    const cfg = getCfg(type).trim();
    setVpnErr('');
    const fail = (m) => { setVpnErr(m); setMsg(m); setFailed(true); };
    const valid = type === 'wg'
      ? cfg.includes('[Interface]') && cfg.includes('[Peer]')
      : type === 'ovpn'
        ? /^\s*remote\s+/m.test(cfg)
        : /^(vmess|vless|trojan|ss):\/\//im.test(cfg) || cfg.startsWith('{');
    if (!valid) {
      fail(type === 'wg' ? t.wgInvalid : type === 'ovpn' ? t.ovpnInvalid : t.v2Invalid);
      return;
    }
    if (type === 'ovpn') { await launchExternal(type, cfg); return; }
    let fn = DnsVpn && DnsVpn.startWireGuard;
    let payload = cfg;
    if (type === 'v2') {
      let hasEngine = false;
      try { hasEngine = !!(DnsVpn && DnsVpn.startV2Ray && DnsVpn.v2rayAvailable && (await DnsVpn.v2rayAvailable())); } catch (e) {}
      if (!hasEngine) { await launchExternal(type, cfg); return; }
      try { payload = buildXrayConfig(cfg); } catch (e) { fail(t.v2Invalid); return; }
      fn = DnsVpn.startV2Ray;
    }
    if (!fn) { fail(DnsVpn ? t.vpnNoNative : t.noModule); return; }
    setBusy(true);
    setConnType(type);
    setFailed(false);
    setMsg('');
    try {
      if (shizukuOn.current && DnsVpn.shizukuClear) {
        try { await DnsVpn.shizukuClear(); } catch (e) {}
        shizukuOn.current = false;
      }
      if (on) { try { await DnsVpn.stop(); } catch (e) {} }
      await fn.call(DnsVpn, payload);
      await new Promise((r) => setTimeout(r, 800));
      const running = await DnsVpn.isRunning();
      setOn(running);
      setPingMs(null);
      if (running) { setFailed(false); setMsg(''); setScreen('home'); } else fail(t.failTxt);
    } catch (e) {
      fail(e && e.code === 'DENIED' ? t.denied : (e && e.message) || t.failTxt);
    }
    setBusy(false);
  };

  // pick a config file (.conf / .ovpn / .json / .txt) and read it
  const importFile = async (type) => {
    setVpnErr('');
    let EDP = null;
    try { EDP = require('expo-document-picker'); } catch (e) {}
    if (EDP && EDP.getDocumentAsync) {
      try {
        const r = await EDP.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: type === 'wg' });
        if (r.canceled) return;
        const assets = r.assets || [];
        if (type === 'wg') {
          const added = [];
          let bad = 0;
          for (const a of assets) {
            try {
              const txt = await (await fetch(a.uri)).text();
              if (txt.includes('[Interface]') && txt.includes('[Peer]')) {
                added.push({ id: makeId(), name: String(a.name || 'WireGuard').replace(/\.(conf|txt)$/i, ''), cfg: txt });
              } else bad += 1;
            } catch (e) { bad += 1; }
          }
          if (added.length) {
            setWgList((l) => [...l, ...added]);
            setWgSel(added[0].id);
            setWgCfg(added[0].cfg);
          }
          if (!added.length) throw new Error('none');
          setVpnErr(`${added.length} ${t.wgAdded}${bad ? ` · ${bad} ${t.wgSkipped}` : ''}`);
          return;
        }
        const uri = assets[0] && assets[0].uri;
        const txt = await (await fetch(uri)).text();
        if (!txt.trim()) throw new Error('empty');
        setCfgFor(type, txt);
      } catch (e) { setVpnErr(t.fileFail); }
      return;
    }
    let DP = null;
    try { DP = require('react-native-document-picker'); } catch (e) {}
    if (!DP) { setVpnErr(t.noPicker); return; }
    try {
      const picker = DP.default && DP.default.pickSingle ? DP.default : DP;
      const res = await picker.pickSingle({ type: [(picker.types && picker.types.allFiles) || '*/*'], copyTo: 'cachesDirectory' });
      const r = Array.isArray(res) ? res[0] : res;
      const uri = (r && (r.fileCopyUri || r.uri)) || '';
      const txt = await (await fetch(uri)).text();
      if (!txt.trim()) throw new Error('empty');
      setCfgFor(type, txt);
    } catch (e) {
      const c = e && e.code;
      if (c !== 'DOCUMENT_PICKER_CANCELED' && c !== 'OPERATION_CANCELED') setVpnErr(t.fileFail);
    }
  };

  // scan a QR that holds the config
  const openScan = async () => {
    setVpnErr('');
    let ck = null;
    try { ck = require('react-native-camera-kit'); } catch (e) {}
    if (!ck || !ck.Camera) { setVpnErr(t.noCamera); return; }
    if (Platform.OS === 'android') {
      const g = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
      if (g !== PermissionsAndroid.RESULTS.GRANTED) { setVpnErr(t.camDenied); return; }
    }
    setScanOpen(true);
  };
  const onScanned = (e) => {
    const v = e && e.nativeEvent && e.nativeEvent.codeStringValue;
    if (!v) return;
    setScanOpen(false);
    setCfgFor(vpnType, v);
  };

  const disconnect = async () => {
    if (!DnsVpn) return;
    setBusy(true);
    if (shizukuOn.current && DnsVpn.shizukuClear) {
      try { await DnsVpn.shizukuClear(); } catch (e) {}
    }
    shizukuOn.current = false;
    try { await DnsVpn.stop(); } catch (e) {}
    setOn(false);
    setFailed(false);
    setMsg('');
    setBusy(false);
  };

  const onPower = () => {
    if (busy) return;
    if (on) { disconnect(); return; }
    if (connType === 'dns') { connect({ mode, gameId }); return; }
    if (!getCfg(connType).trim()) { setVpnType(connType); setVpnErr(''); setScreen('vpn'); return; }
    connectVpn(connType);
  };

  powerRef.current = onPower;

  const pickGame = (id) => {
    if (busy || editing) return;
    setGameId(id);
    setMode('auto');
    if (on) connect({ mode: 'auto', gameId: id });
  };

  const addGame = () => {
    const name = newName.trim();
    if (!name) { setFormErr(t.needName); return; }
    let domains = [];
    const raw = newDomain.trim();
    if (raw) {
      const parts = raw.split(/[\s,،;]+/).filter(Boolean).map(cleanDomain);
      if (parts.some((d) => !d)) { setFormErr(t.invalidDomain); return; }
      domains = parts;
    }
    smooth();
    const g = { id: `u${Date.now()}`, name, domains };
    setGames((prev) => [...prev, g]);
    setGameId(g.id);
    setMode('auto');
    setNewName(''); setNewDomain(''); setFormErr('');
    setAddOpen(false);
    setShowAll(true);
  };

  const removeGame = (id) => {
    if (games.length <= 1) return;
    smooth();
    const next = games.filter((g) => g.id !== id);
    setGames(next);
    if (gameId === id) setGameId(next[0].id);
  };

  const restoreGames = () => {
    smooth();
    setGames(DEFAULT_GAMES);
    setGameId('pubg');
    setEditing(false);
  };

  const edit = (setter) => (v) => { setter(v.trim()); setPreset('custom'); };
  const applyPreset = (p) => {
    setPreset(p.id);
    setV4a(p.v4[0] || ''); setV4b(p.v4[1] || '');
    setV6a(p.v6[0] || ''); setV6b(p.v6[1] || '');
  };

  const testAll = async () => {
    if (testing) return;
    setTesting(true);
    const doms = game.domains && game.domains.length ? game.domains : ['google.com'];
    const out = {};
    await Promise.all(dnsPool(dnsCc).map(async (c) => { out[c.id] = await scoreDns(c, doms); }));
    setPings(out);
    setTesting(false);
  };

  const chooseDns = (p) => {
    applyPreset(p);
    setMode('custom');
    if (on && !busy) connect({ mode: 'custom', list: [...p.v4, ...(useV6 ? p.v6 : [])] });
  };
  const setAutoMode = () => {
    if (mode === 'auto') return;
    setMode('auto');
    if (on && !busy) connect({ mode: 'auto', gameId });
  };
  const setChooseMode = () => { if (mode !== 'custom') setMode('custom'); };

  const pubgSet = (key, i, d) => setPubg((p) => {
    const arr = p[key].slice();
    const max = key === 'gyro' ? 400 : 300;
    arr[i] = Math.max(1, Math.min(max, arr[i] + d));
    return { ...p, preset: 'custom', [key]: arr };
  });
  const pubgShare = () => {
    const line = (label, arr) => `${label}: ${SCOPES.map((n, i) => `${n} ${arr[i]}%`).join(' | ')}`;
    Share.share({ message: [line('Camera', pubg.cam), line('ADS', pubg.ads), line('Gyro', pubg.gyro)].join('\n') }).catch(() => {});
  };

  const topPad = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 44) + 6;

  /* ---------------- HOME ---------------- */
  const renderHome = () => {
    const status = busy ? 'work' : on ? 'ok' : failed ? 'fail' : 'idle';
    const title = status === 'work' ? t.connecting : status === 'ok' ? t.okTxt : status === 'fail' ? t.failTxt : t.notConnected;
    const color = status === 'ok' ? C.green : status === 'fail' ? C.bad : C.text;
    const sub = status === 'idle' ? t.tapConnect : status === 'fail' ? msg : status === 'ok' && pingMs !== null ? `${t.pingIs}: ${fa ? toFa(pingMs) : pingMs} ms` : '';
    const shown = showAll ? games : games.slice(0, 3);
    const more = games.length - 3;
    const okPings = Object.values(pings).filter((v) => v >= 0);
    const bestMs = okPings.length ? Math.min(...okPings) : null;

    return (
      <ScrollView contentContainerStyle={[s.scroll, { paddingTop: topPad }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[s.topbar, { flexDirection: fa ? 'row' : 'row-reverse' }]}>
          <TouchableOpacity style={s.menuBtn} onPress={openMenu} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={s.gearTxt}>☰</Text>
          </TouchableOpacity>
          <Logo />
        </View>

        <PowerButton on={on} busy={busy} onPress={stablePower} />

        <View style={[s.statusPill, {
          borderColor: status === 'ok' ? `rgba(${C.rgb},0.4)` : status === 'fail' ? 'rgba(255,77,106,0.4)' : 'transparent',
          backgroundColor: status === 'ok' ? `rgba(${C.rgb},0.10)` : status === 'fail' ? 'rgba(255,77,106,0.10)' : 'transparent',
        }]}>
          <Text style={[s.status, { color }]}>
            {status === 'ok' ? '✓  ' : status === 'fail' ? '✕  ' : ''}
            {title}
          </Text>
        </View>
        {!!sub && <Text style={[s.statusSub, status === 'ok' && { color: C.green, fontSize: 15, fontWeight: '800' }]} numberOfLines={2}>{sub}</Text>}

        {/* connection type */}
        <View style={[s.card, { marginTop: 12, padding: 6 }]}>
          <View style={[s.seg, { flexDirection: rowDir }]}>
            {[['dns', 'DNS'], ['wg', 'WireGuard'], ['ovpn', 'OpenVPN'], ['v2', 'V2Ray']].map(([k, label]) => (
              <TouchableOpacity key={k} activeOpacity={0.8} style={[s.segBtn, connType === k && s.segOn]} onPress={() => { if (!busy) setConnType(k); }}>
                <Text style={[s.segTxt, { fontSize: 11.5 }, connType === k && { color: '#fff' }]} numberOfLines={1}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {connType === 'dns' && (
        <>
        {/* DNS: auto / choose */}
        <View style={[s.card, { marginTop: 14, padding: 10 }]}>
          <Text style={[s.cardHead, { textAlign: ta, marginBottom: 6 }]}>{t.dnsSec}</Text>
          <View style={[s.seg, { flexDirection: rowDir }]}>
            <TouchableOpacity activeOpacity={0.8} style={[s.segBtn, mode === 'auto' && s.segOn]} onPress={setAutoMode}>
              <Text style={[s.segTxt, mode === 'auto' && { color: '#fff' }]}>{`🤖  ${t.modeAuto}`}</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.8} style={[s.segBtn, mode === 'custom' && s.segOn]} onPress={setChooseMode}>
              <Text style={[s.segTxt, mode === 'custom' && { color: '#fff' }]}>{`🎯  ${t.modeChoose}`}</Text>
            </TouchableOpacity>
          </View>
          <Text style={[s.cardHead, { textAlign: ta, marginTop: 10 }]}>{t.ccTitle}</Text>
          <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start', marginTop: 4 }]}>
                {CC_KEYS.map((k) => (
                  <TouchableOpacity key={k} activeOpacity={0.8} onPress={() => setDnsCc(k)} style={[s.chip, dnsCc === k && s.chipOn]}>
                    <Text style={[s.chipTxt, dnsCc === k && { color: '#fff' }]}>{t[k === 'all' ? 'ccAll' : `cc${k}`]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
          <Text style={[s.note, { textAlign: ta }]}>{mode === 'auto' ? t.autoHint : t.chooseHint}</Text>
          {mode === 'custom' && (
            <Appear dy={-6}>
              <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start', marginTop: 10 }]}>
                {dnsPool(dnsCc).map((p) => {
                  const sel = preset === p.id;
                  const ms = pings[p.id];
                  const hasMs = ms !== undefined && ms >= 0;
                  const best = hasMs && bestMs !== null && ms === bestMs;
                  const shown = hasMs ? Math.round(ms) : null;
                  return (
                    <TouchableOpacity key={p.id} activeOpacity={0.8} onPress={() => chooseDns(p)} style={[s.chip, sel && s.chipOn]}>
                      <Text style={[s.chipTxt, sel && { color: '#fff' }]}>
                        {`${best ? '⚡ ' : ''}${p.name}${hasMs ? `  ${fa ? toFa(shown) : shown}ms` : ''}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity disabled={testing} activeOpacity={0.8} onPress={testAll} style={[s.btn, { marginTop: 6, opacity: testing ? 0.6 : 1 }]}>
                <Text style={s.btnTxt}>{testing ? t.testing : `⚡  ${t.testAll}`}</Text>
              </TouchableOpacity>
            </Appear>
          )}
        </View>

        {/* games */}
        <View style={[s.card, { marginTop: 14, padding: 10 }]}>
          <View style={[s.headRow, { flexDirection: rowDir }]}>
            <Text style={[s.cardHead, { flex: 1, textAlign: ta }]}>{t.supported}</Text>
            <View style={{ flexDirection: 'row' }}>
              <TouchableOpacity activeOpacity={0.8} style={[s.pill, addOpen && s.pillOn]} onPress={() => { smooth(); setAddOpen(!addOpen); setFormErr(''); }}>
                <Text style={[s.pillTxt, addOpen && { color: '#fff' }]}>{`+ ${t.add}`}</Text>
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.8} style={[s.pill, { marginLeft: 6 }, editing && s.pillOn]} onPress={() => { smooth(); setEditing(!editing); }}>
                <Text style={[s.pillTxt, editing && { color: '#fff' }]}>{editing ? t.done : t.edit}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {addOpen && (
            <Appear style={s.addBox} dy={-8}>
              <TextInput
                value={newName}
                onChangeText={(v) => { setNewName(v); setFormErr(''); }}
                placeholder={t.appName}
                placeholderTextColor={C.ph}
                style={[s.input, { textAlign: ta }]}
              />
              <TextInput
                value={newDomain}
                onChangeText={(v) => { setNewDomain(v); setFormErr(''); }}
                placeholder={t.appDomain}
                placeholderTextColor={C.ph}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[s.input, { marginTop: 8 }]}
              />
              <Text style={[s.note, { textAlign: ta }]}>{t.appNote}</Text>
              {!!formErr && <Text style={[s.err, { textAlign: ta }]}>{formErr}</Text>}
              <View style={{ flexDirection: 'row', marginTop: 10 }}>
                <TouchableOpacity activeOpacity={0.8} style={[s.btn, s.btnOn, { flex: 1, marginRight: 8 }]} onPress={addGame}>
                  <Text style={[s.btnTxt, { color: '#fff' }]}>{t.save}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.8} style={[s.btn, { flex: 0.6 }]} onPress={() => { smooth(); setAddOpen(false); setFormErr(''); }}>
                  <Text style={s.btnTxt}>{t.cancel}</Text>
                </TouchableOpacity>
              </View>
            </Appear>
          )}

          {shown.map((g) => (
            <GameRow
              key={g.id}
              g={g}
              fa={fa}
              sel={mode === 'auto' && g.id === gameId}
              editing={editing}
              canDelete={games.length > 1}
              onPick={pickGame}
              onRemove={removeGame}
            />
          ))}

          {games.length > 3 && !editing && (
            <TouchableOpacity onPress={() => { smooth(); setShowAll(!showAll); }} style={s.moreBtn}>
              <Text style={s.moreTxt}>{showAll ? `${t.showLess} ⌃` : `${t.showAll} (${fa ? toFa(more) : more}) ⌄`}</Text>
            </TouchableOpacity>
          )}

          {editing && (
            <TouchableOpacity onPress={restoreGames} style={s.moreBtn}>
              <Text style={[s.moreTxt, { color: C.blue }]}>{t.restore}</Text>
            </TouchableOpacity>
          )}
        </View>

        </>
        )}

        {connType !== 'dns' && (
          <Appear dy={-6}>
            <View style={[s.card, { marginTop: 14, padding: 14 }]}>
              <Text style={[s.rowTitle, { textAlign: ta }]}>{connType === 'wg' ? t.wg : connType === 'ovpn' ? t.ovpn : t.v2ray}</Text>
              <Text style={[s.rowSub, { textAlign: ta, marginTop: 4 }]}>{getCfg(connType).trim() ? t.cfgSaved : t.cfgNone}</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => { setVpnType(connType); setVpnErr(''); setScreen('vpn'); }}
                style={[s.btn, s.btnOn, { marginTop: 12 }]}
              >
                <Text style={[s.btnTxt, { color: '#fff' }]}>{t.editCfg}</Text>
              </TouchableOpacity>
            </View>
          </Appear>
        )}

        <TouchableOpacity activeOpacity={0.8} onPress={() => setScreen('pubg')} style={[s.joinBtn, { flexDirection: rowDir }]}>
          <Text style={{ fontSize: 19, lineHeight: 24 }}>🎯</Text>
          <View style={{ flex: 1, marginHorizontal: 10 }}>
            <Text style={[s.joinTxt, { textAlign: ta, marginHorizontal: 0 }]}>{t.pubgTitle}</Text>
            <Text style={[s.rowSub, { textAlign: ta }]}>{t.pubgSub}</Text>
          </View>
          <Text style={s.chev}>{fa ? '‹' : '›'}</Text>
        </TouchableOpacity>

        <TouchableOpacity activeOpacity={0.8} onPress={openChannel} style={[s.joinBtn, { flexDirection: rowDir }]}>
          <Text style={s.plane}>➤</Text>
          <Text style={[s.joinTxt, { textAlign: ta }]}>{t.join}</Text>
          <Text style={s.chev}>{fa ? '‹' : '›'}</Text>
        </TouchableOpacity>

        <Text style={[s.footer, { textAlign: ta }]}>{t.footer}</Text>
      </ScrollView>
    );
  };

  /* ---------------- SETTINGS ---------------- */
  const renderSettings = () => (
    <ScrollView contentContainerStyle={[s.scroll, { paddingTop: topPad }]} showsVerticalScrollIndicator={false}>
      <Header fa={fa} title={t.settings} onBack={() => setScreen('home')} />

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.general}</Text>
      <View style={s.card}>
        <Row
          fa={fa}
          icon="⚡"
          title={t.autoConnect}
          sub={t.autoConnectSub}
          right={<Switch value={autoConnect} onValueChange={setAutoConnect} trackColor={{ false: C.track, true: C.btn }} thumbColor="#FFFFFF" />}
        />
        <Row
          fa={fa}
          icon="🚀"
          title={t.shizuku}
          sub={t.shizukuSub}
          right={<Switch value={shizuku} onValueChange={setShizuku} trackColor={{ false: C.track, true: C.btn }} thumbColor="#FFFFFF" />}
        />
        <Row fa={fa} icon="🌐" title={t.customDns} sub={t.customDnsSub} onPress={() => setScreen('custom')} last />
      </View>

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.vpnSec}</Text>
      <View style={s.card}>
        <Row fa={fa} icon="🛡" title={t.wg} sub={t.wgSub} onPress={() => { setVpnType('wg'); setVpnErr(''); setScreen('vpn'); }} />
        <Row fa={fa} icon="🔐" title={t.ovpn} sub={t.ovpnSub} onPress={() => { setVpnType('ovpn'); setVpnErr(''); setScreen('vpn'); }} />
        <Row fa={fa} icon="⚡" title={t.v2ray} sub={t.v2raySub} onPress={() => { setVpnType('v2'); setVpnErr(''); setScreen('vpn'); }} last />
      </View>

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.language}</Text>
      <View style={[s.card, { padding: 6 }]}>
        <View style={[s.seg, { flexDirection: rowDir }]}>
          <TouchableOpacity style={[s.segBtn, lang === 'fa' && s.segOn]} onPress={() => setLang('fa')}>
            <Text style={[s.segTxt, lang === 'fa' && { color: '#fff' }]}>فارسی</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.segBtn, lang === 'en' && s.segOn]} onPress={() => setLang('en')}>
            <Text style={[s.segTxt, lang === 'en' && { color: '#fff' }]}>English</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.channelSec}</Text>
      <View style={s.card}>
        <Row fa={fa} icon="🎮" title={t.request} onPress={openChannel} />
        <Row fa={fa} icon="✈" title={t.channel} sub={t.channelSub} onPress={openChannel} last />
      </View>

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.device}</Text>
      <View style={s.card}>
        <Row
          fa={fa}
          icon="📱"
          title={t.deviceId}
          sub={deviceId}
          onPress={() => Share.share({ message: deviceId }).catch(() => {})}
          right={<Text style={s.chev}>⧉</Text>}
          last
        />
      </View>
      <Text style={[s.note, { textAlign: ta, marginTop: 8 }]}>{t.deviceNote}</Text>

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.about}</Text>
      <View style={s.card}>
        <Row fa={fa} icon="✨" title={t.update} sub={t.updateSub} onPress={openChannel} />
        <Row fa={fa} icon="ℹ" title="Abrino DNS" sub={`${t.version} ${fa ? toFa(VERSION) : VERSION}`} last />
      </View>
    </ScrollView>
  );

  /* ---------------- CUSTOM DNS ---------------- */
  const renderCustom = () => (
    <ScrollView contentContainerStyle={[s.scroll, { paddingTop: topPad }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Header fa={fa} title={t.customTitle} onBack={() => setScreen('settings')} />

      <Text style={[s.secTitle, { textAlign: ta }]}>{t.ccTitle}</Text>
      <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start', marginTop: 0 }]}>
                {CC_KEYS.map((k) => (
                  <TouchableOpacity key={k} activeOpacity={0.8} onPress={() => setDnsCc(k)} style={[s.chip, dnsCc === k && s.chipOn]}>
                    <Text style={[s.chipTxt, dnsCc === k && { color: '#fff' }]}>{t[k === 'all' ? 'ccAll' : `cc${k}`]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
      <Text style={[s.secTitle, { textAlign: ta }]}>{t.presets}</Text>
      <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start' }]}>
        {dnsPool(dnsCc).map((p) => {
          const sel = preset === p.id;
          return (
            <TouchableOpacity key={p.id} activeOpacity={0.8} onPress={() => applyPreset(p)} style={[s.chip, sel && s.chipOn]}>
              <Text style={[s.chipTxt, sel && { color: '#fff' }]}>{p.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={[s.card, { padding: 14, marginTop: 14 }]}>
        <Text style={[s.cardHead, { textAlign: ta }]}>{t.v4}</Text>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}><Field label="DNS 1" value={v4a} onChangeText={edit(setV4a)} placeholder="8.8.8.8" valid={isV4(v4a)} /></View>
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}><Field label="DNS 2" value={v4b} onChangeText={edit(setV4b)} placeholder="8.8.4.4" valid={isV4(v4b)} /></View>
        </View>
      </View>

      <View style={[s.card, { padding: 14, marginTop: 12 }]}>
        <View style={[s.headRow, { flexDirection: rowDir }]}>
          <Text style={s.cardHead}>{t.v6}</Text>
          <Switch value={useV6} onValueChange={setUseV6} trackColor={{ false: C.track, true: C.btn }} thumbColor="#FFFFFF" />
        </View>
        <View style={{ opacity: useV6 ? 1 : 0.3 }} pointerEvents={useV6 ? 'auto' : 'none'}>
          <Field label="DNS 1" value={v6a} onChangeText={edit(setV6a)} placeholder="2001:4860:4860::8888" valid={isV6(v6a)} />
          <Field label="DNS 2" value={v6b} onChangeText={edit(setV6b)} placeholder="2001:4860:4860::8844" valid={isV6(v6b)} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        <TouchableOpacity
          disabled={busy}
          activeOpacity={0.8}
          onPress={() => { setMode('custom'); setScreen('home'); connect({ mode: 'custom' }); }}
          style={[s.btn, s.btnOn, { flex: 1, opacity: busy ? 0.5 : 1 }]}
        >
          <Text style={[s.btnTxt, { color: '#fff' }]}>{t.connectCustom}</Text>
        </TouchableOpacity>
      </View>

    </ScrollView>
  );

  /* ---------------- VPN (WireGuard / OpenVPN / V2Ray) ---------------- */
  const renderVpn = () => {
    const title = vpnType === 'wg' ? 'WireGuard' : vpnType === 'ovpn' ? 'OpenVPN' : 'V2Ray';
    const val = getCfg(vpnType);
    const ph = vpnType === 'wg'
      ? '[Interface]\nPrivateKey = ...\n\n[Peer]\nPublicKey = ...'
      : vpnType === 'ovpn' ? 'client\nremote server.example.com 1194' : 'vless://...  vmess://...  trojan://...';

    if (scanOpen) {
      let Cam = null;
      try { Cam = require('react-native-camera-kit').Camera; } catch (e) {}
      return (
        <View style={{ flex: 1, paddingTop: topPad }}>
          <Header fa={fa} title={t.scanTitle} onBack={() => setScanOpen(false)} />
          <Text style={[s.note, { textAlign: 'center', marginVertical: 10 }]}>{t.scanHint}</Text>
          {Cam ? <Cam style={{ flex: 1, margin: 16, borderRadius: 16, overflow: 'hidden' }} scanBarcode showFrame onReadCode={onScanned} /> : null}
        </View>
      );
    }

    return (
      <ScrollView contentContainerStyle={[s.scroll, { paddingTop: topPad }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Header fa={fa} title={title} onBack={() => setScreen('home')} />
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <TouchableOpacity activeOpacity={0.8} onPress={() => importFile(vpnType)} style={[s.btn, { flex: 1, marginRight: 10 }]}>
            <Text style={s.btnTxt}>{`📁  ${t.importFile}`}</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} onPress={openScan} style={[s.btn, { flex: 1 }]}>
            <Text style={s.btnTxt}>{`▣  ${t.scanQr}`}</Text>
          </TouchableOpacity>
        </View>
        {vpnType === 'wg' && (
          <View style={{ marginTop: 12 }}>
            {wgList.length > 0 && (
              <View style={[s.card, { padding: 14 }]}>
                <Text style={[s.cardHead, { textAlign: ta }]}>{`${t.wgListTitle} (${wgList.length})`}</Text>
                <Text style={[s.note, { textAlign: ta, marginTop: 4 }]}>{t.wgSelHint}</Text>
                {wgList.map((x) => {
                  const sel = x.id === wgSel;
                  return (
                    <View key={x.id} style={{ flexDirection: rowDir, alignItems: 'center', marginTop: 10 }}>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => { setWgSel(x.id); setWgCfg(x.cfg); setVpnErr(''); }}
                        style={[s.chip, { flex: 1, marginLeft: 0, marginBottom: 0, borderColor: sel ? C.blue : C.line, borderWidth: sel ? 2 : 1 }]}
                      >
                        <Text numberOfLines={1} style={[s.rowTitle, { textAlign: ta }]}>{`${sel ? '● ' : '○ '}${x.name}`}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setWgList((l) => l.filter((y) => y.id !== x.id));
                          if (sel) { setWgSel(''); setWgCfg(''); }
                        }}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        style={[s.delBtn, { marginHorizontal: 10 }]}
                      >
                        <Text style={{ color: '#FF4D6A', fontSize: 13 }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
            {!!val.trim() && !wgList.some((x) => x.cfg === val) && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => { const id = makeId(); setWgList((l) => [...l, { id, name: `WireGuard ${l.length + 1}`, cfg: val }]); setWgSel(id); }}
                style={[s.btn, { marginTop: 10 }]}
              >
                <Text style={s.btnTxt}>{`＋  ${t.saveToList}`}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        <View style={[s.card, { padding: 14, marginTop: 12 }]}>
          <Text style={[s.cardHead, { textAlign: ta }]}>{t.cfgHint}</Text>
          <TextInput
            value={val}
            onChangeText={(v) => {
              setCfgFor(vpnType, v); setVpnErr('');
              if (vpnType === 'wg' && wgSel) setWgList((l) => l.map((x) => (x.id === wgSel ? { ...x, cfg: v } : x)));
            }}
            placeholder={ph}
            placeholderTextColor={C.ph}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            textAlignVertical="top"
            style={[s.input, { height: 240, marginTop: 10, fontSize: 12.5 }]}
          />
          {!!vpnErr && <Text style={[s.err, { textAlign: ta }]}>{vpnErr}</Text>}
        </View>
        <Text style={[s.note, { textAlign: ta, marginTop: 10 }]}>{vpnType === 'wg' ? t.cfgNote : vpnType === 'v2' ? t.v2Note : t.extNote}</Text>
        <TouchableOpacity disabled={busy} activeOpacity={0.8} onPress={() => connectVpn(vpnType)} style={[s.btn, s.btnOn, { marginTop: 14, opacity: busy ? 0.5 : 1 }]}>
          <Text style={[s.btnTxt, { color: '#fff' }]}>{busy ? t.connecting : vpnType === 'ovpn' ? t.openInClient : t.connectVpn}</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  };

  /* ---------------- PUBG SETTINGS ---------------- */
  const renderPubg = () => {
    const pc = Platform.constants || {};
    const dev = `${pc.Brand || pc.Manufacturer || ''} ${pc.Model || ''}`.trim();
    const sd = Dimensions.get('screen');
    const inches = Math.sqrt(sd.width * sd.width + sd.height * sd.height) / 160;
    const mult = calcMult(phone.cls, phone.fingers, inches);
    const classes = [['budget', t.cBudget], ['mid', t.cMid], ['flagship', t.cFlag], ['tablet', t.cTab]];
    const tabs = [['cam', t.pCam], ['ads', t.pAds], ['gyro', t.pGyro]];
    const presets = [['precise', t.pPrecise], ['balanced', t.pBalanced], ['fast', t.pFast]];
    const vals = pubg[pubgTab];
    const step = pubgTab === 'gyro' ? 10 : 5;
    return (
      <ScrollView contentContainerStyle={[s.scroll, { paddingTop: topPad }]} showsVerticalScrollIndicator={false}>
        <Header fa={fa} title={t.pubgTitle} onBack={() => setScreen('home')} />

        <Text style={[s.secTitle, { textAlign: ta }]}>{t.pPhone}</Text>
        <View style={[s.card, { padding: 14 }]}>
          <Text style={[s.rowTitle, { textAlign: ta }]}>{dev || '—'}</Text>
          <Text style={[s.rowSub, { textAlign: ta }]}>{`${t.pDetected}: ${inches.toFixed(1)}"`}</Text>

          <Text style={[s.cardHead, { textAlign: ta, marginTop: 12 }]}>{t.pClass}</Text>
          <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start', marginTop: 6 }]}>
            {classes.map(([k, label]) => (
              <TouchableOpacity key={k} activeOpacity={0.8} onPress={() => setPhone((p) => ({ ...p, cls: k }))} style={[s.chip, phone.cls === k && s.chipOn]}>
                <Text style={[s.chipTxt, phone.cls === k && { color: '#fff' }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[s.rowSub, { textAlign: ta }]}>{t.pClassHelp[phone.cls]}</Text>

          <Text style={[s.cardHead, { textAlign: ta, marginTop: 12 }]}>{t.pFingers}</Text>
          <View style={[s.chips, { justifyContent: fa ? 'flex-end' : 'flex-start', marginTop: 6 }]}>
            {[2, 3, 4].map((n) => (
              <TouchableOpacity key={n} activeOpacity={0.8} onPress={() => setPhone((p) => ({ ...p, fingers: n }))} style={[s.chip, phone.fingers === n && s.chipOn]}>
                <Text style={[s.chipTxt, phone.fingers === n && { color: '#fff' }]}>{fa ? toFa(n) : n}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[s.rowSub, { textAlign: ta }]}>{t.pFingerHelp[phone.fingers]}</Text>

          <TouchableOpacity activeOpacity={0.8} onPress={() => setPubg(makePubg(mult))} style={[s.btn, s.btnOn, { marginTop: 14 }]}>
            <Text style={[s.btnTxt, { color: '#fff' }]}>{t.pMake}</Text>
          </TouchableOpacity>
          <Text style={[s.note, { textAlign: ta }]}>{`${t.pMult}: ${mult.toFixed(2)}`}</Text>
        </View>

        <Text style={[s.secTitle, { textAlign: ta }]}>{t.pubgPreset}</Text>
        <View style={[s.card, { padding: 6 }]}>
          <View style={[s.seg, { flexDirection: rowDir }]}>
            {presets.map(([k, label]) => (
              <TouchableOpacity key={k} activeOpacity={0.8} style={[s.segBtn, pubg.preset === k && s.segOn]} onPress={() => setPubg(makePubg(k))}>
                <Text style={[s.segTxt, pubg.preset === k && { color: '#fff' }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={[s.card, { padding: 6, marginTop: 12 }]}>
          <View style={[s.seg, { flexDirection: rowDir }]}>
            {tabs.map(([k, label]) => (
              <TouchableOpacity key={k} activeOpacity={0.8} style={[s.segBtn, pubgTab === k && s.segOn]} onPress={() => setPubgTab(k)}>
                <Text style={[s.segTxt, pubgTab === k && { color: '#fff' }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={[s.card, { marginTop: 12, paddingVertical: 4 }]}>
          {SCOPES.map((nm, i) => (
            <View key={nm} style={[s.pRow, { flexDirection: rowDir }]}>
              <Text style={[s.rowTitle, { flex: 1, textAlign: ta }]}>{nm}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity activeOpacity={0.7} style={s.step} onPress={() => pubgSet(pubgTab, i, -step)}>
                  <Text style={s.stepTxt}>−</Text>
                </TouchableOpacity>
                <Text style={s.valTxt}>{`${vals[i]}%`}</Text>
                <TouchableOpacity activeOpacity={0.7} style={s.step} onPress={() => pubgSet(pubgTab, i, step)}>
                  <Text style={s.stepTxt}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
        <Text style={[s.note, { textAlign: ta }]}>{t.pNote}</Text>

        <TouchableOpacity activeOpacity={0.8} onPress={pubgShare} style={[s.btn, s.btnOn, { marginTop: 12 }]}>
          <Text style={[s.btnTxt, { color: '#fff' }]}>{t.pShare}</Text>
        </TouchableOpacity>

        <Text style={[s.secTitle, { textAlign: ta }]}>{t.pTipsHead}</Text>
        <View style={[s.card, { padding: 14 }]}>
          {t.pTips.map((tip, i) => (
            <Text key={i} style={[s.rowSub, { textAlign: ta, marginTop: i ? 8 : 0 }]}>{`• ${tip}`}</Text>
          ))}
        </View>
      </ScrollView>
    );
  };

  const renderDrawer = () => {
    if (!menuOpen) return null;
    const go = (scr, fn) => closeMenu(() => { if (fn) fn(); setScreen(scr); });
    const vpnGo = (type) => go('vpn', () => { setVpnType(type); setVpnErr(''); });
    const dx = menuAnim.interpolate({ inputRange: [0, 1], outputRange: [fa ? 300 : -300, 0] });
    return (
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', opacity: menuAnim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => closeMenu()} />
        </Animated.View>
        <Animated.View style={[s.drawer, fa ? { right: 0, borderLeftWidth: 1 } : { left: 0, borderRightWidth: 1 }, { transform: [{ translateX: dx }] }]}>
          <View style={{ paddingHorizontal: 8, paddingBottom: 10 }}><Logo /></View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={s.card}>
              <Row fa={fa} icon="🏠" title={t.menuHome} onPress={() => go('home')} />
              <Row fa={fa} icon="🌐" title={t.customDns} onPress={() => go('custom')} />
              <Row fa={fa} icon="🎯" title={t.pubgTitle} onPress={() => go('pubg')} last />
            </View>
            <Text style={[s.secTitle, { textAlign: ta, marginTop: 14 }]}>{t.vpnSec}</Text>
            <View style={s.card}>
              <Row fa={fa} icon="🛡" title="WireGuard" onPress={() => vpnGo('wg')} />
              <Row fa={fa} icon="🔐" title="OpenVPN" onPress={() => vpnGo('ovpn')} />
              <Row fa={fa} icon="⚡" title="V2Ray" onPress={() => vpnGo('v2')} last />
            </View>
            <View style={[s.card, { marginTop: 14 }]}>
              <Row fa={fa} icon="⚙" title={t.settings} onPress={() => go('settings')} />
              <Row fa={fa} icon="✈" title={t.channel} onPress={() => closeMenu(openChannel)} last />
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    );
  };

  return (
    <ThemeCtx.Provider value={theme}>
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <Background />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(${C.rgb},0.18)`, opacity: flash }]} />
      <Appear key={screen} style={{ flex: 1 }} dy={8} duration={240}>
        {screen === 'home' && renderHome()}
        {screen === 'settings' && renderSettings()}
        {screen === 'custom' && renderCustom()}
        {screen === 'vpn' && renderVpn()}
        {screen === 'pubg' && renderPubg()}
      </Appear>
      {renderDrawer()}
    </View>
    </ThemeCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/*  Styles (Persian text: extra line height, no letterSpacing)         */
/* ------------------------------------------------------------------ */
const makeStyles = (C) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { paddingHorizontal: 16, paddingBottom: 28 },
  glow: { position: 'absolute' },

  topbar: { alignItems: 'center', justifyContent: 'space-between', height: 42 },
  gear: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  menuBtn: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: `rgba(${C.cardRgb},0.85)`, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  drawer: { position: 'absolute', top: 0, bottom: 0, width: 290, backgroundColor: C.bg, borderColor: C.line, paddingTop: (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 44) + 12, paddingHorizontal: 12 },
  ringArc: { width: RING_SIZE, height: RING_SIZE, borderRadius: RING_SIZE / 2, borderWidth: 5 },
  gearTxt: { color: C.text, fontSize: 21, lineHeight: 26 },
  logoWrap: { flexDirection: 'row', alignItems: 'center' },
  logoBox: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.btn, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.logoBorder, overflow: 'hidden' },
  logoLetter: { color: '#fff', fontSize: 18, fontWeight: '900', lineHeight: 22 },
  logoBar: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: C.purple },
  logoText: { color: C.text, fontSize: 16.5, fontWeight: '800', marginLeft: 9, letterSpacing: 0.4 },

  hero: { height: 214, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  halo: { position: 'absolute', width: 212, height: 212, borderRadius: 106 },
  ringBox: { position: 'absolute', width: RING_SIZE, height: RING_SIZE },
  thinRing: { position: 'absolute', width: 158, height: 158, borderRadius: 79, borderWidth: 1, borderColor: `rgba(${C.rgb},0.28)` },
  disc: { width: 142, height: 142, borderRadius: 71, backgroundColor: C.disc, borderWidth: 1.5, borderColor: `rgba(${C.rgb},0.35)`, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  inner: { position: 'absolute' },
  pwr: { width: 56, height: 56 },
  pwrRing: { position: 'absolute', left: 3, top: 6, width: 50, height: 50, borderRadius: 25, borderWidth: 4.5 },
  pwrBar: { position: 'absolute', left: 25.5, top: 0, width: 5, height: 27, borderRadius: 3 },

  status: { fontSize: 17, fontWeight: '800', textAlign: 'center', lineHeight: 26 },
  statusPill: { alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 5, borderRadius: 22, borderWidth: 1 },
  statusSub: { color: C.mute, fontSize: 12.5, textAlign: 'center', lineHeight: 20, marginTop: 4, paddingHorizontal: 10 },

  card: { backgroundColor: `rgba(${C.cardRgb},0.72)`, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', borderTopColor: 'rgba(255,255,255,0.22)', borderRadius: 26, overflow: 'hidden' },
  cardHead: { color: C.mute, fontSize: 13, lineHeight: 22 },
  headRow: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  secTitle: { color: C.mute, fontSize: 13, marginTop: 20, marginBottom: 8, paddingHorizontal: 6, lineHeight: 22 },
  note: { color: C.mute, fontSize: 12, lineHeight: 19, marginTop: 8, paddingHorizontal: 2 },
  err: { color: C.bad, fontSize: 12.5, lineHeight: 20, marginTop: 6 },
  footer: { color: C.footer, fontSize: 11.5, lineHeight: 19, marginTop: 14, paddingHorizontal: 6 },

  row: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11 },
  iconBox: { width: 40, height: 40, borderRadius: 14, backgroundColor: C.iconBg, alignItems: 'center', justifyContent: 'center' },
  iconTxt: { fontSize: 18, color: C.iconFg, lineHeight: 24 },
  rowTitle: { color: C.text, fontSize: 15.5, fontWeight: '600', lineHeight: 24 },
  rowSub: { color: C.mute, fontSize: 12.5, lineHeight: 20 },
  sep: { height: 1, backgroundColor: C.line },
  chev: { color: C.mute, fontSize: 24, lineHeight: 26, paddingHorizontal: 4 },

  header: { height: 46, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: C.text, fontSize: 19, fontWeight: '800', lineHeight: 28 },
  backBtn: { position: 'absolute', top: 3, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backTxt: { color: C.blue, fontSize: 36, lineHeight: 40 },

  seg: { backgroundColor: C.seg, borderRadius: 18, padding: 4 },
  segBtn: { flex: 1, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.btn },
  segTxt: { color: C.mute, fontSize: 15, fontWeight: '700', lineHeight: 22 },

  pill: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel2, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 4 },
  pillOn: { backgroundColor: C.btn, borderColor: C.btn },
  pillTxt: { color: C.text, fontSize: 12.5, fontWeight: '700', lineHeight: 20 },
  addBox: { backgroundColor: 'rgba(0,0,0,0.22)', borderRadius: 14, padding: 10, marginTop: 8, marginBottom: 4 },

  gameRow: { alignItems: 'center', paddingVertical: 4, paddingHorizontal: 6, borderRadius: 12, marginTop: 2 },
  gameHi: { backgroundColor: `rgba(${C.rgb},0.10)`, borderWidth: 1, borderColor: `rgba(${C.rgb},0.25)`, borderRadius: 12 },
  iconBoxSm: { width: 28, height: 28, borderRadius: 9, backgroundColor: C.iconBg, alignItems: 'center', justifyContent: 'center' },
  iconTxtSm: { fontSize: 14, lineHeight: 20 },
  gameName: { flex: 1, color: C.text, fontSize: 13.5, marginHorizontal: 11, lineHeight: 22 },
  check: { color: C.green, fontSize: 18, fontWeight: '900', width: 26, textAlign: 'center' },
  delBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255,77,106,0.15)', alignItems: 'center', justifyContent: 'center' },
  delTxt: { color: C.bad, fontSize: 12, fontWeight: '900', lineHeight: 16 },
  moreBtn: { alignItems: 'center', paddingTop: 10, paddingBottom: 2 },
  moreTxt: { color: C.mute, fontSize: 13, lineHeight: 22 },

  joinBtn: { alignItems: 'center', marginTop: 10, backgroundColor: `rgba(${C.cardRgb},0.92)`, borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  plane: { color: C.blue, fontSize: 19, lineHeight: 24, transform: [{ rotate: '-20deg' }] },
  joinTxt: { flex: 1, color: C.text, fontSize: 14, marginHorizontal: 10, lineHeight: 22 },

  resTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resName: { color: C.text, fontSize: 13.5, fontWeight: '600', lineHeight: 20, flex: 1, marginRight: 8 },
  resMs: { fontSize: 13, fontWeight: '800' },
  barBg: { height: 4, borderRadius: 2, backgroundColor: C.bar, marginTop: 5, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },

  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, marginLeft: 7, marginBottom: 7 },
  chipOn: { backgroundColor: C.btn, borderColor: C.btn },
  chipTxt: { color: C.text, fontWeight: '700', fontSize: 13, lineHeight: 20 },
  fieldLabel: { color: C.mute, fontSize: 11.5, marginBottom: 4 },
  input: { backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 11, color: C.text, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13.5, textAlign: 'left' },
  btn: { backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, borderRadius: 18, paddingVertical: 13, alignItems: 'center' },
  btnOn: { backgroundColor: C.btn, borderColor: C.btn },
  btnTxt: { color: C.text, fontWeight: '800', fontSize: 14, lineHeight: 20 },

  glassFill: { ...StyleSheet.absoluteFillObject, borderRadius: 71, backgroundColor: 'rgba(255,255,255,0.07)' },
  glassShine: { position: 'absolute', top: 8, left: 20, width: 72, height: 34, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.13)', transform: [{ rotate: '-18deg' }] },

  pRow: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7 },
  step: { width: 38, height: 34, borderRadius: 10, backgroundColor: C.panel2, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { color: C.text, fontSize: 20, lineHeight: 24, fontWeight: '800' },
  valTxt: { color: C.green, minWidth: 62, textAlign: 'center', fontSize: 16, fontWeight: '800' },
});
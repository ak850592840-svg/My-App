# Ahmed Manager ✨🤍 - PWA Offline

## نظرة عامة
تطبيق **Ahmed Manager** هو تطبيق ويب تقدمي (PWA) كامل الوظائف يعمل أوفلاين 100% لإدارة الطلاب والمدفوعات والبواقي. تم بناؤه من ملف HTML الأصلي `AhmedManager_Ultra_2026 (1).html` مع الحفاظ على كل حرف من التصميم الأصلي.

## 📁 هيكل الملفات
```
├── index.html                          # الصفحة الرئيسية
├── css/style.css                       # جميع الأنماط (CSS)
├── js/app.js                           # المنطق التطبيقي الكامل (JavaScript)
├── sw.js                               # Service Worker للتشغيل أوفلاين
├── manifest.json                       # بيانات تثبيت PWA
├── icons/
│   ├── icon-192.png                    # أيقونة 192x192
│   └── icon-512.png                    # أيقونة 512x512
├── assets/
│   ├── fonts/
│   │   └── Cairo-Variable.woff2       # خط Cairo محلي
│   ├── fontawesome/
│   │   ├── css/all.min.css            # FontAwesome 6.4.0 CSS
│   │   └── webfonts/                  # خطوط FontAwesome المحلية
│   │       ├── fa-solid-900.woff2
│   │       ├── fa-solid-900.ttf
│   │       ├── fa-regular-400.woff2
│   │       ├── fa-regular-400.ttf
│   │       ├── fa-brands-400.woff2
│   │       ├── fa-brands-400.ttf
│   │       ├── fa-v4compatibility.woff2
│   │       └── fa-v4compatibility.ttf
│   └── js/
│       ├── dexie.min.js               # Dexie.js v3.2.4 (IndexedDB)
│       └── xlsx.full.min.js           # SheetJS v0.19.3 (Excel)
└── README.md                           # هذا الملف
```

## ✅ الميزات المنجزة

### 🎨 التصميم (CSS)
- **ثيم كامل** مع وضع فاتح ومظلم
- **ألوان**: Primary `#4f46e5`, Dark `#3730a3`, Accent `#fbbf24`, Success `#10b981`, Danger `#ef4444`
- **خط Cairo** محلي (weights 400, 700, 900) مع `font-display: swap`
- **FontAwesome 6.4.0** محلي بالكامل (solid, regular, brands)
- **أنيميشن**: `starTwinkle 2s`, `pageFadeIn 0.3s`, `modalSlideIn 0.4s cubic-bezier`, `shake`, `pulse`, `selectionGlow`, `absentPulse`, `cardSelectionPulse`
- **Responsive**: 768px, 480px, 320px breakpoints
- **Dark mode** كامل لجميع العناصر

### 📱 صفحات التطبيق
1. **لوحة القيادة** - إحصائيات الدخل والطلاب والتقرير الشهري وحساب الفترة
2. **المدفوعات** - تسجيل وبحث وعرض المدفوعات
3. **البواقي** - إدارة بواقي الطلاب مع إحصائيات
4. **الطلاب** - سجل الطلاب مع فلتر متقدم (الكل/حاضرون/غائبون/ببواقي)
5. **الشهور** - متابعة حالة دفع الشهور ببطاقات تفاعلية وشريط ملخص ثابت
6. **البيانات** - إدارة كلمة المرور، نسخ احتياطي، Telegram، تصدير/استيراد Excel

### 🔧 الإصلاحات المطبقة
1. **ساعة 12 ساعة عربي** - تم تحويل الساعة إلى صيغة 12 ساعة مع ص/م
2. **تحديث تلقائي للتاريخ** - `datetime-local` يتحدث كل ثانية مع `data-user-modified` flag
3. **إخفاء Autocomplete فوري** - القائمة تختفي وتمسح `innerHTML` فوراً بعد الاختيار
4. **تظليل الصفوف** - `selected` class مع gradient, box-shadow, transform, border-right, زر X, إزالة تلقائية بعد 60 ثانية
5. **إصلاح `window.gc()`** - السطر 3273 تم إصلاحه مع `if (window.gc) window.gc();`
6. **إصلاح `factoryReset`** - try-catch-finally كامل مع مسح جميع الجداول و localStorage.clear() و window.location.reload()
7. **JS Bridge** - جسر تواصل HTML ↔ PWA native code (Flutter WebView, Android WebView, postMessage)

### 💾 قاعدة البيانات (IndexedDB عبر Dexie.js)
- **students**: `++id, name, createdAt, absent`
- **payments**: `++id, name, amount, fullDate, refMonth`
- **outstanding**: `++id, name, amount, date, dayName`
- **backups**: `++id, date, filename, size`
- **settings**: `key`
- **telegramConfig**: `++id, botToken, chatId, enabled`

### 📴 التشغيل أوفلاين
- **Service Worker** يخبئ جميع الملفات (HTML, CSS, JS, fonts, icons)
- **Cache-first strategy** مع network fallback
- **جميع الموارد محلية** - لا CDN أو URLs خارجية
- التطبيق يعمل 100% بدون إنترنت بعد التحميل الأول

### 🔒 الأمان
- نظام كلمة مرور 6 أرقام
- قفل بعد 5 محاولات خاطئة لمدة 15 دقيقة
- تخزين كلمة المرور بـ `btoa()` في localStorage

## 🔗 المسارات (URIs)
| المسار | الوصف |
|--------|-------|
| `/index.html` | الصفحة الرئيسية |
| `/manifest.json` | ملف PWA manifest |
| `/sw.js` | Service Worker |
| `/css/style.css` | أنماط CSS |
| `/js/app.js` | منطق JavaScript |

## 🚀 كيفية التثبيت كتطبيق
1. افتح الموقع في Chrome/Edge
2. اضغط القائمة ⋮ → "إضافة إلى الشاشة الرئيسية"
3. سيتم تثبيت التطبيق ويعمل أوفلاين

## 📋 ملاحظات
- كل الخطوط والأيقونات والمكتبات مضمنة محلياً (بدون CDN)
- التطبيق يحفظ جميع البيانات في IndexedDB المحلي
- يدعم النسخ الاحتياطي المحلي وعبر Telegram
- يدعم تصدير/استيراد بيانات Excel

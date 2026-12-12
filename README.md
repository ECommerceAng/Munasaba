## Munasaba

Angular project for the Eventora event-planning marketplace.

### MockAPI setup

The team's MockAPI resources are configured in `src/environments/environment.ts` and `environment.development.ts`. Reuse the existing `api` / `apiUrls` configuration for products, accounts, companies, categories, orders, rentals and events; these resources belong to several projects and do not share one base URL.

Products use fields such as `name`, `company`, `category`, `location`, `description`, `imageUrl`, `salePrice`, `dailyRentalPrice`, `weeklyRentalPrice`, `quantity`, `totalQuantity`, `soldQuantity`, `rentedQuantity`, `availabilityStart`, `availabilityEnd`, `condition`, `rating`, and `offerType`. Reviews use `productId`, `productName`, `targetType`, `targetName`, `parentReviewId`, `customerId`, `customerName`, `rating`, `comment`, `date`, and `likes`. Wishlist rows use `productId`, `productName`, and `customerId`.

Private records use the signed-in MockAPI profile ID (`users.id`). Customer actions require an active verified customer; equipment administration requires an approved company owned by the signed-in equipment owner. Products are either for sale or for rent, and stock quantities are whole numbers. Public listings include active products from approved companies only. MockAPI itself provides public demo endpoints; the Angular checks are not a replacement for server-side authorization in a production backend.

### Assigned pages

- Marketplace pages 6–10: `/marketplace/products`, `/marketplace/products/:id`, `/marketplace/compare`, `/marketplace/wishlist`, `/marketplace/search`
- Account page 40: `/account/my-reviews`
- Seller pages 42 and 44: `/seller/manage-products`, `/seller/inventory-management`

The feature modules and components use Angular NgModules; the components are not standalone.

### أدوات أمل الذكية

تستخدم الأدوات نماذج Ollama المحلية مع بيانات MockAPI الحالية. إعداد الجهاز المستخدم أثناء التطوير يتضمن `qwen3.5:4b` للنص و`gemma3:4b` للصور؛ يمكن تغيير الاسمين في `equipmentAi` بملفي البيئة. يجب أن تكون خدمة Ollama متاحة على `http://127.0.0.1:11434`. البروكسي `/ollama-api` في `proxy.conf.js` يعمل مع `npm start`؛ أعد تشغيل السيرفر بعد تغيير إعداداته. استضافة الإنتاج تحتاج مسار API موثوقاً بديلاً للبروكسي المحلي.

| الحساب | الأداة | الرابط |
| --- | --- | --- |
| عميل | اقتراح المعدات وربطها باحتياجات فعاليته أو السلة | `/ai/equipment` |
| عميل | مقارنة عرضين إلى أربعة بالأسعار والتوفر الفعلي | `/ai/comparison` |
| عميل | البحث عن معدات مشابهة بصورة | `/ai/visual-search` |
| مالك معدات | اقتراح مسودة من صورة للمراجعة | `/ai/seller-assistant` |
| مالك معدات | اقتراح وتطبيق تحسينات الإضاءة والتباين والوضوح | `/ai/photo-enhancer` |
| مالك معدات | فحص الحالة الظاهرة بالصورة | `/ai/condition-check` |
| مالك معدات | سعر مرجعي من المنتجات المشابهة والمبيعات والإيجارات المسجلة | `/ai/pricing-advisor` |
| مالك معدات | ملصق QR وسجل موقع وفحص خاص بمعدات شركته | `/ai/inventory-tracking` |

يمكن الوصول إلى الأدوات من صفحات المنتجات والمقارنة وإدارة المنتجات والمخزون. لا تنشر المسودات ولا تتغير الأسعار أو المخزون تلقائياً. يحفظ سجل التحليل في مورد `aiSessions` الموجود، ويتحقق من صاحب الحساب والفعالية. لا تحفظ بكسلات الصور في MockAPI. تقبل الصور JPEG/PNG/WebP حتى 6 MB وتُصغّر قبل التحليل المحلي.

تحسين الصورة يطبق تعديلات محلية يوصي بها نموذج الرؤية؛ تنظيف الخلفية محدود بالخلفيات الموحدة، ويجب مراجعة النتيجة وتنزيلها ثم وضع رابط الصورة المستضافة في نموذج المنتج. فحص الحالة بصري أولي ولا يثبت المواصفات المخفية أو سلامة الاستخدام. التسعير مرجع قابل للتفسير وليس تنبؤاً بالمواسم. تتبع المعدات يستخدم سجلات وفحوصات وQR، ولا يحتاج نموذجاً توليدياً؛ الملصق يحدد سجل المنتج، وليس رقماً تسلسلياً لكل قطعة.

`npm run test:cycle` يشغّل اختبارات الدورة والصلاحيات وأدوات أمل. `npm run build` يتحقق من بناء التطبيق. لا تتضمن هذه المهمة تعديلات لصفحات الأدمن.

### دورة المشروع والتصميم الموحد

مرجع المقارنة هو ملف شرح البريف ذي 54 صفحة. توزيع الروابط حسب الأدوار وملاحظات التطبيق في `preview/project-cycle-audit.json`.

- الثيم العام للصفحات العامة والحسابات والشركات موجود في `shared/components/_public-theme.scss` ومحصور داخل `.site-shell`. الباليت بيرغندي وزهري فاتح. الهوم يجلب بيانات منشورة فعلية؛ صورته الرئيسية مأخوذة من مرجع التصميم المقدم.
- الناف الرئيسي واحد. روابط حساب العميل ولوحة الشركة ضمن نفس الناف وقائمة الحساب؛ أزيلت قوائم النشاط والشراء والسلايدبارات المتكررة داخل الصفحات. تبويبات البيانات والفلترة تبقى ضمن وظائف الصفحات.
- التقارير تشمل مبيعات الشركة وإيجاراتها أو حجوزات مقدم الخدمة المدفوعة، مع استبعاد التأمين. `/seller/service-availability` يغلق الفترات في مورد `availability` الذي تستعمله فحوصات الحجز الحالية.
- `/packages` يعرض بكجات الخدمات وخيارات معدات الشركة. بكج الخدمة يستخدم نفس مواعيد ووحدة تسعير الخدمة الأصلية. تجميعة المعدات تضيف عناصر البيع الفعلية للسلة؛ الإيجار يحتاج تواريخه وفحص توفره لكل منتج. لا ينشأ مخزون افتراضي ولا خصم غير محفوظ بالبيانات.
- فريق المناسبة بدعوات داخل التطبيق: المخطط والمنسق للمهام والجدول، والمالي لخطة الميزانية، والمالك لإدارة الفريق والحالة. لا ترسل الدعوات رسائل بريد. لا يسمح بإنهاء مناسبة مستقبلية أو مرتبطة بطلبات لم تُغلق، ولا حذف مناسبة لها معاملات محفوظة.
- `/account/notifications` يعرض حالات معاملات المستخدم ويحدثها كل 30 ثانية أثناء فتح الصفحة، وليس خدمة push. حالة القراءة محفوظة على الجهاز بمفتاح منفصل لكل حساب. مفضلة الخدمات محفوظة في `users.wishlist` بحساب المستخدم.
- تقييم الخدمة متاح بعد اكتمال حجز صاحب الحساب، ويُحفظ في `reviews`. نموذج التواصل يكتب رسائل حقيقية إلى `notifications` بنوع `support-message`؛ صندوق `/account/support-inbox` محمي للأدمن. التغيير الوحيد في واجهة الأدمن هو رابط لهذا الصندوق.
- أعيد استعمال نظام RFQ الموجود للفريق من `/shop/rfqs` و`/seller/rfqs`. طلبات أسعار المنتجات الحالية تظل في `/shop/quotes` و`/seller/quotes`، مع فصل الأنواع عند قراءة نفس المورد.
- لم تضاف نماذج أو أدوات AI جديدة. أدوات أمل السابقة باقية. التصاريح في تطبيق MockAPI واجهة تجريبية؛ الإنتاج يحتاج فحص الملكية والصلاحيات على خادم موثوق.

التحقق: بناء الإنتاج و170 اختباراً للدورة والصلاحيات، وفحص الهوم والخدمات ووجود ناف واحد وعرض الموبايل عند 390px. لا يجري الفحص الآلي معاملات حقيقية على MockAPI.


## Product photo processing

- Product photos are uploaded as files, encoded as WebP with alpha support, and saved in the existing MockAPI JSON records. Browsers decode them natively for display. The full product request uses a conservative 90,000-byte budget including UTF-8 text, all gallery images, and the main-image copy; oversized images are recompressed once before writing. This budget is an application limit, not a documented MockAPI guarantee.
- Seller AI suggestions require explicit approval before filling product fields. Approval is marked per tool and resets when the relevant values change. Product creation still requires the normal Save/Add action.
- Background removal uses the lazy-loaded `@imgly/background-removal` 1.7.0 (AGPL-3.0) and `onnxruntime-web` 1.21.0. The small ISNet model runs on-device; its model/WASM assets download from IMG.LY on first use and are cached by the browser. Image pixels are not sent to that CDN. Ollama remains the analysis provider. Review the dependency license when distributing the application.


## Equipment PDF labels

The equipment tracking page can generate and download an Arabic or English PDF using the selected owned product, its inventory snapshot, relevant rental statuses, and inspection history. PDF creation runs in the browser through lazy-loaded jsPDF; the bundled Amiri font supports Arabic. Customer contact details, addresses, signatures and payment details are excluded from the PDF.

The Sakura card's **Prepare PDF QR** action generates the report with PDF compression enabled, uploads it to Cloudinary as a raw PDF, and saves its HTTPS attachment URL in MockAPI under `_inventoryTracking`. The QR uses Cloudinary's `fl_attachment` delivery flag so opening it requests a PDF download; the user then opens the downloaded file with their phone's PDF viewer. Mobile browsers and QR scanner apps control their final download/open behavior. No ZIP extraction, manual file upload or link entry is required. Anyone holding the QR/download URL can read the report; customer contact details and payment information are excluded. The Sakura tree design is unchanged.

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the ignored local `.env` (see `.env.example`), enable **Allow delivery of PDF and ZIP files** in your Cloudinary account's Security settings, then restart `npm start`. Firebase Storage and Firebase project administrator access are not needed. The existing Firebase sign-in remains unchanged: the server verifies the user's current token through Google's account lookup API, then checks the MockAPI equipment-owner role and approved company ownership before uploading. Reports are limited to 5 MB and 10 upload attempts per account per minute, with one upload per account at a time. Upload signing and the Cloudinary secret stay server-side; no unsigned upload preset is used. The download response is checked before returning a QR URL.

`proxy.conf.js` mounts the server-only handler in `features/ai/data-access/equipment-pdf-proxy.cjs` at `/equipment-pdf-api` during development. A production deployment needs that same authenticated handler mounted at the same path on a Node backend; an Angular static build alone cannot run it. PDF links already uploaded to Cloudinary work from phones even while Angular is only on localhost.

After a report has been created, equipment edits, inventory saves, inspections, and handover/returns recorded on the tracking page automatically regenerate it. Cloudinary overwrites the same raw asset with `invalidate=true`. New labels use a fixed `/v1/` alias; an existing managed Cloudinary report URL is retained byte-for-byte, including a versioned URL already printed. URL metadata writes explicitly skip regeneration to prevent a loop. The page warns if the equipment save succeeds but the PDF refresh fails; **Refresh equipment PDF** retries without replacing the QR. Unrelated or external report URLs are not silently redirected. CDN invalidation may take a few seconds to a few minutes; PDFs already downloaded to a phone remain dated snapshots and must be downloaded again. Printed legacy EVT labels remain usable within the equipment owner's account.

Verify report uploads with `node --test src/app/features/ai/data-access/equipment-pdf-proxy.test.cjs` and the equipment AI Angular specs.

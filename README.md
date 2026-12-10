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

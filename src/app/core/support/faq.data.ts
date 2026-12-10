/** Local FAQ list used by the support assistant. Add more questions here. */
export interface FaqItem {
  q: { en: string; ar: string };
  a: { en: string; ar: string };
  keywords: string[]; // extra words (en + ar) that should match this question
}

export const FAQ: FaqItem[] = [
  {
    q: { en: 'How do I create an account?', ar: 'كيف أعمل حساب؟' },
    a: {
      en: 'Click "Register" at the top, choose your account type, fill in your details and submit.',
      ar: 'اضغط "إنشاء حساب" فوق، اختار نوع الحساب، عبّي معلوماتك واضغط تسجيل.',
    },
    keywords: ['register', 'sign up', 'signup', 'account', 'تسجيل', 'حساب', 'اشتراك'],
  },
  {
    q: { en: 'I forgot my password', ar: 'نسيت كلمة السر' },
    a: {
      en: 'Go to Login > "Forgot password?" and enter your email. We will send you a reset link.',
      ar: 'روح على تسجيل الدخول ثم "نسيت كلمة السر" وحط إيميلك، وبنبعتلك رابط لتغييرها.',
    },
    keywords: ['password', 'reset', 'forgot', 'login', 'كلمة', 'السر', 'نسيت', 'باسورد'],
  },
  {
    q: { en: 'How do I become a supplier?', ar: 'كيف بصير مورّد؟' },
    a: {
      en: 'Register as "Equipment owner" or "Service provider", then create your company profile from the dashboard. Our team reviews it before it goes live.',
      ar: 'سجل كـ "صاحب معدات" أو "مزود خدمة"، بعدين اعمل ملف شركتك من لوحة التحكم. فريقنا بيراجعه قبل ما ينعرض.',
    },
    keywords: ['supplier', 'vendor', 'company', 'seller', 'provider', 'مورد', 'شركة', 'بائع', 'مزود'],
  },
  {
    q: { en: 'Why is my account pending?', ar: 'ليش حسابي قيد المراجعة؟' },
    a: {
      en: 'Supplier accounts are reviewed by the admin. You will get full access once approved.',
      ar: 'حسابات الموردين بتنراجع من الإدارة. بعد الموافقة بتقدر تستخدم كل شي.',
    },
    keywords: ['pending', 'approval', 'approved', 'review', 'مراجعة', 'موافقة', 'معلق'],
  },
  {
    q: { en: 'How do I change the language or currency?', ar: 'كيف بغير اللغة أو العملة؟' },
    a: {
      en: 'Use the language button and currency menu in the top bar. If you are logged in, we remember your choice.',
      ar: 'استخدم زر اللغة وقائمة العملة بالشريط فوق. إذا مسجل دخول بنحفظ اختيارك.',
    },
    keywords: ['language', 'arabic', 'english', 'currency', 'dollar', 'لغة', 'عربي', 'انجليزي', 'عملة', 'دينار', 'دولار'],
  },
  {
    q: { en: 'How do I add an address?', ar: 'كيف بضيف عنوان؟' },
    a: {
      en: 'Open "My addresses" from the top bar after logging in, then click "Add address".',
      ar: 'افتح "عناويني" من الشريط فوق بعد تسجيل الدخول، واضغط "إضافة عنوان".',
    },
    keywords: ['address', 'delivery', 'location', 'عنوان', 'توصيل', 'موقع'],
  },
  {
    q: { en: 'How can I contact you?', ar: 'كيف بتواصل معكم؟' },
    a: {
      en: 'Use the Contact us page and send us a message.',
      ar: 'استخدم صفحة "تواصل معنا" وابعتلنا رسالة.',
    },
    keywords: ['contact', 'support', 'help', 'email', 'phone', 'تواصل', 'دعم', 'مساعدة', 'رقم'],
  },
];

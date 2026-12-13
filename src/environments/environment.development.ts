// Development settings (used by `ng serve`). Same Firebase project is fine.
export const environment = {
  production: false,
  apiUrls: {
    products: 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/products',
    reviews: 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/reviews',
    companies: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/companies',
    categories: 'https://6b185dcd024dcaf4a4c1502b.mockapi.io/api/v1/categories',
    users: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/users',
    orders: 'https://6b185745024dcaf4a4c149da.mockapi.io/orders',
    rfqs: 'https://6b185745024dcaf4a4c149da.mockapi.io/rfqs',
    rentals: 'https://6b150acaaa93651fbc361b3b.mockapi.io/api/v1/rentals',
    availability: 'https://6b150acaaa93651fbc361b3b.mockapi.io/api/v1/availability',
    services: 'https://6b190bd3024dcaf4a4c1c837.mockapi.io/api/v1/services',
    bookings: 'https://6b190bd3024dcaf4a4c1c837.mockapi.io/api/v1/bookings',
    wishlist: 'https://6b191cf0024dcaf4a4c1defa.mockapi.io/api/v1/wishlist',
  },
  apiUrl: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io', // same as api.accounts
  // MockAPI base URLs, one project per team member. Append /<resource>.
  // MockAPI filters (?userId=1) match substrings, so also check the value exactly in code.
  api: {
    accounts: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io', // 01 users, companies
    marketplace: 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1', // 02 products, reviews
    checkout: 'https://6b185745024dcaf4a4c149da.mockapi.io', // 03 orders, rfqs
    rentals: 'https://6b150acaaa93651fbc361b3b.mockapi.io/api/v1', // 04 rentals, availability
    services: 'https://6b190bd3024dcaf4a4c1c837.mockapi.io/api/v1', // 05 services, bookings
    eventPlanning: 'https://6b184a3b024dcaf4a4c139de.mockapi.io/api/v1', // 06 events, aiSessions
    admin: 'https://6b185dcd024dcaf4a4c1502b.mockapi.io/api/v1', // 07 categories, notifications
  },
  // Old per-member keys still used by the services feature (same URLs as api.*).
  memberOneApiUrl: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io',
  memberFiveApiUrl: 'https://6b190bd3024dcaf4a4c1c837.mockapi.io/api/v1',
  memberSixApiUrl: 'https://6b184a3b024dcaf4a4c139de.mockapi.io/api/v1',
  memberSevenApiUrl: 'https://6b185dcd024dcaf4a4c1502b.mockapi.io/api/v1',
  // TEMP for testing (dev only): emails ending with this skip EmailJS, the code is always 123456.
  // Set to '' to turn it off.
  testEmailDomain: '@munasaba.com',
  // EmailJS (sends the 6-digit email code). From https://dashboard.emailjs.com
  emailjs: {
    invitationTemplateId: '', // Dedicated invitation template; see preview/event-invitation-email.html.
    accountServiceId: 'service_tcm82hw',
    accountPublicKey: 'SeoeZW8ELn8RaNe74',
    accountTemplateId: 'template_dhi1oq2', // EmailJS account email: to_email, to_name, password, login_url
    serviceId: 'service_icd85hj', // Email Services > your Gmail service
    templateId: 'template_sf6gawa', // Email Templates > your OTP template
    publicKey: '777keLDqXxKg8_EZd', // Account > General > Public Key
  },
  // reCAPTCHA v2 checkbox site key from https://www.google.com/recaptcha/admin
  // The key below is Google's official TEST key (always passes). Replace it with yours.
  recaptchaSiteKey: '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI',
  // AI calls go through the dev proxy (proxy.conf.js), which adds the key from .env.
  equipmentAi: {url: '/ollama-api', model: 'qwen3.5:4b', visionModel: 'gemma3:4b'},
  ai: {
    url: '/ai-api',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    visionModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b', // used when a photo is sent
    imageUrl: '/ai-image', // image generation (before/after previews)
    imageModel: 'black-forest-labs/flux-3-image-klein',
  },
  firebase: {
    apiKey: 'AIzaSyD92nHbdvI6mAb71d587tCwbiUlFBxhghs',
    authDomain: 'munasaba-bc894.firebaseapp.com',
    projectId: 'munasaba-bc894',
    storageBucket: 'munasaba-bc894.firebasestorage.app',
  },
};

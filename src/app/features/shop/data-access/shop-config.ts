export const shopConfig = {
  ordersUrl: 'https://6b185745024dcaf4a4c149da.mockapi.io/orders',
  rfqsUrl: 'https://6b185745024dcaf4a4c149da.mockapi.io/rfqs',
  usersUrl: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/users',
  companiesUrl: 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/companies',
  productsUrl: 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/products',
  paypalClientId: 'sb',
  // Show official PayPal Sandbox checkout; the demo completion action records a local mock receipt without capturing funds.
  simulatePayments: true,
  // معامل تحويل تجريبي للـSandbox، وليس سعر صرف مباشرًا.
  paypalDemoUsdPerJod: 1.41,
  // أوقف المعاينة عند ربط حسابات الفريق بمعرف Firebase الحقيقي.
  previewMode: false,
  previewUserId: '1',
  previewCompanyId: '1',
};

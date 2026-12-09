## Munasaba

Angular project for the Eventora event-planning marketplace.

### MockAPI setup

Create a project at [MockAPI](https://mockapi.io/) and create these resources: `products`, `reviews`, `wishlist`, `services`, and `companies`. Set `mockApiBaseUrl` in `src/environments/environment.ts` to the base URL shown by your project, ending in `/api/v1` (for example `https://<project-id>.mockapi.io/api/v1`). The app appends each resource name to this URL.

Products use fields such as `name`, `company`, `category`, `location`, `description`, `imageUrl`, `salePrice`, `dailyRentalPrice`, `weeklyRentalPrice`, `quantity`, `totalQuantity`, `soldQuantity`, `rentedQuantity`, `availabilityStart`, `availabilityEnd`, `condition`, `rating`, and `offerType`. Reviews use `productId`, `productName`, `targetType`, `targetName`, `parentReviewId`, `customerId`, `customerName`, `rating`, `comment`, `date`, and `likes`. Wishlist rows use `productId`, `productName`, and `customerId`.

The demo currently uses `demo-customer` as the customer identifier until account authentication is connected.

### Assigned pages

- Marketplace pages 6–10: `/marketplace/products`, `/marketplace/products/:id`, `/marketplace/compare`, `/marketplace/wishlist`, `/marketplace/search`
- Account page 40: `/account/my-reviews`
- Seller pages 42 and 44: `/seller/manage-products`, `/seller/inventory-management`

The feature modules and components use Angular NgModules; the components are not standalone.

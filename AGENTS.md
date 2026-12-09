# AI agent instructions

These instructions apply throughout this repository. Follow the user's current request and preserve the existing Angular project structure.

## File and folder placement

- Do not create new folders unless the user explicitly authorizes a new folder or a structural change. A request to implement a page or feature alone is not authorization to create folders.
- You may create necessary files inside existing folders. Prefer updating an existing file when it already owns the responsibility.
- Before editing, inspect the actual folders, including empty folders, and the related module, routing file, and neighboring components. A file-only search does not reveal empty folders.
- Do not move, rename, duplicate, or reorganize existing files or folders unless requested.
- Do not create a second application, parallel feature tree, or new top-level source directory.
- When a suitable folder exists, use it directly. If no existing folder can reasonably hold the required file, explain the specific missing location and ask before creating it. Continue work that does not depend on that folder.
- Do not use a generator that automatically creates folders. Create files directly or use a verified flat-output option.

## Existing structure

```text
src/app/
  core/
    api/
    auth/
    models/
  features/
    account/
    admin/
    ai/
    catering/
    events/
    marketplace/
    public/
    rentals/
    seller/
    services/
    shop/
    venues/
  layouts/
    admin-layout/
    public-layout/
    seller-layout/
  shared/
    components/
    pipes/
    validators/
```

Each existing feature folder already has `pages/`, `components/`, and `data-access/` directories, even if they are empty. Verify the current tree before using these paths.

## Placement rules

| Responsibility | Existing destination |
| --- | --- |
| Feature route pages | `src/app/features/<feature>/pages/` |
| Components used only within one feature | `src/app/features/<feature>/components/` |
| Feature-specific API services and models | `src/app/features/<feature>/data-access/` |
| API services shared across features | `src/app/core/api/` |
| Authentication, account roles, and route guards | `src/app/core/auth/` |
| Models shared across features | `src/app/core/models/` |
| Shared UI components | `src/app/shared/components/` |
| Shared pipes | `src/app/shared/pipes/` |
| Shared validators | `src/app/shared/validators/` |
| Admin shell, sidebar, and navigation | `src/app/layouts/admin-layout/` |
| Seller shell, sidebar, and navigation | `src/app/layouts/seller-layout/` |
| Public shell | `src/app/layouts/public-layout/` |
| Feature routes and module registration | The feature's existing `*-routing-module.ts` and `*-module.ts` |
| Application-level route composition | `src/app/app-routing-module.ts` |
| Environment configuration and API base URLs | Existing files in `src/environments/` |
| Global styles | `src/styles.scss` |

Use an existing page or component subfolder when modifying that page or component. For a new page without an existing subfolder, place its files directly inside the existing `pages/` directory. Apply the same rule to `components/` and `data-access/`.

For example, a new admin users page may use:

```text
src/app/features/admin/pages/manage-users.ts
src/app/features/admin/pages/manage-users.html
src/app/features/admin/pages/manage-users.scss
```

Do not create `pages/manage-users/` without explicit authorization.

## Member 7 responsibilities

- Put admin dashboard, users, companies, product moderation, service and venue moderation, categories, transaction monitoring, booking monitoring, and platform reports in the existing `features/admin/` directories.
- Put company dashboard and seller financial report pages in the existing `features/seller/` directories.
- Put dashboard shells in their existing layout directories. Keep individual page content in the relevant feature.
- Place notifications and analytics code according to its consumers: feature-only code in that feature's existing directories; cross-feature services in `core/api/`, shared models in `core/models/`, and shared UI in `shared/components/`.
- Reuse the existing authentication service, user model, users API service, and guards. Extend them where needed instead of creating competing implementations.
- Admin monitoring must consume the other features' data; do not duplicate their operational pages or take over unrelated workflows.

## Angular conventions

- Match the surrounding files' naming, component metadata, template/style separation, and module registration conventions.
- Preserve the existing feature modules and lazy-loading structure. Do not convert the application architecture as part of an unrelated task.
- Register new pages in their existing feature routing and module files as appropriate.
- Use the configured `@core/*` and `@shared/*` aliases where appropriate.
- Reuse existing API configuration and services before introducing another service for the same endpoint.

## Before finishing

- Check that every new file is inside a folder that existed before the task, unless the user explicitly authorized the new folder.
- Check imports, template/style paths, route registration, and module declarations for changed components.
- Run checks appropriate to the change. For documentation-only changes, review the document and referenced paths; an Angular build is unnecessary.
- Report the changes and any checks performed. Do not claim a check passed unless it was run.

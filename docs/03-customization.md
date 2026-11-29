# Customization

## Logo, Favicon & Open Graph Image

Use the supplied MarkChat artwork. `src/shared/brand-manifest.json` is mirrored in the Control Plane repository and records exact asset bytes and intrinsic dimensions. Coordinate any approved future artwork replacement in both repositories and update the checksums together.

| File | Purpose | Intrinsic dimensions |
| --- | --- | --- |
| `public/brand/markchat-logo.png` | Light-surface wordmark | 1100 × 329 |
| `public/brand/markchat-logo-dark.png` | Dark-surface wordmark | 1100 × 329 |
| `public/apple-touch-icon.png` | Compact mark and touch icon | 180 × 180 |
| `public/favicon.ico` | Browser tab icon | 16, 32 and 48 px entries |
| `public/favicon-32x32.png` | PNG favicon | 32 × 32 |
| `public/android-chrome-512x512.png` | Default social image and Core thumbnail | 512 × 512 |

`BrandImage.astro` renders the paired wordmarks or compact icon with explicit dimensions. `BrandHead.astro` owns head icons. `siteConfig.logo` remains the light-wordmark path for existing consumers. The default Twitter card is a square-image summary; articles retain their individual images and large-image cards. The legacy `/images/og-image.png` URL serves the same approved 512 px icon to preserve existing external links.

Do not substitute a letter box, generic chat glyph, redrawn SVG, or a template logo. Check both themes, mobile navigation, collapsed sidebars, auth, billing and error pages after changes. Run the Marketing checks and Control Plane's cross-repository `verify:brand` before publishing.

## Design Tokens

Customize colors and styling in `src/styles/global.css`:

```css
@theme {
  /* Brand Colors */
  --color-primary: oklch(0.55 0.2 265);
  --color-primary-dark: oklch(0.45 0.2 265);
  --color-secondary: oklch(0.65 0.25 350);

  /* Semantic Colors */
  --color-background: oklch(1 0 0);
  --color-surface: oklch(0.98 0 0);
  --color-text: oklch(0.15 0 0);
  --color-text-muted: oklch(0.45 0 0);
  --color-border: oklch(0.9 0 0);

  /* Status Colors (used in dashboard) */
  --color-success: oklch(0.65 0.2 145);
  --color-warning: oklch(0.75 0.2 85);
  --color-error: oklch(0.6 0.25 25);
  --color-info: oklch(0.6 0.2 240);

  /* Spacing */
  --spacing-section: 6rem;
  --spacing-content: 2rem;

  /* Border Radius */
  --radius-sm: 0.375rem;
  --radius-md: 0.5rem;
  --radius-lg: 1rem;
}
```

### Dark Mode

Dark mode colors are defined in the `.dark` class:

```css
.dark {
  --color-background: oklch(0.15 0 0);
  --color-surface: oklch(0.2 0 0);
  --color-text: oklch(0.95 0 0);
  --color-text-muted: oklch(0.65 0 0);
  --color-border: oklch(0.3 0 0);
}
```

Dark mode uses the `class` strategy with localStorage persistence. Users can toggle via the theme button in the header.

### Using Design Tokens

Tailwind v4 automatically makes tokens available as utilities:

```html
<div class="bg-background text-text">
  <p class="text-text-muted">Muted text</p>
  <button class="bg-primary text-white">Primary button</button>
</div>
```

**Status colors** are available for dashboard components:

```html
<div class="text-success">Success message</div>
<div class="text-warning">Warning message</div>
<div class="text-error">Error message</div>
<div class="text-info">Info message</div>
```

## Dashboard Customization

The dashboard uses the same design tokens as marketing pages for consistency. To customize dashboard-specific styling:

### Dashboard Colors

Dashboard components automatically adapt to your theme colors. The status colors are particularly important for dashboard UI:

```css
@theme {
  --color-success: oklch(0.65 0.2 145);  /* Used in success states, positive trends */
  --color-warning: oklch(0.75 0.2 85);   /* Used in warnings, pending states */
  --color-error: oklch(0.6 0.25 25);     /* Used in errors, negative trends */
  --color-info: oklch(0.6 0.2 240);      /* Used in info messages, neutral states */
}
```

### Dashboard Layout

Customize dashboard layout spacing in `src/components/dashboard/DashboardShell.astro`:

```astro
<!-- Sidebar width -->
<aside class="w-64">  <!-- Change width here -->

<!-- Content padding -->
<main class="p-6">    <!-- Adjust padding -->
```

### Dashboard Components

Dashboard components can be customized by editing files in:
- `src/components/dashboard/` - Layout components (Sidebar, TopNav, etc.)
- `src/components/dashboard-ui/` - UI components (StatCard, DataTable, etc.)

See [Dashboard documentation](./07-dashboard.md#customization) for detailed customization options.

## Typography

The theme uses `@tailwindcss/typography` for prose content. Customize in `global.css`:

```css
.prose {
  --tw-prose-body: var(--color-text);
  --tw-prose-headings: var(--color-text);
  --tw-prose-links: var(--color-primary);
  --tw-prose-code: var(--color-primary);
  --tw-prose-pre-bg: oklch(0.18 0 0);
}
```

## Accessibility

The theme includes built-in accessibility features:

- **Focus states**: Visible focus rings for keyboard navigation
- **Reduced motion**: Respects `prefers-reduced-motion` preference
- **Semantic HTML**: Proper heading hierarchy and landmarks
- **Color contrast**: Designed for WCAG compliance

```css
/* Enhanced focus states */
:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

/* Reduced motion preference */
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

## Fonts

The theme uses system fonts by default for optimal performance:

```css
font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
  "Helvetica Neue", Arial, sans-serif;
```

To use custom fonts:

1. Add font files to `public/fonts/` or use a CDN
2. Import in `src/styles/global.css`:
   ```css
   @font-face {
     font-family: 'YourFont';
     src: url('/fonts/your-font.woff2') format('woff2');
     font-display: swap;
   }

   body {
     font-family: 'YourFont', system-ui, sans-serif;
   }
   ```

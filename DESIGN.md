---
version: 2.0
name: Backup Monitor v2.0
description: A high-density, professional monitoring dashboard inspired by Windows 11 aesthetics. The system uses a clean, high-contrast Slate/Gray palette designed for light mode. The visual language emphasizes structural clarity, real-time status feedback through vibrant status indicators, and performance visualization via subtle gradients and high-precision graphs.

colors:
  # Backgrounds
  bg0: "#ffffff"        # Page background
  bg1: "#f8fafc"        # Sidebar & Header background
  bg2: "#f1f5f9"        # Card background & Secondary buttons
  bg3: "#e2e8f0"        # Elevated surface & Hover states
  
  # Text (t1-t4 scale)
  t1: "#0f172a"         # Primary text - High contrast
  t2: "#334155"         # Secondary text - Content
  t3: "#64748b"         # Tertiary text - Muted info
  t4: "#94a3b8"         # Quaternary text - Metadata & Disabled
  
  # Brand & Status
  accent: "#3b82f6"     # Microsoft Blue - Interactive elements
  blue: "#3b82f6"       # Data volume / System yield
  ok: "#10b981"         # Success - Emerald 500
  warn: "#f59e0b"       # Warning - Amber 500
  fail: "#ef4444"       # Failure - Red 500
  
  # Borders
  border: "#475569"     # Default border
  border-l: "#64748b"   # Light border / Highlight

typography:
  font-sans: "Inter, system-ui, sans-serif"
  font-mono: "JetBrains Mono, ui-monospace, monospace"
  
  # Hierarchy
  h1: { size: "13px", weight: 600, tracking: "normal" }
  h2: { size: "20px", weight: 700, tracking: "widest", transform: "uppercase" }
  body: { size: "12px", weight: 400 }
  meta: { size: "11px", weight: 700, tracking: "widest", transform: "uppercase" }
  mono: { size: "11px", weight: 500, family: "font-mono" }

components:
  sidebar:
    width: "220px"
    collapsed: "48px"
    background: "{colors.bg1}"
    border: "{colors.border}"
    
  header:
    height: "44px"
    background: "{colors.bg1}"
    border: "{colors.border}"
    
  status-card:
    background: "{colors.bg2}"
    border: "{colors.border}"
    hover-border: "{colors.accent}"
    padding: "12px"
    
  data-table:
    header-bg: "{colors.bg1}"
    row-bg: "{colors.bg0}"
    row-hover: "{colors.bg2}"
    border: "{colors.border}"
    font-size: "11px"

data-visualization:
  area-chart:
    type: "SVG Cubic Bezier Area"
    style: "Windows 11 Performance Monitor"
    stroke-width: "2px"
    grid-color: "{colors.border}"
    grid-style: "Dashed 0.5px"
    interactivity: "Hover crosshair & tooltip"
    opacity: 0.20
    
  sparkline:
    type: "Smooth Bezier Polyline"
    stroke-width: "1.5px"
    opacity: 0.80
    height: "28px"
    width: "80px"

responsive:
  breakpoints:
    mobile: "< 768px"
    tablet: "768px - 1024px"
    desktop: "> 1024px"
    
  adaptations:
    - Sidebar collapses to icon-only mode below desktop.
    - Calendar panels stack on mobile devices.
    - KPI grids shift from 4-column to 2-column layout.

principles:
  1. High Density: Prioritize information throughput without sacrificing legibility.
  2. Status First: Critical status (Fail/Warn) must be immediately visible via color and shape.
  3. Context Awareness: Use dark-mode by default for reduced eye strain in monitoring environments.
  4. Visual Continuity: Maintain consistent border and spacing rhythms across all tabs.
---

## Visual Design Reference

This implementation follows the modern industrial-digital aesthetic. It uses sharp corners or minimal border radii to convey professional engineering reliability.

### Color Usage Table

| Category | Token | Dark Hex | Light Hex | Use Case |
|---|---|---|---|---|
| Background | `bg0` | #0f172a | #ffffff | Lowest layer |
| Surface | `bg1` | #1e293b | #f8fafc | Containers |
| Elevated | `bg2` | #334155 | #f1f5f9 | Active states |
| Text | `t1` | #f1f5f9 | #0f172a | Primary headings |
| Text | `t3` | #94a3b8 | #64748b | Descriptions |
| Status | `ok` | #10b981 | #10b981 | Backup successful |
| Status | `fail`| #ef4444 | #ef4444 | Backup error |

### Graph Reference

The charts are rendered as custom SVG components with smooth Bezier interpolation.

#### 1. Performance Area Chart

- **Stroke**: Solid color defined by metric type (Ok, Blue, Warn, Fail).
- **Interpolation**: Cubic Bezier curves for smooth transitions.
- **Interactivity**: Dynamic vertical crosshair and floating tooltips on hover.
- **Grid**: Subtle dashed 0.5px lines for horizontal/vertical reference.

#### 2. KPI Sparklines

- **Style**: Floating smooth polyline without axes.
- **Interpolation**: Cubic Bezier curves matching the main charts.
- **Intent**: Immediate trend indication in compact contexts.

## Maintenance Notes

When adding new status types, ensure they follow the `bg-X-bg text-X border-X/40` pattern seen in `JobHistoryTable` to maintain translucency and depth.

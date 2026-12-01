# Mediciones de contraste (tarea 2.4 · rúbrica D1)

Medido el 30 nov 2026 con la fórmula de WCAG 2.2 (la misma que usa el comprobador de WebAIM), con los colores de `css/base.css`. Cada combinación se mide contra el fondo **más desfavorable** de los tres (`--color-fondo`, `--color-superficie`, `--color-superficie-elevada`).

**Mínimos:** texto normal **4.5:1** (WCAG 1.4.3) · bordes, iconos y foco **3:1** (WCAG 1.4.11).

| # | Qué | Colores | Mínimo | Oscuro | Claro | ¿Pasa? |
|---|-----|---------|--------|--------|-------|--------|
| 1 | Texto del botón verde | `--color-texto-invertido` sobre `--color-acento` | 4.5:1 | **7.79** | **6.52** | ✅ |
| 2 | Borde de un input | `--color-borde` contra superficie elevada | 3:1 | **3.40** | **3.81** | ✅ |
| 3 | Texto atenuado | `--color-texto-atenuado` sobre superficie elevada | 4.5:1 | **5.81** | **5.05** | ✅ |
| 4 | Estrella de favorito | `--color-favorito` contra superficie elevada | 3:1 | **8.92** | **4.09** | ✅ |
| 5 | Contorno de foco | `--color-foco` contra superficie elevada | 3:1 | **7.75** | **4.32** | ✅ |

**Valores usados**

- Oscuro: fondo `#252528`, superficie `#1e1e1e`, elevada `#27272a`, borde `#78787f`, atenuado `#a1a1aa`, invertido `#0c0a09`, acento `#10b981`, foco `#34d399`, favorito `#fbbf24`.
- Claro: fondo `#f4f4f5`, superficie `#ffffff`, elevada `#e4e4e7`, borde `#71717a`, atenuado `#5e5e68`, invertido `#ffffff`, acento `#056b4e`, foco `#047857`, favorito `#a15c07`.

**Cómo comprobarlo:** F12 → selecciona el elemento → en *Styles*, clic en el cuadrito de color → la sección *Contrast ratio* muestra el valor. Con el cuentagotas mides el color que **de verdad** se ve.

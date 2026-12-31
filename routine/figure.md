# Write a figure

How to write a figure in a deep dive or an answer. The reader shows it in a frame of its own ([docs/reader-design.md](../docs/reader-design.md#figures)).

A figure is a fenced block that starts with a line of exactly ` ```html ` and ends with a line of exactly ` ``` `, neither indented, with a blank line before and after the block. Inside is one `<figure>`:

````markdown
```html
<figure>
<style>
.flow { display: flex; align-items: center; gap: 8px; }
.flow div { flex: 1; padding: 10px 12px; border: 1px solid var(--faint); border-radius: 8px; text-align: center; }
.flow .key { background: var(--accent-soft); border-color: var(--accent); }
.flow span { color: var(--muted); text-align: center; }
@media (max-width: 480px) {
.flow { flex-direction: column; align-items: stretch; }
.flow span { transform: rotate(90deg); }
}
</style>
<div class="flow">
<div>エージェント</div><span>→</span>
<div class="key">制御レイヤー<br>操作を許可・拒否</div><span>→</span>
<div>ツール</div>
</div>
<figcaption>ツールの呼び出しは、すべて制御レイヤーを通る</figcaption>
</figure>
```
````

## What works

- HTML with CSS, in `<style>` or `style` attributes, and inline `<svg>`. Use HTML boxes, grids and tables where they are enough. Use SVG only when lines must run between things that are not simply side by side
- No scripts, event handlers, links, forms, or anything loaded from a URL (images, fonts, stylesheets): they are all blocked
- No blank lines and no Markdown inside. No line may be only `---`, or start with `## ` or `### `: they would end the section

## How it should look

- One idea per figure, understood at a glance: at most about 7 boxes, with labels of a few words. Put the reasoning in the text, not in the figure
- Labels in Japanese. The `<figcaption>` is one short sentence saying what to see in it
- It must fit a phone. The figure is about 260px wide there and up to 640px on a desktop, so stack a row of boxes below 480px, as in the example (`@media` sees the figure's own width), and set no fixed width above 260px. In an SVG, set a `viewBox` at most 320 wide and no `width` or `height`, with text of 14 or more, and check that every label fits in its box: SVG text does not wrap, and a Japanese character is as wide as the font size
- Colours only through these variables, so that it works in both light and dark: `--text`, `--muted` (secondary text and arrows), `--faint` (borders), `--surface` (the background), `--bg` (a quiet fill), `--accent-soft` (the fill of what matters most), `--accent` (its border), `--accent-ink` (coloured text), and `--answer` (a second fill, when two groups must be told apart).
- Do not tell things apart by colour alone: label them too
- The font, 14px text, tables and captions are already styled. Draw no outer border and no background around the whole figure, and do not use `position: fixed` or heights in `vh`

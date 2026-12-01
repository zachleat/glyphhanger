# glyphhanger-core

The browser-free part of [glyphhanger](https://www.npmjs.com/package/glyphhanger): web font subsetting, TTF/OTF/WOFF/WOFF2 conversion and `@font-face` output. No jsdom or Puppeteer.

To find the glyphs used on a web page, use the [`glyphhanger`](https://www.npmjs.com/package/glyphhanger) CLI.

## Installation

```sh
npm install glyphhanger-core
```

### Optional: `pyftsubset`

Subsetting works out of the box using [HarfBuzz](https://github.com/harfbuzz/harfbuzzjs) (WebAssembly). If [`pyftsubset`](https://github.com/fonttools/fonttools) is installed, it’s used instead (use `setEngine("harfbuzz")` or `setEngine("pyftsubset")` to choose one).

```sh
brew install fonttools
# or
pip3 install fonttools
```

## Usage

```js
import { GlyphHangerAllowlist, GlyphHangerSubset, GlyphHangerFontFace } from "glyphhanger-core";

let allowlist = new GlyphHangerAllowlist("ABCD", { US_ASCII: true });

let subset = new GlyphHangerSubset();
subset.setFontFilesGlob("fonts/*.ttf");
subset.setFormats("woff2,woff");
subset.setOutputDirectory("dist/");
subset.setAxes("wght"); // keep only these variable font axes, or "none" for a static font
subset.subsetAll(allowlist.getAllowlistAsUnicodes());

let fontface = new GlyphHangerFontFace();
fontface.setFamilies("My Family");
fontface.setSubset(subset);
fontface.setUnicodeRange(allowlist.getAllowlistAsUnicodes());
fontface.setCSSOutput(true);
fontface.writeCSSFiles();
```

### Allowlists

`GlyphHangerAllowlist` converts between characters and `unicode-range` values.

```js
new GlyphHangerAllowlist("ABCD").getAllowlistAsUnicodes(); // "U+41-44"
new GlyphHangerAllowlist("U+41-44").getAllowlist(); // "ABCD"
new GlyphHangerAllowlist("™", { LATIN: true }); // `US_ASCII` and `LATIN` presets
```

### Debug Mode

```sh
NODE_DEBUG=glyphhanger* node my-script.js
```

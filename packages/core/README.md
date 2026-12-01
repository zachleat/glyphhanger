# glyphhanger-core

The browser-free pieces of [glyphhanger](https://www.npmjs.com/package/glyphhanger): web font subsetting, TTF/OTF/WOFF/WOFF2 conversion and `@font-face` output.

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

Build the characters to keep with [`characterset`](https://www.npmjs.com/package/characterset) (`npm install characterset`).

```js
import CharacterSet from "characterset";
import { Subsetter } from "glyphhanger-core";

let chars = new CharacterSet("Hello world").union(new CharacterSet("—"));
let range = chars.toHexRangeString(); // "U+20,U+48,U+64,U+65,U+6C,U+6F,U+72,U+77,U+2014"

let subset = new Subsetter();
subset.setFontFiles(["fonts/LatoLatin-Regular.ttf", "fonts/LatoLatin-Italic.ttf"]);
// or subset.setFontFilesGlob("fonts/*.ttf")
subset.setFormats("woff2,woff");
subset.setOutputDirectory("dist/");
subset.setAxes("wght"); // keep only these variable font axes, or "none" for a static font
subset.subsetAll(range);
```

### Subset a font from Google Fonts

Download a raw source font from [`google/fonts`](https://github.com/google/fonts) with [`@11ty/eleventy-fetch`](https://www.11ty.dev/docs/plugins/fetch/) (cached for a day).

```js
import Fetch from "@11ty/eleventy-fetch";
import CharacterSet from "characterset";
import { Subsetter } from "glyphhanger-core";

let buffer = await Fetch("https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Regular.ttf", {
	duration: "1d",
	type: "buffer",
});

let subset = new Subsetter();
subset.setFontFiles([{ name: "Lato-Regular", buffer }]);
subset.setFormats("woff2");
subset.setOutputDirectory("fonts/");
subset.subsetAll(new CharacterSet("Hello world").toHexRangeString());
// Subsetting Lato to Lato-subset.woff2 (was 656.57 kB, now 3.94 kB)
```

### `@font-face` CSS toString

```js
import CharacterSet from "characterset";
import { FontFaceCss, Subsetter } from "glyphhanger-core";

let fontface = new FontFaceCss();
fontface.setFamilies("My Family");
fontface.setUnicodeRange(new CharacterSet("ABCD").toHexRangeString());
fontface.toString();
// @font-face {
//   font-family: My Family;
//   unicode-range: U+41-44;
// }

// Pass a font path to add `src` and variable font axis descriptors (the font is read, not written).
let subset = new Subsetter();
subset.setFormats("woff2,woff");
subset.setAxes("wght");
fontface.setSubset(subset);
fontface.toString("fonts/Fredoka-Variable.ttf");
// @font-face {
//   font-family: My Family;
//   src: url(Fredoka-Variable-subset.woff2) format("woff2"), url(Fredoka-Variable-subset.woff) format("woff");
//   font-weight: 300 700;
//   unicode-range: U+41-44;
// }
```

### Debug Mode

```sh
NODE_DEBUG=glyphhanger* node my-script.js
```

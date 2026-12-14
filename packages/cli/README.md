# glyphhanger

Your web font utility belt. It can subset web fonts. It can show you what unicode-ranges are used on a web site (optionally per font-family). It can also subset web fonts automatically using the unicode-ranges it found. It makes julienne fries.

For subsetting and `@font-face` output in your own code without a browser, use [`glyphhanger-core`](../core/).

## Installation

Available on [npm](https://www.npmjs.com/package/glyphhanger).

```sh
npm install -g glyphhanger
```

### Optional: `pyftsubset`

Subsetting works out of the box using [HarfBuzz](https://github.com/harfbuzz/harfbuzzjs) (WebAssembly). If [`pyftsubset`](https://github.com/fonttools/fonttools) is installed, glyphhanger uses it instead (use `--engine=harfbuzz` or `--engine=pyftsubset` to choose one). You will need `python` too (use `brew install python` if necessary).

```sh
# Use Homebrew
brew install fonttools

# Or use pip3
pip3 install fonttools
```

If you want to read an in-depth tutorial on the installation steps above, please read [How I set up Glyphhanger on macOS for optimizing and converting font files for the Web](https://www.sarasoueidan.com/blog/glyphhanger/) by Sara Soueidan.

## Usage

_Related: operate on existing `unicode-range` values with [Unicode Range Interchange](https://www.zachleat.com/unicode-range-interchange/) ([read the blog post](https://www.zachleat.com/web/unicode-range-interchange/))._

### Find the glyphs in a local file or url

```sh
# local file
glyphhanger ./test.html
glyphhanger ./test.txt

# output characters instead of Unicode code points
glyphhanger ./test.html --string

# remote URL
glyphhanger http://example.com

# multiple URLs, optionally using HTTPS
glyphhanger https://google.com https://www.zachleat.com

# show results for each font-family on the page
glyphhanger ./test.html --json

# show results only for one or more font-family names
glyphhanger ./test.html --family='Open Sans, Roboto'

# Show version
glyphhanger --version

# See more usage
glyphhanger --help
```

### Debug Mode

Replaces `--verbose` in `v3.0.0`.

```sh
> NODE_DEBUG=glyphhanger* glyphhanger http://example.com
```

### Subset font files automatically

Use `--subset="*.ttf"` to select some font files for subsetting. TTF, OTF, WOFF and WOFF2 input files are supported. Note that you can also [subset yourself manually with `pyftsubset`](docs/manual-subset.md) (but glyphhanger is easier).

_Note that the `NODE_DEBUG` output documented above will log the specific `pyftsubset` command that `glyphhanger` used (when using `pyftsubset`). Read more [about `pyftsubset` defaults](https://github.com/filamentgroup/glyphhanger/issues/49)._

#### Just make optimized TTF/WOFF/WOFF2 files

```sh
> glyphhanger --subset="*.ttf"

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.ttf (was 145.06 KB, now 70.25 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 28.73 KB)
```

#### Subset to specific characters only (no URLs)

```sh
> glyphhanger --allowlist=ABCD --subset="*.ttf"

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.ttf (was 145.06 KB, now 4.42 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 2.24 KB)
```

#### Subset to the glyphs at a URL

```sh
> glyphhanger ./test.html --subset="*.ttf"

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.ttf (was 145.06 KB, now 24 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 11.37 KB)
```

#### Subset to the glyphs at a URL only using content that matches a specific font-family

```sh
> glyphhanger ./test.html --subset="*.ttf" --family='Lato,sans-serif'

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.ttf (was 145.06 KB, now 24 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 11.37 KB)
```

#### Specify the formats to output

Available formats: `ttf,woff,woff2`.

```sh
> glyphhanger --allowlist=ABCD --formats=woff2,woff --subset="*.ttf"

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff (was 145.06 KB, now 2.88 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 2.24 KB)
```

#### Output a @font-face block with `--css`

Because we’re not parsing URLs for glyphs, we can optionally use `--family='My Family Name'` to set the name used in the `@font-face` block. Normally `--family` would tell GlyphHanger to only parse text data from nodes using one of the fonts listed in `--family`. Using `--subset` and `--css` together will write a CSS file, too.

```sh
> glyphhanger --allowlist=ABCD --formats=woff2,woff --subset="*.ttf" --css

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff (was 145.06 KB, now 2.88 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 2.24 KB)
Writing CSS file: LatoLatin-Regular.css

@font-face {
  font-family: LatoLatin;
  src: url(sourcesanspro-regular-subset.woff2) format("woff2"), url(sourcesanspro-regular-subset.woff) format("woff");
  unicode-range: U+41-44;
}
```

#### Specify output directory for any files created with `--output`

```sh
> glyphhanger --subset="*.ttf" --output=some/other/path

Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff (was 145.06 KB, now 2.88 KB)
Subsetting LatoLatin-Regular.ttf to LatoLatin-Regular-subset.woff2 (was 145.06 KB, now 2.24 KB)
```

#### Keep only some variable font axes with `--axes`

List the axes to keep; every other axis is fixed at its default and removed. Use `--axes=none` to remove all of them and output a static font. Works with either `--engine`, and `--css` output only includes ranges for kept axes.

```sh
> glyphhanger --US_ASCII --subset="Fredoka-Variable.ttf" --formats=woff2 --axes=wght

Subsetting Fredoka-Variable.ttf to Fredoka-Variable-subset.woff2 (was 159.18 kB, now 19.62 kB) using harfbuzz
```

### Allowlist Characters

`--whitelist` still works as an alias for `--allowlist`.

```sh
# Add in an allowlist of specific characters
glyphhanger https://google.com --allowlist=abcdefgh

# Add in an allowlist as a unicode range
glyphhanger https://google.com --allowlist=U+26

# shortcut to add in an allowlist of all of US-ASCII (with an optional allowlist)
glyphhanger https://google.com --US_ASCII --allowlist=™

# shortcut to add in an allowlist of all Latin characters (with an optional allowlist)
glyphhanger https://google.com --LATIN --allowlist=™
```

#### Manual subsetting
```sh
glyphhanger --allowlist=ABCD --subset="*.ttf"
```

#### Converting unicode ranges and back again

```sh
# Convert a string to a unicode-range
glyphhanger --allowlist=ABCD
glyphhanger --US_ASCII
glyphhanger --US_ASCII --allowlist=ABCD

# Convert a unicode-range to a string
glyphhanger --allowlist=U+41-44 --string
```

### Use the spider to gather URLs from links

Finds all the `<a href>` elements on the page with *local* (not external) links and adds those to the glyphhanger URLs. If you specify `--spider-limit`, `--spider` is assumed.

```sh
glyphhanger ./test.html --spider
glyphhanger ./test.html --spider-limit
glyphhanger ./test.html --spider-limit=10

# No limit
glyphhanger ./test.html --spider-limit=0
```

Default `--spider-limit` is 10. Set to `0` for no limit. This will greatly affect how long the task takes.

### Only search your page for visible text

Make your output even smaller by only subsetting characters that are visible on the page.

```sh
glyphhanger ./test.html --onlyVisible
```

### Only search your page for text matching a CSS selector

Limit results to text inside of elements that match a CSS selector

```sh
glyphhanger ./test.html --cssSelector="pre, #header, .popUp"
```

If paired with `--onlyVisible`, it will only return elements that are both visible and match the selector

### Advanced: `jsdom` Mode ⚠️

JSDOM mode can be useful running against static pages that don’t use a lot of JavaScript generated content. While JSDOM mode can handle some JavaScript generated content, Puppeteer mode should be the safest method for most use cases.

JSDOM mode will also be much faster when running against files on a local filesystem rather than URL targets.

Read more about [the difference between JSDOM and a full headless browser](https://github.com/jsdom/jsdom/wiki/jsdom-vs.-PhantomJS) (like the default mode that glyphhanger uses: Puppeteer/headless Chrome).

```sh
# use faster jsdom mode instead of headless Chrome
glyphhanger ./test.html --jsdom

# jsdom mode works with standard input too
echo "this is a test" | glyphhanger --jsdom
```

## Environment Variables

* `GLYPHHANGER_NO_SANDBOX=1` launches Chrome without its own sandbox.
* `GLYPHHANGER_PORT_POOL_SIZE` sets how many ports the local web server tries, starting at `8093` (default `10`).

## Troubleshooting

* `glyphhanger` uses Puppeteer, the headless Chrome browser. Check out the [Puppeteer Troubleshooting documentation](https://github.com/GoogleChrome/puppeteer/blob/master/docs/troubleshooting.md#chrome-headless-doesnt-launch).

## Testing

`npm test` will run the tests.

## Enhancement Queue

* [Top Voted Issues 👍](https://github.com/zachleat/glyphhanger/issues?q=label%3Aneeds-votes+sort%3Areactions-%2B1-desc)
* Archived: [Voted Issues from `filamentgroup/glyphhanger`](https://github.com/filamentgroup/glyphhanger/issues?q=label%3Aneeds-votes+sort%3Areactions-%2B1-desc)

## Alternatives to GlyphHanger

* [`unicode-ranger` from Jeremy Wagner](https://github.com/malchata/unicode-ranger)
* [`subfont` from Peter Müller](https://www.npmjs.com/package/subfont)
* [`glypht` from valadaptive](https://glypht.valadaptive.dev/docs/)

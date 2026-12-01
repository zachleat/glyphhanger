#!/usr/bin/env node
import { debuglog, parseArgs, styleText } from "node:util";
import { text } from "node:stream/consumers";
import { GlyphHanger } from "./src/GlyphHanger.js";
import { GlyphHangerAllowlist } from "glyphhanger-core/src/GlyphHangerAllowlist.js";
import { GlyphHangerSubset } from "glyphhanger-core/src/GlyphHangerSubset.js";
import { GlyphHangerFontFace } from "glyphhanger-core/src/GlyphHangerFontFace.js";
import { MultipleSpiderPig } from "./src/MultipleUrlSpiderPig.js";
import { WebServer } from "./src/WebServer.js";
import pkg from "./package.json" with { type: "json" };

// Like minimist, `--name value` uses the next argument as the value unless it's another flag.
const VALUE_OPTIONS = new Set(["--allowlist", "--whitelist", "--subset", "--formats", "--output", "--classname", "--cssSelector", "--timeout", "--port", "--family", "--spider-limit", "--engine", "--axes"]);

function joinOptionValues(args) {
	let joined = [];
	for( let arg of args ) {
		let previous = joined.at(-1);
		if( VALUE_OPTIONS.has(previous) && !arg.startsWith("-") ) {
			joined[joined.length - 1] = `${previous}=${arg}`;
		} else {
			joined.push(arg);
		}
	}
	return joined;
}

// Non-strict mode returns `--name=value` as a string and a bare `--name` as `true`.
const { values, positionals } = parseArgs({
	args: joinOptionValues(process.argv.slice(2)),
	strict: false,
	allowPositionals: true,
	options: {
		w: { type: "string" },
	},
});
const argv = { ...values, _: positionals };
const debug = debuglog( "glyphhanger:cli" );

var allowlist = new GlyphHangerAllowlist( argv.w || argv.allowlist || argv.whitelist, {
	US_ASCII: argv.US_ASCII,
	LATIN: argv.LATIN
});

var gh = new GlyphHanger();
gh.setUnicodesOutput( argv.string );
gh.setAllowlist( allowlist );
gh.setSubset( argv.subset );
gh.setJson( argv.json );
gh.setClassName( argv.classname );
gh.setFamilies( argv.family );
gh.setTimeout( argv.timeout && Number( argv.timeout ) );
if( argv.port ) {
	WebServer.setStartPort( Number( argv.port ) );
}
gh.setVisibilityCheck( argv.onlyVisible );
gh.setCSSSelector( argv.cssSelector );
if( argv.jsdom ) {
	gh.setEnvironmentJSDOM();
}

var subset = new GlyphHangerSubset();
subset.setOutputDirectory(argv.output);
try {
	subset.setEngine(argv.engine);
	subset.setAxes(argv.axes);
} catch(e) {
	console.log(styleText("red", e.message));
	process.exit(1);
}

if( argv.formats ) {
	subset.setFormats( argv.formats );
}
if( argv.subset ) {
	subset.setFontFilesGlob( argv.subset );
}

var fontface = new GlyphHangerFontFace();
fontface.setFamilies( argv.family );
fontface.setCSSOutput( argv.css );

if( argv.subset ) {
	fontface.setSubset( subset );
}

// glyphhanger --version
// glyphhanger --help
// glyphhanger
// glyphhanger http://localhost/
// glyphhanger http://localhost/ --timeout									(change timeout, in ms, default is 30000)
// glyphhanger http://localhost/ http://localhost2/					(multiple urls are welcome)
// glyphhanger http://localhost/ --spider 									(limit default 10)
// glyphhanger http://localhost/ --spider-limit							(limit default 10)
// glyphhanger http://localhost/ --spider-limit=0 					(no limit)
// glyphhanger http://localhost/ --spider-limit=1						(limit 1)
// glyphhanger --allowlist=ABCD															(convert characters to unicode range)
// glyphhanger --US_ASCII																		(convert characters to unicode range)
// glyphhanger --US_ASCII --allowlist=ABCD									(convert characters to unicode range)
// glyphhanger --LATIN
// glyphhanger --subset=*.ttf																(file format conversion)
// glyphhanger --subset=*.ttf --allowlist=ABCD							(reduce to allowlist characters)
// glyphhanger --subset=*.ttf --US_ASCII										(reduce to US_ASCII characters)
// glyphhanger --subset=*.ttf --US_ASCII --allowlist=ABCD		(reduce to US_ASCII union with allowlist)
// glyphhanger --family='My Serif'													(outputs results for specific family)
// glyphhanger --family='My Serif' --css										(outputs results for specific family with a font-face block)
// glyphhanger --subset=*.ttf --family='My Serif'						(subset group of fonts to results for specific family)
// glyphhanger --subset=*.ttf --family='My Serif' -css			(subset group of fonts to results for specific family and a font-face block)
// glyphhanger --subset=*.ttf --output=dist/								(change the output directory for subset files)
// glyphhanger --subset=*.ttf --axes=wght										(keep only the wght variable font axis)
// glyphhanger --subset=*.ttf --axes=none										(remove all variable font axes)
// glyphhanger --subset=*.ttf --engine=harfbuzz						(subset with HarfBuzz WebAssembly instead of pyftsubset)

(async function() {
	// Only --jsdom without URLs reads stdin, since an open pipe or terminal may never send EOF.
	let standardInput = "";
	if( argv.jsdom && !argv._.length && !process.stdin.isTTY ) {
		let hint = setTimeout(() => {
			console.error( "glyphhanger --jsdom: waiting for HTML on standard input (pipe some in, or pass a URL)" );
		}, 1000);
		standardInput = (await text(process.stdin)).trim();
		clearTimeout(hint);
	}
	gh.setStandardInput(standardInput);

	if( argv.version ) {
		console.log( pkg.version );
	} else if( argv.help ) {
		gh.outputHelp();
	} else if( argv._ && argv._.length || standardInput ) {
		// Spider
		try {
			if( argv.spider || argv[ 'spider-limit' ] ) {
				let sp = new MultipleSpiderPig();
				sp.setLimit(argv[ 'spider-limit' ]);
				await sp.fetchUrls( argv._ );

				let urls = sp.getUrlsWithLimit();
				await sp.finish();
				debug( "Urls (after limit): %o", urls );

				await gh.fetchUrls( urls );
			} else {
				await gh.fetchUrls( argv._ );
			}
		} catch(e) {
			console.log(styleText("red", "GlyphHanger Fetch Error: "), e);
			process.exitCode = 1;
		}

		gh.output();
		try {
			fontface.setUnicodeRange( gh.getUnicodeRange() );
			fontface.writeCSSFiles();
		} catch(e) {
			console.log(styleText("red", "GlyphHangerFontFace Error: "), e);
			process.exitCode = 1;
		}

		try {
			if( argv.subset ) {
				subset.subsetAll( gh.getUnicodeRange() );
			}
		} catch(e) {
			console.log(styleText("red", "GlyphHangerSubset Error: "), e);
			process.exitCode = 1;
		}

		try {
			fontface.output();
		} catch(e) {
			console.log(styleText("red", "GlyphHangerFontFace Error: "), e);
			process.exitCode = 1;
		}
	} else { // not using URLs
		if( argv.subset ) {
			gh.output();

			try {
				// --subset with or without --allowlist
				subset.subsetAll( !allowlist.isEmpty() ? allowlist.getAllowlistAsUnicodes() : allowlist.getUniversalRangeAsUnicodes() );
			} catch(e) {
				process.exitCode = 1;
				console.log(styleText("red", "GlyphHangerSubset Error: "), e);
			}

			try {
				if(!allowlist.isEmpty()) {
					fontface.setUnicodeRange( allowlist.getAllowlistAsUnicodes());
				}
				fontface.writeCSSFiles();
				fontface.output();
			} catch(e) {
				process.exitCode = 1;
				console.log(styleText("red", "GlyphHangerFontFace Error: "), e);
			}
		} else if( !allowlist.isEmpty() ) {
			// not subsetting, just output the code points (can convert allowlist string to code points)
			gh.outputUnicodes();

			try {
				fontface.setUnicodeRange( allowlist.getAllowlistAsUnicodes());
				fontface.writeCSSFiles();
				fontface.output();
			} catch(e) {
				process.exitCode = 1;
				console.log(styleText("red", "GlyphHangerFontFace Error: "), e);
			}
		} else {
			gh.outputHelp();
		}

	}
})();

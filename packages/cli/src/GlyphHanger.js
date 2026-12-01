import { debuglog, styleText } from "node:util";
import CharacterSet from "characterset";
import { WebServer } from "./WebServer.js";
import { GlyphHangerAllowlist } from "glyphhanger-core/src/GlyphHangerAllowlist.js";
import { GlyphHangerEnvironment } from "./GlyphHangerEnvironment.js";

const debug = debuglog("glyphhanger");

export class GlyphHanger {
	constructor() {
		this.sets = {
			"*": new CharacterSet()
		};

		this.timeout = 30000;
		this.onlyVisible = false;
		this.allowlist = new GlyphHangerAllowlist();
		this.env = new GlyphHangerEnvironment();
	}

	setEnvironmentJSDOM() {
		this.env.setEnvironment("jsdom");
	}

	setSubset( subset ) {
		this.subset = !!subset;
	}

	setFamilies( families ) {
		this.families = families;
	}

	setJson( outputJson ) {
		this.outputJson = !!outputJson;
	}

	setClassName( classname ) {
		this.className = classname;
	}

	setTimeout( timeout ) {
		if(timeout || timeout === 0) {
			this.timeout = timeout;
		}
	}

	setUnicodesOutput( showString ) {
		this.unicodes = !showString;
	}

	getIsCodePoints() {
		return this.subset ? true : this.unicodes;
	}

	setVisibilityCheck( onlyVisible ) {
		this.onlyVisible = !!onlyVisible;
	}

	setCSSSelector( cssSelector ) {
		this.cssSelector = cssSelector || '*'
	}

	// Alias for the pre-7.1 name.
	setWhitelist( allowlistObj ) {
		this.setAllowlist( allowlistObj );
	}

	setAllowlist( allowlistObj ) {
		this.allowlist = allowlistObj;

		this.sets["*"] = this.sets["*"].union( this.allowlist.getCharacterSet() );
	}

	addToSets( results ) {
		for( var family in results ) {
			if( !( family in this.sets ) ) {
				this.sets[family] = new CharacterSet();
				this.sets[family] = this.sets[family].union( this.allowlist.getCharacterSet() );
			}

			this.sets[family].add.apply( this.sets[family], results[family] );
		}
	}

	getSets() {
		return this.sets;
	}

	getUniversalSet() {
		return this.sets['*'];
	}

	getSetForFamilies(families) {
		if( typeof families === "string" ) {
			families = families.split(",").map(family => family.trim());
		}

		// case insensitive map
		let familyMap = {};
		for( let familyName of families ) {
			familyMap[familyName.toLowerCase()] = true;
		}

		let set = new CharacterSet();
		for( let family in this.sets ) {
			if(familyMap[family.toLowerCase()]) {
				set = set.union( this.sets[family] );
			}
		}

		set = set.union( this.allowlist.getCharacterSet() );

		return set;
	}

	getOptions() {
		return {
			className: this.className,
			onlyVisible: this.onlyVisible,
			cssSelector: this.cssSelector
		};
	}

	setStandardInput(standardInput) {
		this.standardInput = standardInput;
		this.env.setStandardInput(this.standardInput);
	}

	async _fetchUrl( url ) {
		debug( "requesting: %o", url );

		let page = await this.env.getPage(url);
		if(!page) {
			return false;
		}
		let options = this.getOptions();
		let json = await this.env.getResults(page, options);

		debug("Adding to set for %o: %o", url, json);
		this.addToSets(json);
	}

	async fetchUrls( urls ) {
		try {
			await this._fetchUrls( urls );
		} finally {
			// A server left open on failure keeps the CLI process alive.
			if(this.env.requiresWebServer()) {
				debug("Closing static server");
				WebServer.close(this.staticServer);
			}

			await this.env.close();
		}
	}

	async _fetchUrls( urls ) {
		let failCount = 0;
		if( !urls.length && this.standardInput ) {
			if( !this.env.isJSDOM() ) {
				throw new Error("Standard input mode requires using --jsdom");
			}
			let result = await this._fetchUrl();
			if( result === false ) {
				failCount++;
			}
		} else {
			for( let url of urls ) {
				debug("WebServer.isValidUrl(%o)", url);

				let urlStr = url;
				if(this.env.requiresWebServer()) {
					if(!WebServer.isValidUrl(url) || url.indexOf('http://localhost:') === 0 ) {
						if( !this.staticServer ) {
							debug("Creating static server");
							this.staticServer = await WebServer.getStaticServer();
						}
					}

					urlStr = WebServer.getUrl(url);
				}

				let result = await this._fetchUrl(urlStr);
				if( result === false ) {
					failCount++;
				}
			}
		}

		if( failCount ) {
			console.log( styleText("red", `${failCount} of ${urls.length} urls failed.` ) );
		}
	}

	getOutputForSet(set) {
		if( this.getIsCodePoints() ) {
			return set.toHexRangeString();
		} else {
			return set.toArray().map(function( code ) {
				return String.fromCharCode( code );
			}).join('');
		}
	}

	getActiveSet() {
		let set = this.sets['*'];
		if( this.families && this.families !== true ) {
			set = this.getSetForFamilies(this.families);
		}
		return set;
	}

	getUnicodeRange() {
		return this.getActiveSet().toHexRangeString();
	}

	outputUnicodes() {
		console.log( this.unicodes ? this.allowlist.getAllowlistAsUnicodes() : this.allowlist.getAllowlist() );
	}

	output() {
		var outputStr = [];

		if( this.outputJson || this.families === true ) {
			// JSON format
			var jsonLines = [];
			for( var family in this.sets ) {
				jsonLines.push("\"" + family + "\": \"" + this.getOutputForSet( this.sets[family] ) + "\"");
			}
			outputStr.push("{ " + jsonLines.join(",\n  ") + " }");
		} else {
			let activeSet = this.getActiveSet();
			// output the combined universal set
			outputStr.push( this.getOutputForSet( activeSet ) );
		}

		console.log( outputStr.join("\n") );	
	}

	outputHelp() {
		var out = [];

		out.push( styleText("red", "glyphhanger error: requires at least one URL or allowlist." ) );
		out.push( "" );
		out.push( "usage: glyphhanger ./test.html" );
		out.push( "       glyphhanger http://example.com" );
		out.push( "       glyphhanger https://google.com https://www.filamentgroup.com" );
		out.push( "       glyphhanger http://example.com --subset=*.ttf" );
		out.push( "       glyphhanger --allowlist=abcdef --subset=*.ttf" );
		out.push( "" );
		out.push( "arguments: " );
		out.push( "  --version" );
		out.push( "  --allowlist=abcdef" );
		out.push( "       Characters to always include (optionally also --US_ASCII). Alias: --whitelist." );
		out.push( "  --string" );
		out.push( "       Output the actual characters instead of Unicode code point values." );
		out.push( "  --family='Lato,monospace'" );
		out.push( "       Show only results matching one or more font-family names (comma separated, case insensitive)." );
		out.push( "  --json" );
		out.push( "       Show detailed JSON results (including per font-family glyphs for results)." );
		out.push( "  --css" );
		out.push( "       Output a @font-face block for the current data." );
		out.push( "  --subset=*.ttf" );
		out.push( "       Automatically subsets one or more font files using fonttools `pyftsubset` (or HarfBuzz if `pyftsubset` isn’t installed)." );
		out.push( "  --formats=ttf,woff,woff2" );
		out.push( "       Comma separated list of output formats for --subset." );
		out.push( "  --engine=harfbuzz" );
		out.push( "       Choose the subsetting engine: harfbuzz (WebAssembly) or pyftsubset (default: pyftsubset if installed, otherwise harfbuzz)." );
		out.push( "  --axes=wght,wdth" );
		out.push( "       Variable font axes to keep; all other axes are fixed at their default and removed." );
		out.push( "       Use --axes=none to remove all of them (outputs a static font)." );
		out.push( "" );
		out.push( "  --spider" );
		out.push( "       Gather local URLs from the main page and navigate those URLs." );
		out.push( "  --spider-limit=10" );
		out.push( "       Maximum number of URLs gathered from the spider (default: 10, use 0 to ignore)." );
		out.push( "  --timeout" );
		out.push( "       Maximum navigation time for a single URL." );
		out.push( "  --port=8093" );
		out.push( "       First port to try for the local web server; the next ones are tried if it is in use." );
		out.push( "  --onlyVisible" );
		out.push( "       Only process text that is actually visible." );
		console.log( out.join( "\n" ) );
	}
}

export { GlyphHanger as default };

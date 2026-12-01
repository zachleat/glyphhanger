import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { debuglog, styleText } from "node:util";
import { Format } from "./Format.js";
import { pinAxesWithHarfBuzz, subsetWithHarfBuzz } from "./HarfBuzzSubset.js";
import { readVariationAxes, toSfnt, toWoff, toWoff2 } from "./webfont/WebFontWrapper.js";

const debug = debuglog("glyphhanger:subset");
const SIZE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"];

function formatFileSize(bytes) {
	let exponent = Math.min(Math.floor(Math.log10(Math.max(bytes, 1)) / 3), SIZE_UNITS.length - 1);
	return new Intl.NumberFormat("en", {
		style: "unit",
		unit: SIZE_UNITS[exponent],
		maximumFractionDigits: 2,
	}).format(bytes / 1000 ** exponent);
}

export class Subsetter {
	constructor() {
		this.formats = new Format();
	}

	// Allowlist of variable font axes to keep; every other axis is fixed at its default and removed with HarfBuzz after either engine subsets. `none` removes all of them.
	setAxes( axes ) {
		if( axes === "none" ) {
			this.axes = [];
		} else if( typeof axes === "string" && axes ) {
			this.axes = axes.split(",").map( tag => tag.trim() );
			for( let tag of this.axes ) {
				if( tag.length !== 4 ) {
					throw new Error( `Invalid --axes tag: ${tag} (use four-letter axis tags, for example wght,wdth, or none)` );
				}
			}
		}
	}

	getAxes() {
		return this.axes;
	}

	setOutputDirectory( outputDir ) {
		if( outputDir ) {
			this.outputDirectory = outputDir;
		}
	}

	// Without an engine, pyftsubset is used if installed and HarfBuzz otherwise.
	setEngine( engine ) {
		if( engine && engine !== "harfbuzz" && engine !== "pyftsubset" ) {
			throw new Error( `Unknown --engine: ${engine} (use harfbuzz or pyftsubset)` );
		}
		this.engine = engine;
	}

	getOutputDirectory() {
		return this.outputDirectory;
	}

	setInputFilesGlob( ttfFilesGlob ) {
		this.fontPaths = fs.globSync( ttfFilesGlob );
		if( !this.fontPaths.length ) {
			console.log( styleText("yellow", `Warning: --subset=${ttfFilesGlob} matched no font files.` ) );
		}
	}

	// Alias for the pre-split name.
	setFontFilesGlob( ttfFilesGlob ) {
		this.setInputFilesGlob( ttfFilesGlob );
	}

	// Each entry is a file path or a `{ name, buffer }` object; `name` (a filename or family name like `Lato`) sets the output filenames.
	setInput( ttfFontFiles ) {
		for( let font of ttfFontFiles ) {
			if( typeof font !== "string" && !( typeof font?.name === "string" && font.buffer instanceof Uint8Array ) ) {
				throw new Error( "setInput entries must be file paths or { name, buffer } objects." );
			}
		}
		this.fontPaths = ttfFontFiles;
	}

	// Alias for the pre-split name.
	setFontFiles( ttfFontFiles ) {
		this.setInput( ttfFontFiles );
	}

	getFontName( font ) {
		return typeof font === "string" ? font : font.name;
	}

	readFont( font ) {
		return typeof font === "string" ? fs.readFileSync( font ) : Buffer.from( font.buffer );
	}

	setFormats( formatsString ) {
		if( formatsString ) {
			this.formats.setFormats( formatsString );
		}
	}

	getPath( filePath, dir ) {
		if( dir ) {
			return path.join(dir, filePath);
		} else {
			return filePath;
		}
	}

	getPaths() {
		return this.fontPaths;
	}

	getSrcsObject( ttfPath, dir ) {
		var srcs = {};
		if( this.formats.hasFormat( "woff2" ) ) {
			srcs.woff2 = this.getPath(this.getFilenameFromTTFPath(ttfPath, "woff2"), dir);
		}
		if( this.formats.hasFormat( "woff" ) ) {
			srcs.woff = this.getPath(this.getFilenameFromTTFPath(ttfPath, "woff"), dir);
		}
		if( this.formats.hasFormat( "ttf" ) ) {
			srcs.truetype = this.getPath(this.getFilenameFromTTFPath(ttfPath), dir);
		}
		return srcs;
	}

	getFilenames( ttfPath, dir ) {
		var files = [];
		if( this.formats.hasFormat( "ttf" ) ) {
			files.push(this.getPath(this.getFilenameFromTTFPath(ttfPath), dir));
		}
		if( this.formats.hasFormat( "woff" ) ) {
			files.push(this.getPath(this.getFilenameFromTTFPath(ttfPath, "woff"), dir));
		}
		if( this.formats.hasFormat( "woff2" ) ) {
			files.push(this.getPath(this.getFilenameFromTTFPath(ttfPath, "woff2"), dir));
		}
		return files;
	}

	// Only font extensions count, so a name like `Font Awesome 6.5` keeps its `.5`.
	getFontExtension( font ) {
		let ext = path.extname( this.getFontName( font ) );
		return [".ttf", ".otf", ".woff", ".woff2"].includes( ext.toLowerCase() ) ? ext : "";
	}

	getFontBaseName( font ) {
		return path.basename( this.getFontName( font ), this.getFontExtension( font ) );
	}

	getFilenameFromTTFPath( ttfPath, format ) {
		let inputExt = this.getFontExtension( ttfPath );
		// Subsetting a WOFF/WOFF2 input (or a name without an extension) to the ttf format writes uncompressed font data.
		var ext = format ? "." + format : ( ["", ".woff", ".woff2"].includes( inputExt.toLowerCase() ) ? ".ttf" : inputExt );
		var outputFilename = this.getFontBaseName( ttfPath ) + "-subset" + ext;
		return outputFilename;
	}

	write( unicodes ) {
		for( let fontPath of this.fontPaths ) {
			let sfnt = this.subsetFont( fontPath, unicodes );
			for( let format of ["ttf", "woff", "woff2"] ) {
				if( this.formats.hasFormat( format ) ) {
					this.writeFont( fontPath, sfnt, unicodes, format );
				}
			}
		}
	}

	// Returns the files write() would create, in memory: `[{ name, format, filename, buffer }]` for each input and format.
	toBuffer( unicodes ) {
		let results = [];
		for( let font of this.fontPaths ) {
			let sfnt = this.subsetFont( font, unicodes );
			for( let format of ["ttf", "woff", "woff2"] ) {
				if( this.formats.hasFormat( format ) ) {
					results.push({
						name: this.getFontName( font ),
						format,
						filename: this.getFilenameFromTTFPath( font, format === "ttf" ? undefined : format ),
						buffer: this.encode( sfnt, format ),
					});
				}
			}
		}
		return results;
	}

	// Alias for the pre-split name.
	subsetAll( unicodes ) {
		return this.write( unicodes );
	}

	// Subsets one font (a path or `{ name, buffer }`) to uncompressed TTF/OTF data.
	subsetFont( inputFile, unicodes ) {
		return this.limitAxes( inputFile, this.subsetWithEngine( inputFile, unicodes ) );
	}

	encode( sfnt, format ) {
		if( format === "woff" ) {
			return toWoff( sfnt );
		}
		if( format === "woff2" ) {
			return toWoff2( sfnt );
		}
		return sfnt;
	}

	limitAxes( inputFile, sfnt ) {
		let name = this.getFontName( inputFile );
		let keep = this.getAxes();
		if( !keep ) {
			return sfnt;
		}

		let fontAxes = readVariationAxes( sfnt ).map( axis => axis.tag );
		let missing = keep.filter( tag => !fontAxes.includes( tag ) );
		if( missing.length ) {
			console.log( styleText("yellow", `Warning: ${name} has no ${missing.join(", ")} axis.` ) );
		}

		let removed = fontAxes.filter( tag => !keep.includes( tag ) );
		if( !removed.length ) {
			return sfnt;
		}

		console.log( "Removing variable font axes from", name + ":", removed.join(", ") );
		return pinAxesWithHarfBuzz( sfnt, removed );
	}

	// Both engines output a subset TTF/OTF once per font; WOFF/WOFF2 are wrapped in JavaScript so the formats match.
	subsetWithEngine( inputFile, unicodes ) {
		let input = this.readFont( inputFile );
		let font = toSfnt( input );

		if( this.engine !== "harfbuzz" ) {
			let tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), "glyphhanger-" ) );
			let outputFile = path.join( tmpDir, "output.ttf" );
			let inputPath = inputFile;
			// pyftsubset gets decoded WOFF/WOFF2 input so it doesn’t need Python brotli.
			if( font !== input || typeof inputFile !== "string" ) {
				inputPath = path.join( tmpDir, "input.ttf" );
				fs.writeFileSync( inputPath, font );
			}
			let args = [ inputPath, "--output-file=" + outputFile, "--unicodes=" + unicodes, "--layout-features=*" ];

			try {
				debug("command: pyftsubset %o", args);

				let result = spawnSync( "pyftsubset", args, { stdio: "inherit" } );
				if( result.error?.code === "ENOENT" ) {
					if( this.engine === "pyftsubset" ) {
						console.log( "`pyftsubset` from fonttools is required for --engine=pyftsubset." );
						process.exit(1);
					}
					debug("`pyftsubset` not found, falling back to HarfBuzz");
					this.engine = "harfbuzz";
				} else if( result.status !== 0 ) {
					console.log( "Error: pyftsubset command failed (pyftsubset " + args.join( " " ) + ")." );
					process.exit(1);
				} else {
					this.engine = "pyftsubset";
					return fs.readFileSync( outputFile );
				}
			} finally {
				fs.rmSync( tmpDir, { recursive: true, force: true } );
			}
		}

		debug("HarfBuzz subset: %o", this.getFontName( inputFile ));
		return subsetWithHarfBuzz( font, unicodes );
	}

	// Kept for v7.0.0 compatibility; subsets and writes a single format (ttf when format is omitted).
	subset( inputFile, unicodes, format ) {
		this.writeFont( inputFile, this.subsetFont( inputFile, unicodes ), unicodes, format ? format.toLowerCase() : "ttf" );
	}

	writeFont( inputFile, sfnt, unicodes, format ) {
		var name = this.getFontName( inputFile );
		var outputFilename = this.getFilenameFromTTFPath( inputFile, format === "ttf" ? undefined : format );
		var outputDir = this.outputDirectory || path.dirname( name );
		var outputFullPath = path.join( outputDir, outputFilename );
		if( outputDir ) {
			fs.mkdirSync( outputDir, { recursive: true } );
		}

		let output = this.encode( sfnt, format );
		fs.writeFileSync( outputFullPath, output );

		if( !unicodes ) {
			console.log( styleText("yellow", "Warning: the unicode range for " + outputFilename + " was empty! Is your --family wrong? Was your URL empty?" ) );
		}
		var inputSize = typeof inputFile === "string" ? fs.statSync( inputFile ).size : inputFile.buffer.length;
		console.log( "Subsetting", name, "to", outputFilename, "(was " + styleText("red", formatFileSize( inputSize ) ) + ", now " + styleText("green", formatFileSize( output.length ) ) + ") using " + this.engine );
	}
}

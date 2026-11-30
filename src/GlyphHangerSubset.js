import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { debuglog, styleText } from "node:util";
import GlyphHangerFormat from "./GlyphHangerFormat.js";
import { subsetWithHarfBuzz } from "./HarfBuzzSubset.js";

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

export default class GlyphHangerSubset {
	constructor() {
		this.formats = new GlyphHangerFormat();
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

	setFontFilesGlob( ttfFilesGlob ) {
		this.fontPaths = fs.globSync( ttfFilesGlob );
	}

	setFontFiles( ttfFontFiles ) {
		this.fontPaths = ttfFontFiles;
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

	getFilenameFromTTFPath( ttfPath, format ) {
		var fontPath = path.parse( ttfPath );
		var outputFilename = fontPath.name + "-subset" + ( format ? "." + format : fontPath.ext );
		return outputFilename;
	}

	subsetAll( unicodes, formats ) {
		this.fontPaths.forEach(function( fontPath ) {
			if( this.formats.hasFormat( "ttf" ) ) {
				this.subset( fontPath, unicodes );
			}
			if( this.formats.hasFormat( "woff" ) ) {
				this.subset( fontPath, unicodes, "woff", false );
			}
			if( this.formats.hasFormat( "woff2" ) ) {
				this.subset( fontPath, unicodes, "woff2" );
			}
		}.bind( this ));
	}

	subset( inputFile, unicodes, format ) {
		var outputFilename = this.getFilenameFromTTFPath( inputFile, format );
		var outputDir = this.outputDirectory || path.parse( inputFile ).dir;
		var outputFullPath = path.join( outputDir, outputFilename );
		var args = [];
		args.push( inputFile );
		args.push( "--output-file=" + outputFullPath );
		args.push( "--unicodes=" + unicodes );
		args.push( "--layout-features=*" );
		if( format ) {
			format = format.toLowerCase();

			args.push( "--flavor=" + format );
		}

		if( this.engine !== "harfbuzz" ) {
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
			}
		}

		if( this.engine === "harfbuzz" ) {
			debug("HarfBuzz subset: %o", { inputFile, outputFullPath, format });
			fs.writeFileSync( outputFullPath, subsetWithHarfBuzz( fs.readFileSync( inputFile ), unicodes, format ) );
		}

		if( !unicodes ) {
			console.log( styleText("yellow", "Warning: the unicode range for " + outputFilename + " was empty! Is your --family wrong? Was your URL empty?" ) );
		}
		var inputStat = fs.statSync( inputFile );
		var outputStat = fs.statSync( outputFullPath );
		console.log( "Subsetting", inputFile, "to", outputFilename, "(was " + styleText("red", formatFileSize( inputStat.size ) ) + ", now " + styleText("green", formatFileSize( outputStat.size ) ) + ")" );
	}
}

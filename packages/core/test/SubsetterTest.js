import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { Subsetter } from "../src/Subsetter.js";
import { subsetWithHarfBuzz } from "../src/HarfBuzzSubset.js";
import { fromWoff, fromWoff2, toWoff, toWoff2 } from "../src/webfont/WebFontWrapper.js";

const FONT = fs.readFileSync("test/fonts/sourcesanspro-regular.ttf");

function getTables( sfnt ) {
	let tables = {};
	for( let j = 0; j < sfnt.readUInt16BE(4); j++ ) {
		let record = 12 + j * 16;
		let offset = sfnt.readUInt32BE(record + 8);
		tables[sfnt.toString("latin1", record, record + 4)] = sfnt.subarray(offset, offset + sfnt.readUInt32BE(record + 12));
	}
	return tables;
}

// Returns each fvar axis as [tag, min, default, max].
function getAxes( sfnt ) {
	let fvar = getTables( sfnt ).fvar;
	let axesOffset = fvar.readUInt16BE(4);
	return Array.from({ length: fvar.readUInt16BE(8) }, (_, j) => {
		let record = axesOffset + j * fvar.readUInt16BE(10);
		return [fvar.toString("latin1", record, record + 4), ...[4, 8, 12].map(offset => fvar.readInt32BE(record + offset) / 65536)];
	});
}

describe( "Subsetter", function() {
	it( "getFilenameFromTTFPath", function() {
		var subset = new Subsetter();
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf"), "roboto-subset.ttf" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf", "woff"), "roboto-subset.woff" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf", "woff2"), "roboto-subset.woff2" );
	});

	it( "getFilenames (no formats set)", function() {
		var subset = new Subsetter();
		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff2"] );
	});

	it( "getFilenameFromTTFPath (WOFF input)", function() {
		var subset = new Subsetter();
		assert.equal( subset.getFilenameFromTTFPath("roboto.woff"), "roboto-subset.ttf" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.woff2"), "roboto-subset.ttf" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.otf"), "roboto-subset.otf" );
	});

	it( "getFilenames (woff, woff2)", function() {
		var subset = new Subsetter();
		subset.setFormats( "woff,woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff", "roboto-subset.woff2"] );
	});

	it( "getFilenames (all)", function() {
		var subset = new Subsetter();
		subset.setFormats( "ttf,woff,woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.ttf", "roboto-subset.woff", "roboto-subset.woff2"] );
	});

	it( "getFilenames (just woff)", function() {
		var subset = new Subsetter();
		subset.setFormats( "woff" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff"] );
	});

	it( "getFilenames (just woff2)", function() {
		var subset = new Subsetter();
		subset.setFormats( "woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff2"] );
	});

	it( "subsetWithHarfBuzz (ttf)", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		assert.equal( ttf.readUInt32BE(0), 0x00010000 );
		assert.ok( ttf.length < FONT.length );
	});

	it( "toWoff", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		let woff = toWoff( ttf );
		assert.equal( woff.toString("latin1", 0, 4), "wOFF" );
		assert.equal( woff.readUInt32BE(8), woff.length );
		assert.equal( woff.readUInt16BE(12), ttf.readUInt16BE(4) );
	});

	it( "toWoff2", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		let woff2 = toWoff2( ttf );
		assert.equal( woff2.toString("latin1", 0, 4), "wOF2" );
		assert.equal( woff2.readUInt32BE(8), woff2.length );

		let numTables = ttf.readUInt16BE(4);
		assert.equal( woff2.readUInt16BE(12), numTables );

		let readUIntBase128 = () => {
			let value = 0;
			let byte;
			do {
				byte = woff2[offset++];
				value = value * 128 + (byte & 0x7F);
			} while( byte & 0x80 );
			return value;
		};

		// Each entry is flags, an arbitrary tag, origLength, then transformLength for the transformed glyf and loca.
		let offset = 48;
		let entries = [];
		for( let j = 0; j < numTables; j++ ) {
			let tag = woff2.toString("latin1", offset + 1, offset + 5);
			offset += 5;
			let origLength = readUIntBase128();
			let storedLength = tag === "glyf" || tag === "loca" ? readUIntBase128() : origLength;
			entries.push({ tag, storedLength });
		}

		let tags = entries.map(entry => entry.tag);
		assert.equal( tags[tags.indexOf("glyf") + 1], "loca" );
		assert.equal( entries.find(entry => entry.tag === "loca").storedLength, 0 );

		let decompressed = zlib.brotliDecompressSync( woff2.subarray(offset, offset + woff2.readUInt32BE(20)) );
		assert.equal( decompressed.length, entries.reduce((sum, entry) => sum + entry.storedLength, 0) );

		// The transformed glyf header stores numGlyphs at offset 4, matching maxp.
		let maxpRecord = [...Array(numTables).keys()].map(j => 12 + j * 16).find(record => ttf.toString("latin1", record, record + 4) === "maxp");
		let glyfOffset = entries.slice(0, tags.indexOf("glyf")).reduce((sum, entry) => sum + entry.storedLength, 0);
		assert.equal( decompressed.readUInt16BE(glyfOffset + 4), ttf.readUInt16BE(ttf.readUInt32BE(maxpRecord + 8) + 4) );
	});

	it( "fromWoff", function() {
		assert.deepEqual( getTables( fromWoff( toWoff( FONT ) ) ), getTables( FONT ) );
	});

	it( "fromWoff2", function() {
		let decoded = fromWoff2( toWoff2( FONT ) );
		let { glyf, loca, head, ...tables } = getTables( decoded );
		let { glyf: _glyf, loca: _loca, head: _head, ...original } = getTables( FONT );
		assert.deepEqual( tables, original );

		// Decoding is stable once glyf is in the decoder’s own encoding.
		assert.deepEqual( getTables( fromWoff2( toWoff2( decoded ) ) ), getTables( decoded ) );
	});

	it( "subset (v7.0.0 compatibility)", function() {
		let dir = fs.mkdtempSync( path.join( os.tmpdir(), "glyphhanger-test-" ) );
		let subset = new Subsetter();
		subset.setEngine( "harfbuzz" );
		subset.setOutputDirectory( dir );

		subset.subset( "test/fonts/sourcesanspro-regular.ttf", "U+41-43" );
		subset.subset( "test/fonts/sourcesanspro-regular.ttf", "U+41-43", "WOFF2" );

		assert.equal( fs.readFileSync( path.join( dir, "sourcesanspro-regular-subset.ttf" ) ).readUInt32BE(0), 0x00010000 );
		assert.equal( fs.readFileSync( path.join( dir, "sourcesanspro-regular-subset.woff2" ) ).toString( "latin1", 0, 4 ), "wOF2" );
		fs.rmSync( dir, { recursive: true } );
	});

	it( "setInput accepts { name, buffer } entries", function() {
		let dir = fs.mkdtempSync( path.join( os.tmpdir(), "glyphhanger-test-" ) );
		let subset = new Subsetter();
		subset.setEngine( "harfbuzz" );
		subset.setFormats( "woff2" );
		subset.setOutputDirectory( dir );
		subset.setInput([ { name: "Source.ttf", buffer: FONT } ]);
		subset.write( "U+41-43" );

		assert.equal( fs.readFileSync( path.join( dir, "Source-subset.woff2" ) ).toString( "latin1", 0, 4 ), "wOF2" );
		fs.rmSync( dir, { recursive: true } );
	});

	it( "{ name, buffer } entries don’t need a file extension", function() {
		let subset = new Subsetter();
		assert.equal( subset.getFilenameFromTTFPath({ name: "Lato", buffer: FONT }), "Lato-subset.ttf" );
		assert.equal( subset.getFilenameFromTTFPath({ name: "Font Awesome 6.5", buffer: FONT }, "woff2"), "Font Awesome 6.5-subset.woff2" );
		assert.equal( subset.getFilenameFromTTFPath( "fonts/Lato.otf" ), "Lato-subset.otf" );
		assert.equal( subset.getFilenameFromTTFPath( "fonts/Lato.woff2" ), "Lato-subset.ttf" );
	});

	it( "setFontFiles aliases setInput", function() {
		let subset = new Subsetter();
		subset.setFontFiles([ "a.ttf" ]);
		assert.deepEqual( subset.getPaths(), [ "a.ttf" ] );
	});

	it( "setInput rejects other entries", function() {
		for( let entry of [ FONT, { name: "a.ttf" }, { buffer: FONT } ] ) {
			assert.throws( () => new Subsetter().setInput([ entry ]), /file paths or \{ name, buffer \}/ );
		}
	});

	it( "setFontFilesGlob aliases setInputFilesGlob", function() {
		let subset = new Subsetter();
		subset.setFontFilesGlob( "test/fonts/lato/*.ttf" );
		assert.equal( subset.getPaths().length, 3 );
	});

	it( "setInputFilesGlob warns when nothing matches", function( t ) {
		let log = t.mock.method( console, "log", () => {} );
		new Subsetter().setInputFilesGlob( "test/fonts/missing-*.ttf" );
		assert.match( log.mock.calls[0].arguments[0], /--subset=test\/fonts\/missing-\*\.ttf matched no font files/ );
	});

	it( "subsetWithHarfBuzz keeps variable font axes", function() {
		let font = fs.readFileSync( "test/fonts/fredoka/Fredoka-Variable.ttf" );
		let subset = subsetWithHarfBuzz( font, "U+20-7E" );
		let tables = getTables( subset );

		assert.deepEqual( getAxes( subset ), [["wght", 300, 300, 700], ["wdth", 75, 100, 125]] );
		for( let tag of ["gvar", "HVAR", "STAT"] ) {
			assert.ok( tables[tag], `missing ${tag}` );
		}
		assert.ok( subset.length < font.length );
	});

	it( "subsetFont keeps only --axes", function() {
		let subset = new Subsetter();
		subset.setEngine( "harfbuzz" );
		subset.setAxes( "wght" );

		let full = subsetWithHarfBuzz( fs.readFileSync( "test/fonts/fredoka/Fredoka-Variable.ttf" ), "U+20-7E" );
		let limited = subset.subsetFont( "test/fonts/fredoka/Fredoka-Variable.ttf", "U+20-7E" );
		assert.deepEqual( getAxes( limited ), [["wght", 300, 300, 700]] );
		assert.ok( limited.length < full.length );
	});

	it( "a bare --axes keeps all axes", function() {
		let subset = new Subsetter();
		subset.setAxes( true );
		assert.equal( subset.getAxes(), undefined );
	});

	it( "toBuffer returns what write would create", function() {
		let dir = fs.mkdtempSync( path.join( os.tmpdir(), "glyphhanger-test-" ) );
		let subset = new Subsetter();
		subset.setEngine( "harfbuzz" );
		subset.setFormats( "ttf,woff2" );
		subset.setOutputDirectory( dir );
		subset.setInput([ "test/fonts/sourcesanspro-regular.ttf", { name: "Lato", buffer: fs.readFileSync( "test/fonts/lato/LatoLatin-Regular.ttf" ) } ]);

		let results = subset.toBuffer( "U+41-43" );
		assert.deepEqual( results.map( ({ name, format, filename }) => [name, format, filename] ), [
			["test/fonts/sourcesanspro-regular.ttf", "ttf", "sourcesanspro-regular-subset.ttf"],
			["test/fonts/sourcesanspro-regular.ttf", "woff2", "sourcesanspro-regular-subset.woff2"],
			["Lato", "ttf", "Lato-subset.ttf"],
			["Lato", "woff2", "Lato-subset.woff2"],
		]);
		assert.equal( results[1].buffer.toString( "latin1", 0, 4 ), "wOF2" );
		assert.deepEqual( fs.readdirSync( dir ), [] );

		subset.subsetAll( "U+41-43" );
		for( let { filename, buffer } of results ) {
			assert.deepEqual( fs.readFileSync( path.join( dir, filename ) ), buffer );
		}
		fs.rmSync( dir, { recursive: true } );
	});

	it( "subsetFont with --axes=none removes all axes", function() {
		let subset = new Subsetter();
		subset.setEngine( "harfbuzz" );
		subset.setAxes( "none" );
		let tables = getTables( subset.subsetFont( "test/fonts/fredoka/Fredoka-Variable.ttf", "U+20-7E" ) );
		assert.ok( !tables.fvar && !tables.gvar );
	});

	it( "setAxes validates tags", function() {
		let subset = new Subsetter();
		subset.setAxes( "wght, wdth" );
		assert.deepEqual( subset.getAxes(), ["wght", "wdth"] );

		for( let value of ["weight", "wdth:100", "wd"] ) {
			assert.throws( () => new Subsetter().setAxes( value ), /Invalid --axes tag/, value );
		}
	});
});

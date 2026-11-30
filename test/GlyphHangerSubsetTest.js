import { describe, it } from "vitest";
import assert from "node:assert";
import fs from "node:fs";
import zlib from "node:zlib";
import GlyphHangerSubset from "../src/GlyphHangerSubset.js";
import { subsetWithHarfBuzz } from "../src/HarfBuzzSubset.js";

const FONT = fs.readFileSync("test/fonts/sourcesanspro-regular.ttf");

describe( "GlyphHangerSubset", function() {
	it( "getFilenameFromTTFPath", function() {
		var subset = new GlyphHangerSubset();
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf"), "roboto-subset.ttf" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf", "woff"), "roboto-subset.woff" );
		assert.equal( subset.getFilenameFromTTFPath("roboto.ttf", "woff2"), "roboto-subset.woff2" );
	});

	it( "getFilenames (no formats set)", function() {
		var subset = new GlyphHangerSubset();
		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff2"] );
	});

	it( "getFilenames (woff, woff2)", function() {
		var subset = new GlyphHangerSubset();
		subset.setFormats( "woff,woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff", "roboto-subset.woff2"] );
	});

	it( "getFilenames (all)", function() {
		var subset = new GlyphHangerSubset();
		subset.setFormats( "ttf,woff,woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.ttf", "roboto-subset.woff", "roboto-subset.woff2"] );
	});

	it( "getFilenames (just woff)", function() {
		var subset = new GlyphHangerSubset();
		subset.setFormats( "woff" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff"] );
	});

	it( "getFilenames (just woff2)", function() {
		var subset = new GlyphHangerSubset();
		subset.setFormats( "woff2" );

		assert.deepEqual( subset.getFilenames("roboto.ttf"), ["roboto-subset.woff2"] );
	});

	it( "subsetWithHarfBuzz (ttf)", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		assert.equal( ttf.readUInt32BE(0), 0x00010000 );
		assert.ok( ttf.length < FONT.length );
	});

	it( "subsetWithHarfBuzz (woff)", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		let woff = subsetWithHarfBuzz( FONT, "U+41-43", "woff" );
		assert.equal( woff.toString("latin1", 0, 4), "wOFF" );
		assert.equal( woff.readUInt32BE(8), woff.length );
		assert.equal( woff.readUInt16BE(12), ttf.readUInt16BE(4) );
	});

	it( "subsetWithHarfBuzz (woff2)", function() {
		let ttf = subsetWithHarfBuzz( FONT, "U+41-43" );
		let woff2 = subsetWithHarfBuzz( FONT, "U+41-43", "woff2" );
		assert.equal( woff2.toString("latin1", 0, 4), "wOF2" );
		assert.equal( woff2.readUInt32BE(8), woff2.length );

		let numTables = ttf.readUInt16BE(4);
		assert.equal( woff2.readUInt16BE(12), numTables );

		// Skip each directory entry (flags, arbitrary tag, UIntBase128 length) to find the brotli stream.
		let offset = 48;
		let tableLengths = 0;
		for( let j = 0; j < numTables; j++ ) {
			offset += 5;
			let length = 0;
			let byte;
			do {
				byte = woff2[offset++];
				length = length * 128 + (byte & 0x7F);
			} while( byte & 0x80 );
			tableLengths += length;
		}

		let decompressed = zlib.brotliDecompressSync( woff2.subarray(offset, offset + woff2.readUInt32BE(20)) );
		assert.equal( decompressed.length, tableLengths );
		assert.ok( decompressed.includes( ttf.subarray(ttf.readUInt32BE(12 + 8), ttf.readUInt32BE(12 + 8) + ttf.readUInt32BE(12 + 12)) ) );
	});
});

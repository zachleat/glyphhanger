import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import wawoff2 from "wawoff2";
import { subsetWithHarfBuzz } from "../src/HarfBuzzSubset.js";
import { fromWoff2, toWoff2 } from "../src/webfont/WebFontWrapper.js";

// Checks our WOFF2 encoder and decoder against Google’s reference implementation (compiled to WebAssembly).
const FONTS = [
	"test/fonts/sourcesanspro-regular.ttf",
	"test/fonts/lato/LatoLatin-Regular.ttf",
	"test/fonts/lato/LatoLatin-Italic.ttf",
	"test/fonts/fredoka/Fredoka-Variable.ttf",
];

function getTables( sfnt ) {
	let tables = {};
	for( let j = 0; j < sfnt.readUInt16BE(4); j++ ) {
		let record = 12 + j * 16;
		let offset = sfnt.readUInt32BE(record + 8);
		tables[sfnt.toString("latin1", record, record + 4)] = sfnt.subarray(offset, offset + sfnt.readUInt32BE(record + 12));
	}
	return tables;
}

// glyf/loca byte encodings vary between decoders and head’s checksum is recalculated, so compare glyph geometry by normalizing glyf through our own round trip.
function assertSameFont( actual, expected ) {
	let { glyf, loca, head, ...actualTables } = getTables( actual );
	let { glyf: _glyf, loca: _loca, head: _head, ...expectedTables } = getTables( expected );
	assert.deepEqual( actualTables, expectedTables );
	assert.deepEqual( getTables( fromWoff2( toWoff2( actual ) ) ).glyf, getTables( fromWoff2( toWoff2( expected ) ) ).glyf );
}

describe( "WOFF2 against the reference implementation", function() {
	for( let fontPath of FONTS ) {
		for( let unicodes of ["U+20-7E", "U+0-10FFFF"] ) {
			let font = subsetWithHarfBuzz( fs.readFileSync( fontPath ), unicodes );

			it( `reference decoder reads toWoff2 output (${fontPath}, ${unicodes})`, async function() {
				let decoded = Buffer.from( await wawoff2.decompress( toWoff2( font ) ) );
				assertSameFont( decoded, font );
			});

			it( `fromWoff2 reads reference encoder output (${fontPath}, ${unicodes})`, async function() {
				let encoded = Buffer.from( await wawoff2.compress( font ) );
				assertSameFont( fromWoff2( encoded ), font );
			});
		}
	}
});

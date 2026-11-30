import { describe, it } from "vitest";
import assert from "node:assert";
import GlyphHangerFontFace from "../src/GlyphHangerFontFace.js";
import GlyphHangerSubset from "../src/GlyphHangerSubset.js";

function getFontFace( fontPath ) {
	let fontface = new GlyphHangerFontFace();
	fontface.setSubset( new GlyphHangerSubset() );
	return fontface.toString( fontPath );
}

describe( "GlyphHangerFontFace", function() {
	it( "adds font-weight and font-stretch ranges for variable fonts", function() {
		let css = getFontFace( "test/fonts/fredoka/Fredoka-Variable.ttf" );
		assert.ok( css.includes( "  font-weight: 300 700;" ) );
		assert.ok( css.includes( "  font-stretch: 75% 125%;" ) );
	});

	it( "omits ranges for static fonts", function() {
		let css = getFontFace( "test/fonts/lato/LatoLatin-Regular.ttf" );
		assert.ok( !css.includes( "font-weight" ) );
		assert.ok( !css.includes( "font-stretch" ) );
	});

	it( "uses src URLs relative to the CSS file", function() {
		let css = getFontFace( "test/fonts/lato/LatoLatin-Regular.ttf" );
		assert.ok( css.includes( `  src: url(LatoLatin-Regular-subset.woff2) format("woff2");` ) );
	});
});

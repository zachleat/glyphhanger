import { describe, it } from "node:test";
import fs from "node:fs";
import assert from "node:assert";
import { FontFaceCss } from "../src/FontFaceCss.js";
import { Subsetter } from "../src/Subsetter.js";

function getFontFace( fontPath, axes ) {
	let subset = new Subsetter();
	subset.setAxes( axes );
	let fontface = new FontFaceCss();
	fontface.setSubset( subset );
	return fontface.toString( fontPath );
}

describe( "FontFaceCss", function() {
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

	it( "only includes ranges for --axes", function() {
		let css = getFontFace( "test/fonts/fredoka/Fredoka-Variable.ttf", "wght" );
		assert.ok( css.includes( "  font-weight: 300 700;" ) );
		assert.ok( !css.includes( "font-stretch" ) );
	});

	it( "reads { name, buffer } entries", function() {
		let css = getFontFace({ name: "Fredoka.ttf", buffer: fs.readFileSync( "test/fonts/fredoka/Fredoka-Variable.ttf" ) });
		assert.ok( css.includes( `  src: url(Fredoka-subset.woff2) format("woff2");` ) );
		assert.ok( css.includes( "  font-weight: 300 700;" ) );
	});
});

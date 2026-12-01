import { describe, it } from "node:test";
import assert from "node:assert";
import { GlyphHanger } from "../src/GlyphHanger.js";

describe( "Integration test (using JSDOM)", function() {

	it( "should have 4 distinct glyphs", function() {

		var gh = new GlyphHanger();
		gh.setEnvironmentJSDOM();
		return gh.fetchUrls(["test/test.html"]).then(function(result) {
			assert.equal( gh.getUnicodeRange(), "U+20,U+61-63" );

		});
	});

	it( "should work with text-transform: uppercase", function() {

		var gh = new GlyphHanger();
		gh.setEnvironmentJSDOM();
		return gh.fetchUrls(["test/uppercase.html"]).then(function(result) {
			// abc ^word => abcWORD => DORWabc
			assert.equal( gh.getUniversalSet().toString(), "DORWabc" );

		});
	});

	it( "should work with text-transform: capitalize", function() {

		var gh = new GlyphHanger();
		gh.setEnvironmentJSDOM();
		return gh.fetchUrls(["test/capitalize.html"]).then(function(result) {
			// abc ^word => abcWORDword => DORWabcdorw
			assert.equal( gh.getUniversalSet().toString(), "DORWabcdorw" );

		});
	});

	it( "should work with font-variant: small-caps", function() {

		var gh = new GlyphHanger();
		gh.setEnvironmentJSDOM();
		return gh.fetchUrls(["test/small-caps.html"]).then(function(result) {
			// abc ^d e => abcDe => Dabcde
			assert.equal( gh.getUniversalSet().toString(), "Dabcde" );

		});
	});

	it( "should work with onload and DOMContentLoaded content", function() {

		var gh = new GlyphHanger();
		gh.setEnvironmentJSDOM();
		return gh.fetchUrls(["test/test-onload-content.html"]).then(function(result) {
			// abc ^word => abcWORDword => DORWabcdorw
			assert.equal( gh.getUniversalSet().toString(), "abcdefghi" );

		});
	});
});

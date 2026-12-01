import { describe, it } from "node:test";
import assert from "node:assert";
import { GlyphHanger } from "../src/GlyphHanger.js";

// Puppeteer can’t launch Chrome on GitHub Actions.
const itPuppeteer = process.env.CI ? it.skip : it;

describe( "Integration test (using Puppeteer)", function() {

	itPuppeteer( "should have 4 distinct glyphs", function() {

		var gh = new GlyphHanger();
		return gh.fetchUrls(["test/test.html"]).then(function(result) {
			assert.equal( gh.getUnicodeRange(), "U+20,U+61-63" );

		});
	});

	itPuppeteer( "should work with text-transform: uppercase", function() {

		var gh = new GlyphHanger();
		return gh.fetchUrls(["test/uppercase.html"]).then(function(result) {
			// abc ^word => abcWORD => DORWabc
			assert.equal( gh.getUniversalSet().toString(), "DORWabc" );

		});
	});

	itPuppeteer( "should work with text-transform: capitalize", function() {

		var gh = new GlyphHanger();
		return gh.fetchUrls(["test/capitalize.html"]).then(function(result) {
			// abc ^word => abcWORDword => DORWabcdorw
			assert.equal( gh.getUniversalSet().toString(), "DORWabcdorw" );

		});
	});

	itPuppeteer( "should work with font-variant: small-caps", function() {

		var gh = new GlyphHanger();
		return gh.fetchUrls(["test/small-caps.html"]).then(function(result) {
			// abc ^d e => abcDe => Dabcde
			assert.equal( gh.getUniversalSet().toString(), "Dabcde" );

		});
	});

	itPuppeteer( "should work with onload and DOMContentLoaded content", function() {

		var gh = new GlyphHanger();
		return gh.fetchUrls(["test/test-onload-content.html"]).then(function(result) {
			// abc ^word => abcWORDword => DORWabcdorw
			assert.equal( gh.getUniversalSet().toString(), "abcdefghi" );

		});
	});
});

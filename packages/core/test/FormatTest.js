import { describe, it } from "node:test";
import assert from "node:assert";
import { Format } from "../src/Format.js";

describe( "Format", function() {
	it( "hasFormat just ttf", function() {
		var format = new Format("ttf");
		assert.equal( format.hasFormat("ttf"), true );
		assert.equal( format.hasFormat("woff"), false );
		assert.equal( format.hasFormat("woff2"), false );
		assert.equal( format.hasFormat("unknown"), false );
	});

	it( "hasFormat just woff", function() {
		var format = new Format("woff");
		assert.equal( format.hasFormat("ttf"), false );
		assert.equal( format.hasFormat("woff"), true );
		assert.equal( format.hasFormat("woff2"), false );
		assert.equal( format.hasFormat("unknown"), false );
	});

	it( "hasFormat just woff2", function() {
		var format = new Format("woff2");
		assert.equal( format.hasFormat("ttf"), false );
		assert.equal( format.hasFormat("woff"), false );
		assert.equal( format.hasFormat("woff2"), true );
		assert.equal( format.hasFormat("unknown"), false );
	});

	it( "hasFormat just ttf,woff2", function() {
		var format = new Format("ttf,woff2");
		assert.equal( format.hasFormat("ttf"), true );
		assert.equal( format.hasFormat("woff"), false );
		assert.equal( format.hasFormat("woff2"), true );
		assert.equal( format.hasFormat("unknown"), false );
	});
});
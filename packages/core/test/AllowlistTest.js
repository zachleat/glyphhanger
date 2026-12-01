import { describe, it } from "node:test";
import assert from "node:assert";
import { Allowlist } from "../src/Allowlist.js";
import CharacterSet from "characterset";

describe( "Allowlist", function() {
	describe( "constructor", function() {
		it( "made a simple allowlist from string", function() {
			let wl = new Allowlist("abc");
			assert.equal( wl.getAllowlist(), "abc" );
			assert.equal( wl.isEmpty(), false );
			assert.equal( wl.getCharacterSet() instanceof CharacterSet, true );
		});

		it( "made a simple allowlist from empty string", function() {
			let wl = new Allowlist("");
			assert.equal( wl.getAllowlist(), "" );
			assert.equal( wl.isEmpty(), true );
		});

		it( "made a simple allowlist from unicode range", function() {
			let wl = new Allowlist("U+61-63");
			assert.equal( wl.getAllowlist(), "abc" );
			assert.equal( wl.isEmpty(), false );
		});

		it( "made a simple allowlist from string with US_ASCII", function() {
			let wl = new Allowlist("abc", {
				US_ASCII: true
			});
			assert.equal( wl.getAllowlistAsUnicodes(), "U+20-7E" );
			assert.equal( wl.isEmpty(), false );
		});

		it( "made a simple allowlist from empty string with US_ASCII", function() {
			let wl = new Allowlist("", {
				US_ASCII: true
			});
			assert.equal( wl.getAllowlistAsUnicodes(), "U+20-7E" );
			assert.equal( wl.isEmpty(), false );
		});

		it( "made a simple allowlist from unicode range with US_ASCII", function() {
			let wl = new Allowlist("U+61-63", {
				US_ASCII: true
			});
			assert.equal( wl.getAllowlistAsUnicodes(), "U+20-7E" );
			assert.equal( wl.isEmpty(), false );
		});

		it( "doesn’t barf when you don’t pass in a allowlist", function() {
			let wl = new Allowlist("");
			assert.equal( wl.getAllowlistAsUnicodes(), "" );
			assert.equal( wl.isEmpty(), true );
		});

		it( "doesn’t barf when you pass in true (allowlist enabled but empty)", function() {
			let wl = new Allowlist(true);
			assert.equal( wl.getAllowlistAsUnicodes(), "" );
			assert.equal( wl.isEmpty(), true );
		});

		it( "using LATIN", function() {
			let wl = new Allowlist("", {
				LATIN: true
			});

			assert.equal( wl.isEmpty(), false );
		});
	});

	describe( "unicodeCodePointsRegex", function() {
		it( "Matched a single code point", function() {
			assert.ok( "U+20".match( Allowlist.unicodeCodePointsRegex ) );
		});

		it( "Matched a range", function() {
			assert.ok( "U+20-32".match( Allowlist.unicodeCodePointsRegex ) );
		});

		it( "Mixed range", function() {
			assert.ok( "U+20-7E,U+A0-FF,U+131".match( Allowlist.unicodeCodePointsRegex ) );
		});

		it( "Mixed range with spaces", function() {
			assert.ok( "U+20-7E, U+A0-FF, U+131".match( Allowlist.unicodeCodePointsRegex ) );
		});

		it( "Lower case mixed range with spaces", function() {
			assert.ok( "u+20-7e, u+a0-ff, u+131".match( Allowlist.unicodeCodePointsRegex ) );
		});
	});

	it( "keeps the pre-7.1 Whitelist names", async function() {
		let { Whitelist } = await import("../src/Whitelist.js");
		let allowlist = new Whitelist( "ABC" );
		assert.equal( allowlist.getWhitelist(), "ABC" );
		assert.equal( allowlist.getWhitelistAsUnicodes(), "U+41-43" );
	});
});

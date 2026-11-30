import { describe, it } from "vitest";
import assert from "node:assert";
import path from "node:path";
import childProcess from "node:child_process";
import fs from "node:fs";

// TODO glyphhanger --subset=*.ttf																(file format conversion)
// DONE glyphhanger --subset=*.ttf --whitelist=ABCD								(reduce to whitelist characters)
// TODO glyphhanger --subset=*.ttf --US_ASCII											(reduce to US_ASCII characters)
// TODO glyphhanger --subset=*.ttf --US_ASCII --whitelist=ABCD		(reduce to US_ASCII union with whitelist)

describe( "CLI (subset)", function() {
	// due to some unknown permission issue, this test fails on travis
	it.skipIf( process.env.TRAVIS )( "--subset --whitelist", function () {
		var fontPath = "test/fonts/sourcesanspro-regular.ttf";

		let output = childProcess.execSync(`node cmd.js --whitelist=ABC --subset=${fontPath} --formats=ttf`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		var subsetPath = fontPath.split( ".ttf" ).join( "-subset.ttf" );

		assert.ok( fs.existsSync( subsetPath ) );
		fs.unlinkSync( subsetPath );
	});

	// due to some unknown permission issue, this test fails on travis
	it.skipIf( process.env.TRAVIS )( "--subset --whitelist --css", function () {
		var fontPath = "test/fonts/sourcesanspro-regular.ttf";

		let output = childProcess.execSync(`node cmd.js --whitelist=ABC --subset=${fontPath} --formats=ttf --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		var subsetPath = fontPath.split( ".ttf" ).join( "-subset.ttf" );
		assert.ok( fs.existsSync( subsetPath ) );
		fs.unlinkSync( subsetPath );

		var cssPath = fontPath.split( ".ttf" ).join( ".css" );
		assert.ok( fs.existsSync( cssPath ) );
		fs.unlinkSync( cssPath );
	});

	it( "--subset --whitelist --engine=harfbuzz", function () {
		var fontPath = "test/fonts/sourcesanspro-regular.ttf";

		childProcess.execSync(`node cmd.js --whitelist=ABC --subset=${fontPath} --formats=ttf,woff,woff2 --engine=harfbuzz`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		for( let ext of ["ttf", "woff", "woff2"] ) {
			var subsetPath = fontPath.split( ".ttf" ).join( `-subset.${ext}` );
			assert.ok( fs.existsSync( subsetPath ) );
			fs.unlinkSync( subsetPath );
		}
	});
});

import { describe, it } from "node:test";
import assert from "node:assert";
import path from "node:path";
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";

// TODO glyphhanger --subset=*.ttf																(file format conversion)
// DONE glyphhanger --subset=*.ttf --allowlist=ABCD								(reduce to allowlist characters)
// TODO glyphhanger --subset=*.ttf --US_ASCII											(reduce to US_ASCII characters)
// TODO glyphhanger --subset=*.ttf --US_ASCII --allowlist=ABCD		(reduce to US_ASCII union with allowlist)

describe( "CLI (subset)", function() {
	it( "--subset --allowlist", function () {
		var fontPath = "../core/test/fonts/sourcesanspro-regular.ttf";

		let output = childProcess.execSync(`node cmd.js --allowlist=ABC --subset=${fontPath} --formats=ttf`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		var subsetPath = fontPath.split( ".ttf" ).join( "-subset.ttf" );

		assert.ok( fs.existsSync( subsetPath ) );
		fs.unlinkSync( subsetPath );
	});

	it( "--subset --allowlist --css", function () {
		var fontPath = "../core/test/fonts/sourcesanspro-regular.ttf";

		let output = childProcess.execSync(`node cmd.js --allowlist=ABC --subset=${fontPath} --formats=ttf --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		var subsetPath = fontPath.split( ".ttf" ).join( "-subset.ttf" );
		assert.ok( fs.existsSync( subsetPath ) );
		fs.unlinkSync( subsetPath );

		var cssPath = fontPath.split( ".ttf" ).join( ".css" );
		assert.ok( fs.existsSync( cssPath ) );
		fs.unlinkSync( cssPath );
	});

	it( "--subset --allowlist --engine=harfbuzz", function () {
		var fontPath = "../core/test/fonts/sourcesanspro-regular.ttf";

		childProcess.execSync(`node cmd.js --allowlist=ABC --subset=${fontPath} --formats=ttf,woff,woff2 --engine=harfbuzz`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		for( let ext of ["ttf", "woff", "woff2"] ) {
			var subsetPath = fontPath.split( ".ttf" ).join( `-subset.${ext}` );
			assert.ok( fs.existsSync( subsetPath ) );
			fs.unlinkSync( subsetPath );
		}
	});

	it( "--subset with WOFF2 input --engine=harfbuzz", async function () {
		let { toWoff2 } = await import("glyphhanger-core/src/webfont/WebFontWrapper.js");
		let dir = fs.mkdtempSync(path.join(os.tmpdir(), "glyphhanger-test-"));
		let fontPath = path.join(dir, "font.woff2");
		fs.writeFileSync(fontPath, toWoff2(fs.readFileSync("../core/test/fonts/sourcesanspro-regular.ttf")));

		childProcess.execSync(`node cmd.js --allowlist=ABC --subset=${fontPath} --formats=ttf --engine=harfbuzz`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( fs.existsSync( path.join(dir, "font-subset.ttf") ) );
		fs.rmSync(dir, { recursive: true });
	});

	// Uses pyftsubset when installed, otherwise HarfBuzz.
	it( "--subset variable font keeps axes", async function () {
		let { fromWoff2 } = await import("glyphhanger-core/src/webfont/WebFontWrapper.js");
		let dir = fs.mkdtempSync(path.join(os.tmpdir(), "glyphhanger-test-"));

		childProcess.execSync(`node cmd.js --US_ASCII --subset=../core/test/fonts/fredoka/Fredoka-Variable.ttf --formats=woff2 --output=${dir}`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		let sfnt = fromWoff2(fs.readFileSync(path.join(dir, "Fredoka-Variable-subset.woff2")));
		let tags = Array.from({ length: sfnt.readUInt16BE(4) }, (_, j) => sfnt.toString("latin1", 12 + j * 16, 16 + j * 16));
		for( let tag of ["fvar", "gvar", "HVAR", "STAT"] ) {
			assert.ok( tags.includes(tag), `missing ${tag}` );
		}
		fs.rmSync(dir, { recursive: true });
	});

	it( "--subset --css --output to a new directory", function () {
		let dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "glyphhanger-test-")), "dist");

		childProcess.execSync(`node cmd.js --allowlist=ABC --subset=../core/test/fonts/lato/LatoLatin-Regular.ttf --formats=woff2 --css --engine=harfbuzz --output=${dir}`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( fs.existsSync( path.join(dir, "LatoLatin-Regular-subset.woff2") ) );
		assert.ok( fs.readFileSync( path.join(dir, "LatoLatin-Regular.css"), "utf8" ).includes( `src: url(LatoLatin-Regular-subset.woff2) format("woff2");` ) );
		fs.rmSync(path.dirname(dir), { recursive: true });
	});

	it( "--axes with an invalid value exits with an error", function () {
		let result = childProcess.spawnSync("node", ["cmd.js", "--allowlist=A", "--subset=../core/test/fonts/lato/LatoLatin-Regular.ttf", "--axes=width"], {
			cwd: path.resolve(import.meta.dirname, ".."),
			encoding: "utf8",
		});

		assert.equal( result.status, 1 );
		assert.ok( result.stdout.includes( "Invalid --axes tag: width" ) );
	});

	it( "--axes logs removed axes", function () {
		let dir = fs.mkdtempSync(path.join(os.tmpdir(), "glyphhanger-test-"));
		let output = childProcess.execSync(`node cmd.js --allowlist=ABC --subset=../core/test/fonts/fredoka/Fredoka-Variable.ttf --formats=woff2 --axes=wght --engine=harfbuzz --output=${dir}`, {
			cwd: path.resolve(import.meta.dirname, ".."),
			encoding: "utf8",
		});

		assert.ok( output.includes( "Removing variable font axes from ../core/test/fonts/fredoka/Fredoka-Variable.ttf: wdth" ) );
		fs.rmSync(dir, { recursive: true });
	});
});

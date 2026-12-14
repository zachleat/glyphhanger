import { describe, it } from "node:test";
import assert from "node:assert";
import path from "node:path";
import { promisify } from "node:util";
import childProcess from "node:child_process";
import pkg from "../package.json" with { type: "json" };

const exec = promisify( childProcess.exec );

// Puppeteer can’t launch Chrome on GitHub Actions.
const itPuppeteer = process.env.CI ? it.skip : it;

describe( "CLI (version, help)", { concurrency: 5 }, function() {
	it( "outputs version", async function () {
		let { stdout: output } = await exec(`node cmd.js --version`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), pkg.version );
	});

	it( "outputs help with --help", async function () {
		let { stdout: output } = await exec(`node cmd.js --help`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf("usage: glyphhanger") > -1 );
	});

	it( "outputs help (no arguments)", async function () {
		let { stdout: output } = await exec(`node cmd.js`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf("usage: glyphhanger") > -1 );
	});
});

describe( "CLI (urls)", { concurrency: 5 }, function() {
	itPuppeteer( "can use a single url", async function () {

		let { stdout: output } = await exec(`node cmd.js test/multiple/one.html`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+61-63" );
	});

	itPuppeteer( "can use multiple urls", async function () {
		let { stdout: output } = await exec(`node cmd.js test/multiple/one.html test/multiple/two.html`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+61-66" );
	});

	itPuppeteer( "can use spider", { timeout: 30000 }, async function () {
		let { stdout: output } = await exec(`node cmd.js test/urls/root.html --spider`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+41-47" );
	});

	itPuppeteer( "can use spider with limit", { timeout: 30000 }, async function () {
		let { stdout: output } = await exec(`node cmd.js test/urls/root.html --spider-limit=2`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+41-44" );
	});

	itPuppeteer( "works with emoji (on a local html file)", async function () {

		let { stdout: output } = await exec(`node cmd.js test/test-emoji.html`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.deepEqual( output.toString().trim(), "U+31-34,U+41-44,U+1F4A9");
	});

	itPuppeteer( "works with emoji (on a local txt file)", async function () {

		let { stdout: output } = await exec(`node cmd.js test/test-emoji.txt`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.deepEqual( output.toString().trim(), "U+31-34,U+41-44,U+1F4A9");
	});

	itPuppeteer( "outputs json per font-family (with --json)", async function () {

		let { stdout: output } = await exec(`node cmd.js test/json/families.html --json`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		let json = JSON.parse(output.toString().trim());
		assert.deepEqual( json, {
			"*": "U+61-69",
			"Times": "U+61-63",
			"monospace": "U+64-66",
			"A Web Font": "U+67-69"
		});
	});

	itPuppeteer( "outputs json per font-family (with empty --family)", async function () {

		let { stdout: output } = await exec(`node cmd.js test/json/families.html --family`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		let json = JSON.parse(output.toString().trim());
		assert.deepEqual( json, {
			"*": "U+61-69",
			"Times": "U+61-63",
			"monospace": "U+64-66",
			"A Web Font": "U+67-69"
		});
	});

	itPuppeteer( "outputs results for a single font-family", async function () {

		let { stdout: output } = await exec(`node cmd.js test/json/families.html --family='A Web Font'`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.deepEqual( output.toString().trim(), "U+67-69" );
	});

	itPuppeteer( "outputs results for two font-families", async function () {

		let { stdout: output } = await exec(`node cmd.js test/json/families.html --family='A Web Font, monospace'`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.deepEqual( output.toString().trim(), "U+64-69" );
	});
});

describe( "CLI (allowlist)", { concurrency: 5 }, function() {
	it( "--allowlist without other arguments (outputs range)", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist=ABCD`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+41-44" );
	});

	it( "--whitelist alias", async function () {
		let { stdout: output } = await exec(`node cmd.js --whitelist ABCD`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+41-44" );
	});

	it( "--allowlist --string (outputs string)", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist=ABCD --string`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "ABCD" );
	});

	it( "--US_ASCII (outputs code points)", async function () {
		let { stdout: output } = await exec(`node cmd.js --US_ASCII`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+20-7E" );
	});

	it( "--allowlist --US_ASCII (outputs code points)", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist=ABCD --US_ASCII`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+20-7E" );
	});

	it( "--allowlist='Unicode Range' --US_ASCII (outputs code points)", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist="U+09" --US_ASCII`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+9,U+20-7E" );
	});
});

describe( "CLI (css)", { concurrency: 5 }, function() {
	it( "--css --allowlist='Unicode Range'", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist="U+09" --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf(`@font-face {
  unicode-range: U+9;
}`) > - 1);
	});

	it( "--css --allowlist='String'", async function () {
		let { stdout: output } = await exec(`node cmd.js --allowlist="abcd" --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf(`@font-face {
  unicode-range: U+61-64;
}`) > - 1);
	});

	itPuppeteer( "single url --css", async function () {

		let { stdout: output } = await exec(`node cmd.js test/multiple/one.html --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf(`@font-face {
  unicode-range: U+61-63;
}`) > - 1);
	});

	itPuppeteer( "two font-families --css", async function () {

		let { stdout: output } = await exec(`node cmd.js test/json/families.html --family='A Web Font, monospace' --css`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.ok( output.toString().indexOf(`@font-face {
  font-family: A Web Font;
  unicode-range: U+64-69;
}`) > - 1);
	});

	itPuppeteer( "only returns visible text --onlyVisible", async function () {

		let { stdout: output } = await exec(`node cmd.js test/test-onlyVisible.html --onlyVisible`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+31-34" );
	});

	itPuppeteer( "only returns text from elements matching --cssSelector", async function () {

		let { stdout: output } = await exec(`node cmd.js test/test-cssSelector.html --cssSelector="pre"`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+20,U+61,U+63,U+65,U+67-69,U+6D-70,U+73,U+74" );
	});

	itPuppeteer( "--onlyVisible overrides --cssSelector", async function () {

		let { stdout: output } = await exec(`node cmd.js test/test-cssSelectorVisible.html --cssSelector="pre" --onlyVisible`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "U+20,U+61,U+63,U+65,U+67-69,U+6D-70,U+73,U+74" );
	});

	it( "System input and --jsdom", async function () {
		let { stdout: output } = await exec(`echo "<b>ih</b>" | node cmd.js --jsdom --string`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "hi" );
	});

	it( "System input and --jsdom (not HTML, gets transformed to HTML for JSDOM)", async function () {
		let { stdout: output } = await exec(`echo "ih" | node cmd.js --jsdom --string`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		assert.equal( output.toString().trim(), "hi" );
	});
});

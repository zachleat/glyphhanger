import { describe, it } from "node:test";
import assert from "node:assert";
import path from "node:path";
import { promisify } from "node:util";
import childProcess from "node:child_process";

const exec = promisify( childProcess.exec );

// Puppeteer can’t launch Chrome on GitHub Actions.
const itPuppeteer = process.env.CI ? it.skip : it;

describe( "CLI (pseudos)", { concurrency: 5 }, function() {
	itPuppeteer( "works with pseudo elements", async function () {

		let { stdout: output } = await exec(`node cmd.js test/pseudos/test.html --json`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		let json = JSON.parse(output.toString().trim());
		assert.equal( json["My Icon Font"], "U+E6AC" );
		assert.equal( json["My Second Icon Font"], "U+27" );
	});
});
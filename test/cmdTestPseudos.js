import { describe, it } from "vitest";
import assert from "node:assert";
import path from "node:path";
import { promisify } from "node:util";
import childProcess from "node:child_process";

const exec = promisify( childProcess.exec );

// cmd.js reads stdin, so close it the way execSync does.
function run( cmd, options ) {
	let promise = exec( cmd, options );
	promise.child.stdin.end();
	return promise;
}

// Puppeteer can’t launch Chrome on GitHub Actions.
const itPuppeteer = process.env.CI ? it.skip : it;

describe.concurrent( "CLI (pseudos)", function() {
	itPuppeteer( "works with pseudo elements", async function () {

		let { stdout: output } = await run(`node cmd.js test/pseudos/test.html --json`, {
			cwd: path.resolve(import.meta.dirname, "..")
		});

		let json = JSON.parse(output.toString().trim());
		assert.equal( json["My Icon Font"], "U+E6AC" );
		assert.equal( json["My Second Icon Font"], "U+27" );
	});
});
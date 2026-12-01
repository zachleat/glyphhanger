import { describe, it } from "node:test";
import assert from "node:assert";
import { SpiderPig } from "../src/SpiderPig.js";
import { WebServer } from "../src/WebServer.js";

// Puppeteer can’t launch Chrome on GitHub Actions.
const itPuppeteer = process.env.CI ? it.skip : it;

describe( "SpiderPig", function() {
	it( "cleanupHref", function() {
		let sp = new SpiderPig();
		assert.equal( sp.cleanupHref("test.html", "http://localhost/"), "http://localhost/test.html" );
		assert.equal( sp.cleanupHref("test.html#content", "http://localhost/"), "http://localhost/test.html" );
		assert.equal( sp.cleanupHref("http://localhost:8080/test.html#content", "http://localhost:8080/"), "http://localhost:8080/test.html" );
		assert.equal( sp.cleanupHref("http://localhost:8080/files/root.html#content", "http://localhost:8080/"), "http://localhost:8080/files/root.html" );
		assert.equal( sp.cleanupHref("http://localhost:8080/test.html#content"), "http://localhost:8080/test.html" );
		assert.equal( sp.cleanupHref("test.html?b=2&a=1", "http://localhost/"), "http://localhost/test.html?a=1&b=2" );
	});

	it( "isLocalHref", function() {
		let sp = new SpiderPig();
		assert.equal( sp.isLocalHref("test.html", "http://localhost/"), true );
		assert.equal( sp.isLocalHref("test2.html", "http://localhost/"), true );
		assert.equal( sp.isLocalHref("test.html", "http://localhost:8080"), true );
		assert.equal( sp.isLocalHref("test2.html", "http://localhost:8080"), true );
		assert.equal( sp.isLocalHref("http://localhost:8080/test2.html", "http://localhost:8080"), true );
		assert.equal( sp.isLocalHref("http://localhost:8081/test2.html", "http://localhost:8080"), false );
		assert.equal( sp.isLocalHref("http://www.google.com", "http://localhost:8080"), false );
	});

	it( "isValidToAdd", function() {
		let sp = new SpiderPig();
		assert.equal( sp.isValidToAdd("test.html", "http://localhost/"), true );

		sp.addCleanedUrl(sp.cleanupHref("test2.html", "http://localhost/"));
		assert.equal( sp.isValidToAdd("test2.html", "http://localhost/"), false );

		assert.equal( sp.isValidToAdd("#content", "http://localhost/", "http://localhost/"), false );
		assert.equal( sp.isValidToAdd("mailto:test@example.com", "http://localhost/"), false );
		assert.equal( sp.isValidToAdd("javascript:void(0)", "http://localhost/"), false );
	});

	itPuppeteer( "fetchLocalUrls", async function() {
		let server = await WebServer.getStaticServer();
		let sp = new SpiderPig();
		try {
			await sp.start();
			let urls = await sp.fetchLocalUrls(WebServer.getUrl("test/spider-pig/root.html"));
			assert.deepEqual( urls, [
				WebServer.getUrl("test/spider-pig/test.html"),
				WebServer.getUrl("test/spider-pig/test2.html"),
			]);
		} finally {
			await sp.finish();
			WebServer.close(server);
		}
	});
});

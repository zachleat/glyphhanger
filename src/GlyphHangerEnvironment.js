import { styleText } from "node:util";
import path from "node:path";
import fsp from "node:fs/promises";
import { fileURLToPath } from "node:url";
import jsdom from "jsdom";
import puppeteer from "puppeteer";
import { createDebug } from "obug";
import CharacterSet from "characterset";
import WebServer from "./WebServer.js";
import createGlyphHanger from "./glyphhanger-script.js";

const { JSDOM } = jsdom;
const debugNodes = createDebug("glyphhanger:nodes");
const GlyphHanger = createGlyphHanger(CharacterSet);
const windowLoaded = new WeakMap();

async function toModuleDataUrl(filePath) {
	let source = await fsp.readFile(filePath);
	return `data:text/javascript;base64,${source.toString("base64")}`;
}

function addClassName(document, className) {
	if(className) {
		document.documentElement.classList.add(className);
		document.body?.classList.add(className);
	}
}

class JSDOMEnvironment {
	constructor() {
		this.virtualConsole = new jsdom.VirtualConsole();
		this.virtualConsole.forwardTo(console, { jsdomErrors: ["css-parsing", "resource-loading", "unhandled-exception"]});
	}

	requiresWebServer() {
		return false;
	}

	async getPage(url, standardInput) {
		let options = {
			runScripts: "dangerously",
			// do we want to load subresources? leaving off for now
			// resources: "usable",

			// https://github.com/jsdom/jsdom/issues/2304
			url: "http://localhost/",

			virtualConsole: this.virtualConsole,

			// jsdom fires `load` after `readyState` is already "complete", so listen before parsing.
			beforeParse(window) {
				windowLoaded.set(window, new Promise(resolve => window.addEventListener("load", resolve, { once: true })));
			},
		};

		if( standardInput ) {
			if( url ) {
				console.log( styleText("yellow", "A URL argument was passed but it was ignored. Using stdin instead.") );
			}
			if(standardInput.charAt(0) !== "<") {
				standardInput = `<!doctype html><html><title></title><body>${standardInput}</body></html>`;
			}

			return new JSDOM(standardInput, options);
		}

		let isValidUrl = WebServer.isValidUrl(url);
		let method = isValidUrl ? "fromURL" : "fromFile";
		if( isValidUrl ) {
			// see https://github.com/jsdom/jsdom/issues/2304 above
			delete options.url;
		}

		let domPromise = JSDOM[method](url, options);
		return await domPromise;
	}

	async getResults(page, options) {
		let { window } = page;

		// Let `load` handlers add their content first.
		await windowLoaded.get(window);

		addClassName(window.document, options.className);

		let hanger = new GlyphHanger();
		hanger.setEnv(window);
		hanger.init( window.document.body, options );

		return hanger.toJSON();
	}

	async close() {
		// do nothing
	}
}

class PuppeteerEnvironment {
	requiresWebServer() {
		return true;
	}

	async getBrowser() {
		if( !this.browser ) {
			this.browser = await puppeteer.launch();
		}

		return this.browser;
	}

	async getPage(url) {
		let browser = await this.getBrowser();
		let page = await browser.newPage();
		page.setBypassCSP(true);

		try {
			let response = await page.goto(url, {
				waitUntil: ["load", "networkidle0"],
				timeout: this.timeout
			});

			let statusCode = response.status();

			if ( statusCode !== 200 ) {
				console.log(styleText("yellow", `Warning: ${url} had a non 200 HTTP status code: (${statusCode})`));
			}

			page.on("console", function(msg) {
				debugNodes("(headless browser console): %o", msg.text());
			});

			let charactersetUrl = await toModuleDataUrl(fileURLToPath(import.meta.resolve("characterset")));
			let glyphhangerUrl = await toModuleDataUrl(path.resolve(import.meta.dirname, "glyphhanger-script.js"));

			// A string, not a function, so test transforms can't rewrite the browser-side `import()`.
			await page.evaluate(`(async () => {
				let { default: CharacterSet } = await import(${JSON.stringify(charactersetUrl)});
				let { default: createGlyphHanger } = await import(${JSON.stringify(glyphhangerUrl)});
				window.GlyphHanger = createGlyphHanger(CharacterSet);
			})()`);

			return page;
		} catch(e) {
			console.log(styleText("red", `Error with ${url}:`), e);
		}
	}

	async getResults(page, options) {
		// debugNodes("Full document.body.innerHTML:");
		// debugNodes(await page.evaluate( function() {
		// 	return document.body.innerHTML;
		// }));

		return page.evaluate( function(opts) {
			if(opts.className) {
				document.documentElement.classList.add(opts.className);
				document.body?.classList.add(opts.className);
			}

			var hanger = new GlyphHanger();
			hanger.init( document.body, opts );

			return hanger.toJSON();
		}, options);
	}

	async close() {
		let browser = await this.getBrowser();
		return await browser.close();
	}
}

export default class GlyphHangerEnvironment {
	setEnvironment(env) {
		this.envStr = env.toLowerCase();
	}

	get env() {
		if( !this._env ) {
			if(this.envStr === "jsdom") {
				this._env = new JSDOMEnvironment();
			} else {
				this._env = new PuppeteerEnvironment();
			}
		}

		return this._env;
	}

	isJSDOM() {
		return this.envStr === "jsdom";
	}

	setStandardInput(value) {
		this.standardInput = value;
	}

	requiresWebServer() {
		return this.env.requiresWebServer();
	}

	async getPage(url) {
		return this.env.getPage(url, this.standardInput);
	}

	async getResults(page, options) {
		return await this.env.getResults(page, options);
	}

	async close() {
		return await this.env.close();
	}
}

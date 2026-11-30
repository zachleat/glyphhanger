import kleur from "kleur";
import path from "node:path";
import fsp from "node:fs/promises";
import { fileURLToPath } from "node:url";
import jsdom from "jsdom";
import puppeteer from "puppeteer";
import getStdin from "get-stdin";
import { createDebug } from "obug";
import WebServer from "./WebServer.js";

const { JSDOM } = jsdom;
const debugNodes = createDebug("glyphhanger:nodes");
const CHARACTERSET_PATH = fileURLToPath(import.meta.resolve("characterset"));
const GLYPHHANGER_SCRIPT_PATH = path.resolve(import.meta.dirname, "glyphhanger-script.cjs");

class EnvironmentScripts {
	constructor() {
		this.charactersetPath = CHARACTERSET_PATH;
		this.glyphhangerPath = GLYPHHANGER_SCRIPT_PATH;
	}

	async read() {
		this.characterset = await fsp.readFile(this.charactersetPath, "utf8");
		this.glyphhanger = await fsp.readFile(this.glyphhangerPath, "utf8");
	}
}

class JSDOMEnvironment {
	constructor() {
		this.scripts = new EnvironmentScripts();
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
		};

		if( standardInput ) {
			if( url ) {
				console.log( kleur.yellow("A URL argument was passed but it was ignored. Using stdin instead.") );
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
		await this.scripts.read();

		let window = page.window;
		let prom = new Promise((resolve, reject) => {
			window.glyphhangerFinish = function(results) {
				resolve(results);
			};
		});

		let script = window.document.createElement("script");
		let injectionString = `${this.scripts.characterset}
${this.scripts.glyphhanger}
let opts = ${JSON.stringify(options)};
if(opts.className && opts.className !== "undefined") {
	// add to both the documentElement and document.body because why not
	document.documentElement.className += " " + opts.className;

	if( "body" in document ) {
		document.body.className += " " + opts.className;
	}
}

var hanger = new GlyphHanger();
hanger.init( document.body, opts );
window.glyphhangerFinish(hanger.toJSON());
`;
		script.innerHTML = injectionString;
		window.document.body.appendChild(script);

		return prom;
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
				console.log(kleur.yellow(`Warning: ${url} had a non 200 HTTP status code: (${statusCode})`));
			}

			page.on("console", function(msg) {
				debugNodes("(headless browser console): %o", msg.text());
			});

			await page.addScriptTag({
				path: CHARACTERSET_PATH
			});

			await page.addScriptTag({
				path: GLYPHHANGER_SCRIPT_PATH
			});

			return page;
		} catch(e) {
			console.log(kleur.red(`Error with ${url}:`), e);
		}
	}

	async getResults(page, options) {
		// debugNodes("Full document.body.innerHTML:");
		// debugNodes(await page.evaluate( function() {
		// 	return document.body.innerHTML;
		// }));

		return page.evaluate( function(opts) {
			if(opts.className && opts.className !== "undefined") {
				// add to both the documentElement and document.body because why not
				document.documentElement.className += " " + opts.className;

				if( "body" in document ) {
					document.body.className += " " + opts.className;
				}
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

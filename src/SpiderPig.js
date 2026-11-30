import puppeteer from "puppeteer";
import { createDebug } from "obug";

const debug = createDebug("glyphhanger:spiderpig");

export default class SpiderPig {
	constructor() {
		this.duplicates = {};
	}

	cleanupHref(href, origin) {
		let url = new URL(href, origin);
		url.hash = "";
		url.searchParams.sort();
		return url.toString();
	}

	isLocalHref(href, origin) {
		return new URL(href, origin).origin === new URL(origin).origin;
	}

	isValidToAdd(url, origin, fullUrl) {
		url = this.cleanupHref(url, origin);

		if( fullUrl && url === this.cleanupHref(fullUrl) ) {
			return false;
		}

		// Non-http links (mailto:, tel:, javascript:) have an opaque origin, so this also excludes them.
		return !this.duplicates[ url ] && this.isLocalHref(url, origin);
	}

	addCleanedUrl(url) {
		this.duplicates[ url ] = true;
	}

	async start() {
		this.browser = await puppeteer.launch({
			headless: "new",
			args: ['--no-sandbox', '--disable-setuid-sandbox'],
		});
	}

	async getPage(url) {
		if(!this.browser) {
			throw new Error("Missing browser instance. Did you call start?");
		}

		let page = await this.browser.newPage();
		await page.goto(url, {
			waitUntil: ["load", "networkidle0"]
		});

		return page;
	}

	async fetchLocalUrls(url) {
		let urls = [];
		let page = await this.getPage(url);

		const origin = await page.evaluate('document.location.origin');
		const fullUrl = await page.evaluate('document.location.href');
		debug( "Found origin: %o", origin );
		const hrefs = await page.$$eval("a[href]", links => links.map(link => link.getAttribute("href")));
		debug( "Found link hrefs: %o", hrefs );

		for( let href of hrefs ) {
			href = this.cleanupHref(href, fullUrl);
			if( this.isValidToAdd( href, origin, fullUrl ) ) {
				this.addCleanedUrl(href);
				urls.push(href);
			}
		}

		return urls;
	}

	async finish() {
		if(this.browser) {
			await this.browser.close();
		}
	}
}

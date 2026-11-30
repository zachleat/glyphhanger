const WebServer = require("./WebServer");
const SpiderPig = require("@zachleat/spider-pig");
const debug = require("debug")("glyphhanger");
const debugSpiderPig = require("debug")("glyphhanger:spiderpig");

class MultipleSpiderPig {
	constructor() {
		this.limit = 10;
		this.urls = [];
	}

	async getPiggy() {
		if( !this.piggy ) {
			this.piggy = new SpiderPig();
			await this.piggy.start();
		}

		return this.piggy;
	}

	setLimit(newLimit) {
		if(newLimit === true) {
			// keep default 10
		} else if( newLimit ) {
			this.limit = parseInt(newLimit, 10);
		} else if( newLimit === 0 ) {
			// no limit
			this.limit = false;
		}
	}

	async addUrls(urls) {
		this.urls = this.urls.concat(urls);
	}

	async fetchUrls(urls) {
		let piggy = await this.getPiggy();

		try {
			for( let url of urls ) {
				let isLocal = !WebServer.isValidUrl(url);
				if(isLocal) {
					if( !this.staticServer ) {
						debugSpiderPig("Creating static server");
						this.staticServer = await WebServer.getStaticServer();
					}
				}
				url = WebServer.getUrl(url);

				debug("fetching %o", url);
				let found = [url].concat(await piggy.fetchLocalUrls(url));

				// Return local files as paths, since the next static server may use a different port.
				if(isLocal) {
					let origin = new URL(url).origin;
					found = found.map(foundUrl => {
						let u = new URL(foundUrl);
						return u.origin === origin ? decodeURIComponent(u.pathname.slice(1)) + u.search : foundUrl;
					});
				}

				this.addUrls(found);
			}
		} finally {
			debugSpiderPig("Closing static server");
			WebServer.close(this.staticServer);
		}
	}

	getUrlsWithLimit() {
		let urls = this.urls;

		if( this.limit ) {
			urls = this.urls.slice(0, this.limit );
		}

		urls.forEach(function( url, index ) {
			debug( "Found (" + ( index + 1 ) + "): " + url );
		});

		return urls;
	}

	async finish() {
		if( this.piggy ) {
			debugSpiderPig("finishing");
			await this.piggy.finish();
		}
	}
}

module.exports = MultipleSpiderPig;
import http from "node:http";
import serveStatic from "serve-static";
import path from "node:path";
import { createDebug } from "obug";

const debug = createDebug("glyphhanger:webserver");

const SITE_PATH = path.resolve(process.cwd(), ".");
const SERVER_PORT_POOL_SIZE = parseInt(process.env.GLYPHHANGER_PORT_POOL_SIZE, 10) || 10;
const SERVER_PORTS = Array.from({ length: SERVER_PORT_POOL_SIZE }, (_, j) => 8093 + j);

let activePort = SERVER_PORTS[0];

export default class WebServer {
	static isValidUrl(url) {
		try {
			new URL(url);
			return true;
		} catch(e) {
			return false;
		}
	}

	static getUrl(urlStr) {
		let urlObj;
		if( WebServer.isValidUrl(urlStr)) {
			urlObj = new URL(urlStr);
		} else {
			urlObj = new URL(urlStr, "http://localhost:" + activePort + "/");
			debug("Transforming %o to new URL %o", urlStr, urlObj.toString());
		}
		return urlObj.toString();
	}

	static listen(port) {
		let serve = serveStatic(SITE_PATH);

		return new Promise(function(resolve, reject) {
			let server = http.createServer((req, res) => {
				serve(req, res, error => {
					res.statusCode = error?.status || (error ? 500 : 404);
					res.end();
				});
			}).listen(port, function() {
				debug(`Web server started on ${port} for ${SITE_PATH}.`);
				resolve(server);
			});
			server.once("error", reject);
		});
	}

	static async getStaticServer() {
		for(let port of SERVER_PORTS) {
			try {
				let server = await WebServer.listen(port);
				activePort = port;
				return server;
			} catch(e) {
				if(e.code !== "EADDRINUSE") {
					throw e;
				}
				debug(`Port ${port} in use, trying the next one.`);
			}
		}
		throw new Error(`No open port available for the web server (tried ${SERVER_PORTS.join(", ")}).`);
	}

	static close(server) {
		if( server ) {
			if( server instanceof Promise ) {
				server.then(function(serverInst) {
					debug('Closing web server');
					serverInst.close();
				})
			} else {
				debug('Closing web server');
				server.close();
			}
		}
	}
}

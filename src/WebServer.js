import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { debuglog } from "node:util";

const debug = debuglog("glyphhanger:webserver");

const SITE_PATH = path.resolve(process.cwd(), ".");
const CONTENT_TYPES = {
	".html": "text/html; charset=utf-8",
	".htm": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
	".xml": "application/xml",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".webp": "image/webp",
	".avif": "image/avif",
	".ico": "image/x-icon",
	".woff": "font/woff",
	".woff2": "font/woff2",
	".ttf": "font/ttf",
	".otf": "font/otf",
};

async function serveFile(req, res) {
	try {
		let { pathname } = new URL(req.url, "http://localhost/");
		let filePath = path.join(SITE_PATH, decodeURIComponent(pathname));
		let relative = path.relative(SITE_PATH, filePath);
		if(relative.startsWith("..") || path.isAbsolute(relative)) {
			throw new Error(`Outside of ${SITE_PATH}: ${filePath}`);
		}

		let stat = await fs.promises.stat(filePath);
		if(stat.isDirectory()) {
			filePath = path.join(filePath, "index.html");
			stat = await fs.promises.stat(filePath);
		}

		res.writeHead(200, {
			"Content-Type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
			"Content-Length": stat.size,
		});

		if(req.method === "HEAD") {
			res.end();
		} else {
			fs.createReadStream(filePath).on("error", () => res.destroy()).pipe(res);
		}
	} catch(e) {
		debug("Not found %o: %o", req.url, e.message);
		res.writeHead(404).end();
	}
}
const SERVER_PORT_POOL_SIZE = parseInt(process.env.GLYPHHANGER_PORT_POOL_SIZE, 10) || 10;

let startPort = 8093;
let activePort = startPort;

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
		return new Promise(function(resolve, reject) {
			let server = http.createServer(serveFile).listen(port, function() {
				debug(`Web server started on ${port} for ${SITE_PATH}.`);
				resolve(server);
			});
			server.once("error", reject);
		});
	}

	static setStartPort(port) {
		if(!Number.isInteger(port) || port < 1 || port > 65535) {
			throw new Error(`Invalid port: ${port}`);
		}
		startPort = port;
		activePort = port;
	}

	static async getStaticServer() {
		let ports = Array.from({ length: SERVER_PORT_POOL_SIZE }, (_, j) => startPort + j).filter(port => port <= 65535);
		for(let port of ports) {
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
		throw new Error(`No open port available for the web server (tried ${ports.join(", ")}).`);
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

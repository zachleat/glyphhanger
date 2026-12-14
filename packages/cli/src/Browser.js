import puppeteer from "puppeteer";

// Chrome's own sandbox fails for root users in containers, where this env variable opts out of it.
function isSandboxDisabled() {
	let value = process.env.GLYPHHANGER_NO_SANDBOX;
	return Boolean(value) && value !== "0" && value !== "false";
}

// One launch configuration, so the spider and the page fetcher behave the same.
export function launchBrowser() {
	return puppeteer.launch({
		headless: true,
		args: isSandboxDisabled() ? ["--no-sandbox", "--disable-setuid-sandbox"] : [],
	});
}

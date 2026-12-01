import { WOFF_SIGNATURE, fromWoff, toWoff } from "./Woff.js";
import { WOFF2_SIGNATURE, fromWoff2, toWoff2 } from "./Woff2.js";
import { readVariationAxes } from "./Sfnt.js";

export { fromWoff, fromWoff2, readVariationAxes, toWoff, toWoff2 };

// Returns TTF/OTF data, decoding WOFF or WOFF2 input.
export function toSfnt( font ) {
	let signature = font.toString("latin1", 0, 4);
	if( signature === WOFF_SIGNATURE ) {
		return fromWoff(font);
	}
	if( signature === WOFF2_SIGNATURE ) {
		return fromWoff2(font);
	}
	return font;
}

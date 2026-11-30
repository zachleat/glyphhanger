import fs from "node:fs";
import { createRequire } from "node:module";
import { toWoff, toWoff2 } from "./WebFontWrapper.js";

const HB_MEMORY_MODE_WRITABLE = 2;
const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;

let exports;

function getExports() {
	if( !exports ) {
		let wasmPath = createRequire(import.meta.url).resolve("harfbuzzjs/dist/harfbuzz-subset.wasm");
		let instance = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(wasmPath)));
		exports = instance.exports;
		exports._initialize();
	}
	return exports;
}

// Accepts the `U+20-7E,U+A0` strings that characterset’s toHexRangeString produces.
function* getCodePoints(unicodes) {
	for( let range of unicodes.split(",") ) {
		let [start, end = start] = range.trim().replace(/^U\+/i, "").split("-").map(hex => parseInt(hex, 16));
		for( let codePoint = start; codePoint <= end; codePoint++ ) {
			yield codePoint;
		}
	}
}

export function subsetWithHarfBuzz( fontBuffer, unicodes, format ) {
	let hb = getExports();

	let fontPointer = hb.malloc(fontBuffer.byteLength);
	new Uint8Array(hb.memory.buffer, fontPointer, fontBuffer.byteLength).set(fontBuffer);
	let blob = hb.hb_blob_create(fontPointer, fontBuffer.byteLength, HB_MEMORY_MODE_WRITABLE, 0, 0);
	let face = hb.hb_face_create(blob, 0);
	hb.hb_blob_destroy(blob);

	let input = hb.hb_subset_input_create_or_fail();
	let unicodeSet = hb.hb_subset_input_unicode_set(input);
	for( let codePoint of getCodePoints(unicodes || "") ) {
		hb.hb_set_add(unicodeSet, codePoint);
	}

	// Matches pyftsubset’s `--layout-features=*`.
	let featureSet = hb.hb_subset_input_set(input, HB_SUBSET_SETS_LAYOUT_FEATURE_TAG);
	hb.hb_set_clear(featureSet);
	hb.hb_set_invert(featureSet);

	let subsetFace = hb.hb_subset_or_fail(face, input);
	hb.hb_subset_input_destroy(input);

	if( !subsetFace ) {
		hb.hb_face_destroy(face);
		hb.free(fontPointer);
		throw new Error("HarfBuzz failed to subset the font.");
	}

	let resultBlob = hb.hb_face_reference_blob(subsetFace);
	let dataPointer = hb.hb_blob_get_data(resultBlob, 0);
	let length = hb.hb_blob_get_length(resultBlob);
	let sfnt = Buffer.from(new Uint8Array(hb.memory.buffer, dataPointer, length));

	hb.hb_blob_destroy(resultBlob);
	hb.hb_face_destroy(subsetFace);
	hb.hb_face_destroy(face);
	hb.free(fontPointer);

	if( format === "woff" ) {
		return toWoff(sfnt);
	}
	if( format === "woff2" ) {
		return toWoff2(sfnt);
	}
	return sfnt;
}
